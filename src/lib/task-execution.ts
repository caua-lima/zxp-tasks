import { aplicarMetasDoBloco } from "./metas";
import {
  completeBlock,
  isFinished,
  isParked,
  isRunning,
  jaFoiRetomado,
  MINUTE_MS,
  pauseBlock,
  retomarBloco,
  seguiaAberto,
  startBlock,
  tempoAnteriorMs,
} from "./schedule";
import { idDaProximaOcorrencia } from "./recurrence";
import { concluirTarefaNoBoard } from "./task-completion";
import { Board, ScheduleBlock, Task, TaskStatus } from "./types";
import { isWishlist } from "./wishlist";

/**
 * Execução de tarefas: a ligação entre o cartão do Kanban e o cronômetro.
 *
 * Uma tarefa e os blocos dela contam a mesma história em dois lugares. Quando
 * cada tela mudava só o seu lado, dava pra ter tarefa "Feita" com o relógio
 * correndo, ou "Reabrir" que soltava o bloco e deixava o cartão em Feito. Aqui
 * cada gesto é UMA transição sobre o quadro mais recente, e muda os dois.
 *
 * Regras que valem em todas:
 * - uma tarefa tem no máximo uma contagem ativa, em qualquer data;
 * - repetir o mesmo gesto não muda o início nem cria outro bloco;
 * - a pausa entre concluir e reabrir nunca vira tempo;
 * - lista de desejos não cronometra.
 *
 * Tudo puro: instante e dia vêm de fora, e os ids criados saem dos dados. Id
 * derivado, e não aleatório, faz dois aparelhos sem internet que iniciam a
 * mesma tarefa criarem o MESMO bloco, que a sincronização une sozinha.
 */
export interface Momento {
  agoraMs: number;
  /** Dia local "AAAA-MM-DD". */
  hoje: string;
}

/** O que a pessoa tocou: o cartão da tarefa ou o bloco do Cronograma. */
export type Alvo = { taskId: string; blocoId?: undefined } | { blocoId: string; taskId?: undefined };

export interface OpcoesDeInicio {
  /** Liga o modo simultâneo na mesma transição: nada é pausado, nem por um instante. */
  rodarJunto?: boolean;
}

export type MotivoDaRecusa = "nao-encontrado" | "tarefa-indisponivel" | "lista-de-desejos";

export interface ResultadoDoInicio {
  board: Board;
  /** Bloco que está correndo depois do gesto. `null` = nada foi iniciado. */
  blocoId: string | null;
  /** Já corria antes: o gesto não mudou nada. */
  jaCorria: boolean;
  /** Blocos que pararam pra este começar. */
  pausados: string[];
  motivo?: MotivoDaRecusa;
}

const recusa = (board: Board, motivo: MotivoDaRecusa): ResultadoDoInicio => ({
  board,
  blocoId: null,
  jaCorria: false,
  pausados: [],
  motivo,
});

const iso = (ms: number) => new Date(ms).toISOString();

/** Instante mais antigo primeiro; empate pelo id, pra todo aparelho decidir igual. */
const maisAntigo = (a: ScheduleBlock, b: ScheduleBlock) =>
  Date.parse(a.startedAt!) - Date.parse(b.startedAt!) || (a.id < b.id ? -1 : 1);

/** O bloco desta tarefa que está correndo agora, de qualquer data. */
export function execucaoDaTarefa(schedule: ScheduleBlock[], taskId: string): ScheduleBlock | undefined {
  return schedule.filter((b) => b.taskId === taskId && isRunning(b)).sort(maisAntigo)[0];
}

/** O que pararia se `alvo` começasse no modo de um cronômetro por vez. */
export function emCursoAlemDe(board: Board, alvo: { blocoId?: string; taskId?: string }): ScheduleBlock[] {
  return board.schedule.filter(
    (b) => isRunning(b) && b.id !== alvo.blocoId && (!alvo.taskId || b.taskId !== alvo.taskId)
  );
}

/** `null` = pode cronometrar. */
export function impedimento(board: Board, task: Task | undefined): MotivoDaRecusa | null {
  if (!task) return "nao-encontrado";
  if (task.deletedAt || task.archivedAt) return "tarefa-indisponivel";
  return isWishlist(board.topics.find((t) => t.id === task.topicId)) ? "lista-de-desejos" : null;
}

function proximaOrdem(schedule: ScheduleBlock[], dia: string): number {
  return schedule.reduce((maior, b) => (b.date === dia ? Math.max(maior, b.order + 1) : maior), 0);
}

function idLivre(schedule: ScheduleBlock[], base: string): string {
  const usados = new Set(schedule.map((b) => b.id));
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!usados.has(id)) return id;
  }
}

const maisRecente = (campo: "completedAt" | "parkedAt") => (a: ScheduleBlock, b: ScheduleBlock) =>
  Date.parse(b[campo]!) - Date.parse(a[campo]!) || (a.id < b.id ? -1 : 1);

/**
 * O bloco de HOJE em que a tarefa continua, sem sequestrar outro compromisso.
 *
 * Tarefa feita volta pro bloco que a fechou. Tarefa em aberto segue no que já
 * tem tempo, depois no que foi guardado, depois no que está planejado. "Não
 * fiz" fica de fora: foi uma decisão, e reabri-la é um gesto próprio.
 */
function blocoDeHoje(board: Board, task: Task, hoje: string): ScheduleBlock | undefined {
  const doDia = board.schedule
    .filter((b) => b.taskId === task.id && b.date === hoje && !b.isBreak && !b.skippedAt)
    .sort((a, b) => a.order - b.order);
  const concluidos = doDia.filter((b) => b.completedAt).sort(maisRecente("completedAt"));
  if (task.status === "done" && concluidos[0]) return concluidos[0];

  const abertos = doDia.filter((b) => !isFinished(b));
  return (
    abertos.find((b) => b.accumulatedMs > 0) ??
    doDia.filter((b) => isParked(b) && !jaFoiRetomado(board.schedule, b)).sort(maisRecente("parkedAt"))[0] ??
    abertos[0] ??
    concluidos[0]
  );
}

/** A ponta da cadeia "retomei, guardei, retomei": é ela que continua o trabalho. */
function pontaDaCadeia(schedule: ScheduleBlock[], bloco: ScheduleBlock): ScheduleBlock {
  const vistos = new Set<string>();
  let atual = bloco;
  while (!vistos.has(atual.id)) {
    vistos.add(atual.id);
    const proximo = schedule.filter((b) => b.continuaDe === atual.id).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (!proximo) break;
    atual = proximo;
  }
  return atual;
}

/** Põe a tarefa em Fazendo. Quem já está lá fica intocada, com a mesma lista. */
function emFazendo(tasks: Task[], taskId: string | undefined, nowIso: string): Task[] {
  if (!tasks.some((t) => t.id === taskId && t.status !== "doing")) return tasks;
  return tasks.map((t) =>
    t.id === taskId ? { ...t, status: "doing" as const, completedAt: undefined, updatedAt: nowIso } : t
  );
}

/** Liga um bloco que já está no quadro e acerta tarefa, limite e os demais relógios. */
function ligar(board: Board, blocoId: string, m: Momento, opcoes: OpcoesDeInicio): ResultadoDoInicio {
  const alvo = board.schedule.find((b) => b.id === blocoId)!;
  const nowIso = iso(m.agoraMs);
  const paralelo = board.settings?.parallelTimers === true || !!opcoes.rodarJunto;
  const pausados = paralelo ? [] : emCursoAlemDe(board, { blocoId }).map((b) => b.id);

  // Já tinha batido no teto do projeto e a pessoa quis continuar: ganha uma
  // janela nova, contada daqui. Sem isso a próxima checagem fecharia o bloco
  // de novo, porque o acumulado continua acima do teto.
  const teto = board.topics.find((t) => t.id === alvo.topicId)?.autoCompleteMinutes;
  const janelaEsgotada = !!teto && alvo.accumulatedMs - (alvo.limiteDesdeMs ?? 0) >= teto * MINUTE_MS;

  return {
    board: {
      ...board,
      settings: opcoes.rodarJunto ? { ...board.settings, parallelTimers: true } : board.settings,
      schedule: board.schedule.map((b) => {
        if (b.id === blocoId) {
          return {
            ...startBlock(b, nowIso),
            ...(janelaEsgotada ? { limiteDesdeMs: b.accumulatedMs } : {}),
          };
        }
        return pausados.includes(b.id) ? pauseBlock(b, m.agoraMs) : b;
      }),
      tasks: emFazendo(board.tasks, alvo.taskId, nowIso),
    },
    blocoId,
    jaCorria: false,
    pausados,
  };
}

/** Já corre: no máximo acerta o cartão que ficou pra trás e liga o modo simultâneo pedido. */
function manterCorrendo(pedido: Board, bloco: ScheduleBlock, m: Momento, opcoes: OpcoesDeInicio): ResultadoDoInicio {
  const board =
    opcoes.rodarJunto && !pedido.settings?.parallelTimers
      ? { ...pedido, settings: { ...pedido.settings, parallelTimers: true } }
      : pedido;
  const tasks = emFazendo(board.tasks, bloco.taskId, iso(m.agoraMs));
  return {
    board: tasks === board.tasks ? board : { ...board, tasks },
    blocoId: bloco.id,
    jaCorria: true,
    pausados: [],
  };
}

function comBlocoNovo(board: Board, novo: ScheduleBlock): Board {
  return { ...board, schedule: [...board.schedule, novo] };
}

/**
 * Id da execução de hoje. Sai da tarefa quando há uma; bloco avulso usa o id do
 * primeiro da cadeia, pra não crescer um pedaço a cada dia que continua.
 */
function idDeHoje(bloco: Pick<ScheduleBlock, "id" | "taskId">, hoje: string): string {
  if (bloco.taskId) return `exec-${bloco.taskId}-${hoje}`;
  const raiz = /^cont-(.+)-\d{4}-\d{2}-\d{2}(?:-\d+)?$/.exec(bloco.id)?.[1] ?? bloco.id;
  return `cont-${raiz}-${hoje}`;
}

/** Traz pra hoje um bloco de outro dia, sem mexer no que ficou registrado lá. */
function continuarHoje(board: Board, bloco: ScheduleBlock, m: Momento): { board: Board; id: string } {
  const id = idLivre(board.schedule, idDeHoje(bloco, m.hoje));
  const ordem = proximaOrdem(board.schedule, m.hoje);
  if (isParked(bloco)) {
    const { antigo, novo } = retomarBloco(
      bloco,
      m.hoje,
      iso(m.agoraMs),
      id,
      ordem,
      tempoAnteriorMs(board.schedule, bloco)
    );
    const schedule = board.schedule.map((b) => (b.id === bloco.id ? antigo : b));
    return { board: { ...board, schedule: [...schedule, novo!] }, id };
  }
  const task = board.tasks.find((t) => t.id === bloco.taskId);
  // Continuação do que ficou pela metade: o combinado é o do bloco, com os +5 e
  // as edições dele. A estimativa da tarefa vale pra uma rodada nova.
  const pelaMetade = bloco.accumulatedMs > 0 && seguiaAberto(bloco, m.hoje);
  const doBloco = bloco.openEnded ? undefined : bloco.plannedMinutes;
  const minutos = task && !pelaMetade ? task.estimatedMinutes : doBloco;
  return {
    board: comBlocoNovo(board, {
      id,
      date: m.hoje,
      title: bloco.title,
      plannedMinutes: minutos ?? 30,
      openEnded: minutos === undefined ? true : undefined,
      accumulatedMs: 0,
      order: ordem,
      topicId: bloco.topicId,
      taskId: bloco.taskId,
      metaIds: bloco.metaIds,
      isBreak: bloco.isBreak,
      continuaDe: bloco.id,
    }),
    id,
  };
}

/**
 * Começa, continua ou reabre a tarefa a partir do cartão — é o mesmo gesto:
 * "quero trabalhar nisto agora". Fica em Fazendo e com o relógio correndo.
 */
export function iniciarTarefa(
  board: Board,
  taskId: string,
  m: Momento,
  opcoes: OpcoesDeInicio = {}
): ResultadoDoInicio {
  const task = board.tasks.find((t) => t.id === taskId);
  const motivo = impedimento(board, task);
  if (!task || motivo) return recusa(board, motivo ?? "nao-encontrado");

  const correndo = execucaoDaTarefa(board.schedule, taskId);
  if (correndo) return manterCorrendo(board, correndo, m, opcoes);

  const deHoje = blocoDeHoje(board, task, m.hoje);
  if (deHoje) return ligar(board, deHoje.id, m, opcoes);

  // Pausada ou guardada em outro dia: continua hoje, e o tempo de lá fica lá.
  const deAntes = board.schedule
    .filter(
      (b) =>
        b.taskId === taskId &&
        !b.isBreak &&
        b.date < m.hoje &&
        b.accumulatedMs > 0 &&
        (isParked(b) ? !jaFoiRetomado(board.schedule, b) : !isFinished(b))
    )
    .sort((a, b) => (a.date === b.date ? b.order - a.order : a.date < b.date ? 1 : -1))[0];
  if (deAntes) {
    const r = continuarHoje(board, deAntes, m);
    return ligar(r.board, r.id, m, opcoes);
  }

  const id = idLivre(board.schedule, idDeHoje({ id: "", taskId }, m.hoje));
  const novo: ScheduleBlock = {
    id,
    date: m.hoje,
    title: task.title,
    // Sem estimativa, tempo livre: uma duração inventada viraria "passou do
    // tempo" sem que ninguém tivesse combinado nada.
    plannedMinutes: task.estimatedMinutes ?? 30,
    openEnded: task.estimatedMinutes === undefined ? true : undefined,
    accumulatedMs: 0,
    order: proximaOrdem(board.schedule, m.hoje),
    topicId: task.topicId,
    taskId,
  };
  return ligar(comBlocoNovo(board, novo), id, m, opcoes);
}

/**
 * Começa, continua, retoma ou reabre a partir do bloco do Cronograma.
 *
 * Bloco de hoje começa onde está. O de outro dia não ganha o tempo de agora: o
 * trabalho continua hoje, num bloco só, e o de lá fica como foi (ou como está
 * planejado, se ainda não chegou).
 */
export function iniciarBloco(
  board: Board,
  blocoId: string,
  m: Momento,
  opcoes: OpcoesDeInicio = {}
): ResultadoDoInicio {
  const pedido = board.schedule.find((b) => b.id === blocoId);
  if (!pedido) return recusa(board, "nao-encontrado");
  const task = pedido.taskId ? board.tasks.find((t) => t.id === pedido.taskId) : undefined;
  // Vínculo órfão (tarefa apagada de vez) vira bloco avulso; na lixeira, não.
  const motivo = task ? impedimento(board, task) : null;
  if (motivo) return recusa(board, motivo);

  const correndo = isRunning(pedido) ? pedido : task && execucaoDaTarefa(board.schedule, task.id);
  if (correndo) return manterCorrendo(board, correndo, m, opcoes);

  if (!isFinished(pedido) && pedido.date === m.hoje) return ligar(board, pedido.id, m, opcoes);

  const ponta = pontaDaCadeia(board.schedule, pedido);
  if (ponta.date === m.hoje) return ligar(board, ponta.id, m, opcoes);

  const deHoje = task && blocoDeHoje(board, task, m.hoje);
  if (deHoje) return ligar(board, deHoje.id, m, opcoes);
  const r = continuarHoje(board, ponta, m);
  return ligar(r.board, r.id, m, opcoes);
}

/** Fecha a contagem da tarefa, se houver. Pausar, guardar ou arquivar uma não toca nas outras. */
export function pararTarefas(board: Board, taskIds: Iterable<string>, agoraMs: number): Board {
  const ids = new Set(taskIds);
  const corre = (b: ScheduleBlock) => !!b.taskId && ids.has(b.taskId) && isRunning(b);
  if (!board.schedule.some(corre)) return board;
  return { ...board, schedule: board.schedule.map((b) => (corre(b) ? pauseBlock(b, agoraMs) : b)) };
}

/**
 * Para o que não pode mais correr depois de uma edição: tarefa que saiu do
 * quadro, projeto arquivado, projeto que virou lista de desejos.
 */
export function pararIndisponiveis(board: Board, agoraMs: number): Board {
  const taskIds = board.tasks
    .filter((t) => impedimento(board, t) || board.topics.find((p) => p.id === t.topicId)?.archivedAt)
    .map((t) => t.id);
  return pararTarefas(board, taskIds, agoraMs);
}

/**
 * Fecha, como concluído, o bloco em que a tarefa estava sendo feita.
 *
 * Fecha o que está correndo; se nada corre, o bloco de hoje que já tem tempo
 * (pausado ou guardado). Bloco planejado que nem começou, e os de outros dias,
 * ficam como estão: concluir a tarefa não quer dizer que eles aconteceram.
 */
function fecharExecucao(board: Board, taskId: string, m: Momento): Board {
  const daTarefa = board.schedule.filter((b) => b.taskId === taskId && !b.isBreak);
  const correndo = daTarefa.filter(isRunning);
  const parado = daTarefa
    .filter(
      (b) =>
        b.date === m.hoje &&
        b.accumulatedMs > 0 &&
        (!isFinished(b) || (isParked(b) && !jaFoiRetomado(board.schedule, b)))
    )
    .sort((a, b) => b.order - a.order)[0];
  const fechar = new Set((correndo.length > 0 ? correndo : parado ? [parado] : []).map((b) => b.id));
  if (fechar.size === 0) return board;
  const nowIso = iso(m.agoraMs);
  return { ...board, schedule: board.schedule.map((b) => (fechar.has(b.id) ? completeBlock(b, nowIso) : b)) };
}

/**
 * Conclui a tarefa e a execução dela.
 *
 * `diaDaMeta` existe pro "Já fiz" de um dia passado: a meta conta no dia em que
 * a coisa foi feita, não no dia em que foi registrada.
 */
export function concluirTarefa(board: Board, taskId: string, m: Momento, diaDaMeta: string = m.hoje): Board {
  return concluirTarefaNoBoard(fecharExecucao(board, taskId, m), taskId, iso(m.agoraMs), diaDaMeta);
}

/** Conclui o bloco e, se ele carrega uma tarefa, a tarefa e qualquer outra contagem dela. */
export function concluirBloco(board: Board, blocoId: string, m: Momento): Board {
  const bloco = board.schedule.find((b) => b.id === blocoId);
  if (!bloco) return board;
  const nowIso = iso(m.agoraMs);
  let proximo: Board = {
    ...board,
    schedule: board.schedule.map((b) =>
      b.id === blocoId || (bloco.taskId && b.taskId === bloco.taskId && isRunning(b)) ? completeBlock(b, nowIso) : b
    ),
  };
  if (bloco.taskId) proximo = concluirTarefaNoBoard(proximo, bloco.taskId, nowIso, m.hoje);
  // Bloco sem projeto também conta na meta, e marcar de novo é inofensivo.
  return aplicarMetasDoBloco(proximo, bloco, m.hoje);
}

/**
 * Mudança de coluna feita pela pessoa (arrastar, setas, editor).
 *
 * Sair de Feito pra Fazendo é voltar ao trabalho, então o relógio volta junto.
 * Ir pra A fazer é o contrário: fica na fila, sem relógio. Mover de A fazer pra
 * Fazendo só organiza o quadro — quem cronometra é o "Iniciar".
 */
export function mudarStatus(
  board: Board,
  taskId: string,
  status: TaskStatus,
  m: Momento,
  opcoes: OpcoesDeInicio = {}
): ResultadoDoInicio {
  const nada = (b: Board): ResultadoDoInicio => ({ board: b, blocoId: null, jaCorria: false, pausados: [] });
  const task = board.tasks.find((t) => t.id === taskId);
  if (!task) return recusa(board, "nao-encontrado");
  if (task.status === status) return nada(board);
  if (status === "done") return nada(concluirTarefa(board, taskId, m));
  if (status === "doing" && task.status === "done" && !impedimento(board, task)) {
    return iniciarTarefa(board, taskId, m, opcoes);
  }
  const parado = status === "todo" ? pararTarefas(board, [taskId], m.agoraMs) : board;
  const nowIso = iso(m.agoraMs);
  return nada({
    ...parado,
    tasks: parado.tasks.map((t) => (t.id === taskId ? { ...t, status, completedAt: undefined, updatedAt: nowIso } : t)),
  });
}

/** Pausa um bloco. Repetir não grava outra sessão. */
export function pausarBloco(board: Board, blocoId: string, agoraMs: number): Board {
  const bloco = board.schedule.find((b) => b.id === blocoId);
  if (!bloco || !isRunning(bloco)) return board;
  return { ...board, schedule: board.schedule.map((b) => (b.id === blocoId ? pauseBlock(b, agoraMs) : b)) };
}

/**
 * Desliga o modo simultâneo deixando correr só o bloco escolhido.
 *
 * Quem fica é decisão da pessoa: com duas contagens abertas, o app não tem como
 * saber em qual ela continua trabalhando.
 */
export function manterSoUm(board: Board, blocoId: string | null, agoraMs: number): Board {
  return {
    ...board,
    settings: { ...board.settings, parallelTimers: false },
    schedule: blocoId
      ? board.schedule.map((b) => (isRunning(b) && b.id !== blocoId ? pauseBlock(b, agoraMs) : b))
      : board.schedule,
  };
}

/** Como a tarefa e os blocos dela estavam antes de um gesto. */
export interface Foto {
  task?: Task;
  blocos: ScheduleBlock[];
}

export function fotografar(board: Board, alvo: { taskId?: string; blocoId?: string }): Foto {
  const taskId = alvo.taskId ?? board.schedule.find((b) => b.id === alvo.blocoId)?.taskId;
  return {
    task: taskId ? board.tasks.find((t) => t.id === taskId) : undefined,
    blocos: board.schedule.filter((b) => b.id === alvo.blocoId || (!!taskId && b.taskId === taskId)),
  };
}

/**
 * Desfazer é "isso não aconteceu": tarefa e blocos voltam ao que eram, e o que
 * corria segue correndo desde o início original. É diferente de reabrir, que
 * começa a contar de agora.
 */
export function desfazer(board: Board, foto: Foto, m: Momento): Board {
  const antes = new Map(foto.blocos.map((b) => [b.id, b]));
  const outroCorre =
    board.settings?.parallelTimers !== true && board.schedule.some((b) => isRunning(b) && !antes.has(b.id));
  const nascida = foto.task && !foto.task.recurrenceSpawned ? idDaProximaOcorrencia(foto.task.id) : undefined;
  return {
    ...board,
    schedule: board.schedule.map((atual) => {
      const velho = antes.get(atual.id);
      if (!velho) return atual;
      // Nesse meio tempo começou outra: a de antes volta, mas pausada onde parou.
      if (outroCorre && isRunning(velho)) {
        const parou = Date.parse(atual.completedAt ?? atual.parkedAt ?? atual.skippedAt ?? iso(m.agoraMs));
        return pauseBlock(velho, parou);
      }
      return velho;
    }),
    tasks: board.tasks
      // A próxima ocorrência que esta conclusão criou sai junto, desde que
      // ninguém tenha mexido nela nem ela exista no Market.
      .filter((t) => t.id !== nascida || t.market !== undefined || t.updatedAt !== t.createdAt || t.status !== "todo")
      .map((t) => (foto.task && t.id === foto.task.id ? { ...foto.task, updatedAt: iso(m.agoraMs) } : t)),
  };
}

/** O que o cartão mostra: em que pé está o cronômetro da tarefa e quanto já soma. */
export interface ExecucaoNoCartao {
  estado: "correndo" | "pausada" | "guardada" | "parada";
  /** O bloco que corre, ou o que continuaria. */
  bloco?: ScheduleBlock;
  /** Todos os blocos da tarefa, pra somar o tempo dela. */
  blocos: ScheduleBlock[];
}

/**
 * Uma passada só pelo cronograma, em vez de cada cartão varrer tudo. Não
 * depende do relógio: só muda quando o quadro muda, e quem conta os segundos é
 * o componente do tempo.
 */
export function execucoesPorTarefa(schedule: ScheduleBlock[]): Map<string, ExecucaoNoCartao> {
  const porTarefa = new Map<string, ScheduleBlock[]>();
  for (const b of schedule) {
    if (!b.taskId || b.isBreak) continue;
    const lista = porTarefa.get(b.taskId);
    if (lista) lista.push(b);
    else porTarefa.set(b.taskId, [b]);
  }
  const resultado = new Map<string, ExecucaoNoCartao>();
  for (const [taskId, blocos] of porTarefa) {
    const recentes = [...blocos].sort((a, b) => (a.date === b.date ? b.order - a.order : a.date < b.date ? 1 : -1));
    const correndo = execucaoDaTarefa(blocos, taskId);
    const pausado = recentes.find((b) => !isFinished(b) && b.accumulatedMs > 0);
    const guardado = recentes.find((b) => isParked(b) && !jaFoiRetomado(schedule, b));
    resultado.set(taskId, {
      estado: correndo ? "correndo" : pausado ? "pausada" : guardado ? "guardada" : "parada",
      bloco: correndo ?? pausado ?? guardado,
      blocos,
    });
  }
  return resultado;
}

/** O gesto que o cartão oferece, no verbo certo pro estado em que a tarefa está. */
export function verboDeInicio(task: Task, execucao: ExecucaoNoCartao | undefined): string {
  if (task.status === "done") return "Reabrir e iniciar";
  if (execucao?.estado === "guardada") return "Retomar";
  return execucao?.estado === "pausada" ? "Continuar" : "Iniciar";
}

/**
 * Acerta tarefa e cronômetro depois de o quadro receber algo de FORA: outro
 * aparelho, o Market, um backup, ou um quadro gravado por versão antiga.
 *
 * Cada lado chega certo sozinho, mas a soma pode não fechar: concluída no
 * celular e correndo no PC, ou a mesma tarefa iniciada nos dois sem internet.
 * Os instantes de encerramento saem dos dados, não da hora da checagem, então
 * dois aparelhos que recebem o mesmo quadro chegam ao mesmo resultado.
 *
 * Nada a acertar devolve o MESMO quadro.
 */
export function reconciliarExecucoes(board: Board, agoraMs: number): Board {
  const correndo = board.schedule.filter((b) => isRunning(b) && b.taskId && !b.isBreak);
  if (correndo.length === 0) return board;
  const tarefas = new Map(board.tasks.map((t) => [t.id, t]));
  const projetos = new Map(board.topics.map((t) => [t.id, t]));
  /** Quando o outro lado parou isto; um carimbo de antes do início não serve. */
  const parou = (b: ScheduleBlock, carimbo: string | null | undefined) => {
    const ms = Date.parse(carimbo ?? "");
    return ms >= Date.parse(b.startedAt!) ? Math.min(ms, agoraMs) : agoraMs;
  };

  const blocos = new Map<string, ScheduleBlock | null>();
  const voltamPraFazendo = new Map<string, string>();
  const vivos = new Map<string, ScheduleBlock[]>();
  for (const b of correndo) {
    const t = tarefas.get(b.taskId!);
    if (!t) continue; // vínculo órfão: segue como bloco avulso
    const projeto = projetos.get(t.topicId);
    const fora = t.deletedAt ?? t.archivedAt ?? projeto?.deletedAt ?? projeto?.archivedAt;
    // O último gesto decide: começou DEPOIS de concluída ou de voltar pra fila,
    // então a intenção mais nova é trabalhar nela.
    const mexeu = (t.status === "done" && t.completedAt) || t.updatedAt;
    if (fora || isWishlist(projeto)) {
      blocos.set(b.id, pauseBlock(b, parou(b, fora)));
    } else if (t.status !== "doing" && Date.parse(mexeu) >= Date.parse(b.startedAt!)) {
      const fim = parou(b, mexeu);
      blocos.set(b.id, t.status === "done" ? completeBlock(b, iso(fim)) : pauseBlock(b, fim));
    } else {
      if (t.status !== "doing") voltamPraFazendo.set(t.id, b.startedAt!);
      vivos.set(t.id, [...(vivos.get(t.id) ?? []), b]);
    }
  }

  // A mesma tarefa contando em dois blocos: fica o que começou primeiro, que já
  // cobre todo o trecho aberto do outro. Os trechos fechados de cada um ficam.
  for (const lista of vivos.values()) {
    for (const repetido of lista.sort(maisAntigo).slice(1)) {
      const criadoSozinho = repetido.id.startsWith("exec-") && repetido.accumulatedMs === 0;
      blocos.set(repetido.id, criadoSozinho ? null : { ...repetido, startedAt: undefined });
    }
  }

  if (blocos.size === 0 && voltamPraFazendo.size === 0) return board;
  return {
    ...board,
    schedule: board.schedule.flatMap((b) => (blocos.has(b.id) ? (blocos.get(b.id) ?? []) : b)),
    tasks:
      voltamPraFazendo.size === 0
        ? board.tasks
        : board.tasks.map((t) => {
            const desde = voltamPraFazendo.get(t.id);
            return desde
              ? { ...t, status: "doing" as const, completedAt: undefined, updatedAt: t.updatedAt > desde ? t.updatedAt : desde }
              : t;
          }),
  };
}
