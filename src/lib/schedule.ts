import { Board, ScheduleBlock } from "./types";
import { aplicarMetasDoBloco } from "./metas";
import { concluirTarefaNoBoard } from "./task-completion";
import { localDayOf } from "./date-utils";

export const MINUTE_MS = 60_000;

/** Durações que aparecem de verdade na agenda: 20, 30, 40, 60, 90 min. */
export const DURATION_PRESETS = [20, 30, 40, 60, 90];

export function isRunning(block: ScheduleBlock): boolean {
  return !!block.startedAt && !isFinished(block);
}

/** Concluído OU marcado como não feito — os dois encerram o bloco. */
/**
 * Encerrado no dia: concluído, marcado como não feito, ou guardado pra
 * depois. Os três tiram o bloco da frente da lista e desligam o cronômetro.
 */
export function isFinished(block: ScheduleBlock): boolean {
  return !!block.completedAt || !!block.skippedAt || !!block.parkedAt;
}

/** Guardado pra depois e ainda não retomado — é o que aparece em "Em espera". */
export function isParked(block: ScheduleBlock): boolean {
  return !!block.parkedAt && !block.resumedAt;
}

/**
 * Este bloco já virou outro? Existir um bloco com `continuaDe` apontando pra
 * ele é a prova de que foi retomado — e essa prova não depende de `resumedAt`,
 * que é só um carimbo no bloco antigo e pode se perder na sincronização entre
 * aparelhos (o lado desatualizado vence o empate e o apaga).
 */
export function jaFoiRetomado(blocks: ScheduleBlock[], block: ScheduleBlock): boolean {
  return !!block.resumedAt || blocks.some((b) => b.continuaDe === block.id);
}

/**
 * O que aparece em "Em espera": guardado, ainda não retomado, e de outro dia
 * que não o aberto na tela (o do dia aberto já está na própria lista).
 *
 * Numa cadeia — retomei o bloco de dia 14 no 17 e guardei de novo — só a
 * ponta da cadeia é espera de verdade. Sem olhar a continuação, o bloco
 * antigo aparecia junto com o novo, e o mesmo trabalho ficava listado duas
 * vezes com dois botões "Retomar" que criariam duas continuações.
 */
export function listarBlocosEmEspera(blocks: ScheduleBlock[], dia: string): ScheduleBlock[] {
  return blocks
    .filter((b) => isParked(b) && b.date !== dia && !jaFoiRetomado(blocks, b))
    .sort((a, b) => (a.parkedAt! < b.parkedAt! ? 1 : -1));
}

/**
 * Tempo já gasto no bloco. O trecho em andamento é calculado a partir do
 * instante de início — por isso o cronômetro continua certo depois de
 * fechar o app, bloquear o celular ou recarregar a página.
 */
export function elapsedMs(block: ScheduleBlock, now: number = Date.now()): number {
  const running = isRunning(block) ? now - Date.parse(block.startedAt!) : 0;
  // Relógio do sistema pode andar pra trás (ajuste de fuso/NTP) e gerar
  // trecho negativo; nunca deixar o total encolher por causa disso. Início
  // ilegível daria NaN, e um NaN contamina todo total em que entra.
  return block.accumulatedMs + (running > 0 ? running : 0);
}

/**
 * O trabalho de `anterior` ainda estava em aberto quando chegou o dia `dia`?
 *
 * Pausado estava. Concluído só conta se foi depois da virada: quem conclui às
 * 00h30 e reabre às 00h40 não começou outra coisa. Feito num dia e reaberto no
 * outro é uma nova rodada, e "Pra depois" já avisa que o tempo fica lá.
 */
export function seguiaAberto(anterior: ScheduleBlock, dia: string): boolean {
  if (anterior.date >= dia || anterior.skippedAt || anterior.parkedAt) return false;
  return !anterior.completedAt || localDayOf(anterior.completedAt) >= dia;
}

/**
 * Os blocos de dias anteriores que este continua, do mais novo pro mais velho.
 *
 * Continuar em outro dia abre um bloco novo, pra cada dia guardar só o próprio
 * tempo. Mas é o mesmo trabalho, e quem despausa espera ver o relógio de onde
 * parou, não do zero.
 */
export function blocosAnteriores(todos: ScheduleBlock[], block: ScheduleBlock): ScheduleBlock[] {
  const cadeia: ScheduleBlock[] = [];
  let atual = block;
  // A data tem que andar pra trás a cada passo, então um ciclo não prende aqui.
  while (atual.continuaDe) {
    const id = atual.continuaDe;
    const anterior = todos.find((b) => b.id === id);
    if (!anterior || !seguiaAberto(anterior, atual.date)) break;
    cadeia.push(anterior);
    atual = anterior;
  }
  return cadeia;
}

export function tempoAnteriorMs(todos: ScheduleBlock[], block: ScheduleBlock): number {
  return blocosAnteriores(todos, block).reduce((soma, b) => soma + b.accumulatedMs, 0);
}

/**
 * O bloco como a pessoa o vê: com o que já foi feito antes da virada do dia.
 * Só pra mostrar e pra marcar alarme. Gravar isto contaria o tempo duas vezes.
 */
export function comTempoAnterior(todos: ScheduleBlock[], block: ScheduleBlock): ScheduleBlock {
  const antes = tempoAnteriorMs(todos, block);
  return antes > 0 ? { ...block, accumulatedMs: block.accumulatedMs + antes } : block;
}

/** Tempo combinado. Zero quando o bloco é de tempo livre — nada foi combinado. */
export function plannedMs(block: ScheduleBlock): number {
  return block.openEnded ? 0 : block.plannedMinutes * MINUTE_MS;
}

/** Positivo = tempo restante. Negativo = passou do combinado. */
export function remainingMs(block: ScheduleBlock, now: number = Date.now()): number {
  return plannedMs(block) - elapsedMs(block, now);
}

export function isOvertime(block: ScheduleBlock, now: number = Date.now()): boolean {
  // Sem tempo combinado não há como passar do tempo.
  if (block.openEnded) return false;
  return remainingMs(block, now) < 0;
}

/** Percentual concluído do bloco, travado em 100 pra barra não estourar. */
export function progressPercent(block: ScheduleBlock, now: number = Date.now()): number {
  const total = plannedMs(block);
  if (total <= 0) return 0;
  return Math.min(100, Math.round((elapsedMs(block, now) / total) * 100));
}

/** "40:00", "1:05:03" — sem casas decimais, sempre legível de relance. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function startBlock(
  block: ScheduleBlock,
  now: string = new Date().toISOString()
): ScheduleBlock {
  if (isRunning(block)) return block;
  // Startar um bloco encerrado reabre — o tempo acumulado é preservado. TODA
  // marca de encerramento sai: com `parkedAt` sobrando, o bloco ganhava início
  // mas não corria, e a tela anunciava um cronômetro que não existia.
  return { ...reopenBlock(block), startedAt: now };
}

export function pauseBlock(
  block: ScheduleBlock,
  now: number = Date.now()
): ScheduleBlock {
  if (!isRunning(block)) return block;
  const inicio = new Date(block.startedAt!).getTime();
  // Guarda o trecho de verdade (início e fim), não só quanto durou — é o
  // que permite somar o RELÓGIO do dia sem contar em dobro quando duas
  // tarefas rodam juntas. Relógio andando pra trás (mesma trava de
  // `elapsedMs`) não pode gerar uma sessão de duração negativa.
  const sessions =
    now > inicio
      ? [...(block.sessions ?? []), { start: block.startedAt!, end: new Date(now).toISOString() }]
      : block.sessions;
  return {
    ...block,
    accumulatedMs: elapsedMs(block, now),
    startedAt: undefined,
    sessions,
  };
}

/** Concluir sempre congela o tempo: um bloco feito não pode seguir contando. */
export function completeBlock(
  block: ScheduleBlock,
  nowIso: string = new Date().toISOString()
): ScheduleBlock {
  const frozen = pauseBlock(block, new Date(nowIso).getTime());
  // Concluir depois de ter marcado "não fiz" limpa a marca: o bloco não
  // pode estar nos dois estados ao mesmo tempo.
  return {
    ...frozen,
    completedAt: block.completedAt ?? nowIso,
    skippedAt: undefined,
    parkedAt: undefined,
    resumedAt: undefined,
  };
}

/**
 * Encerra o bloco sem ter feito. Congela o cronômetro igual a concluir — o
 * tempo que já foi gasto tentando é real e continua valendo.
 */
export function skipBlock(
  block: ScheduleBlock,
  nowIso: string = new Date().toISOString()
): ScheduleBlock {
  const frozen = pauseBlock(block, new Date(nowIso).getTime());
  return { ...frozen, skippedAt: block.skippedAt ?? nowIso, completedAt: undefined };
}

/**
 * Ocorrência programada que não aconteceu (ou não vai acontecer): encerra o
 * bloco E zera o tempo.
 *
 * Diferente do "não fiz" comum, que guarda o tempo já gasto. Um expediente
 * programado liga o cronômetro sozinho no horário — num feriado, às 11h ele
 * já "tem" 3h que ninguém trabalhou. Marcar como não feito e deixar essas 3h
 * no relatório seria registrar trabalho que não existiu.
 */
export function marcarNaoAconteceu(
  block: ScheduleBlock,
  nowIso: string = new Date().toISOString()
): ScheduleBlock {
  return { ...skipBlock(block, nowIso), accumulatedMs: 0, sessions: undefined };
}

/**
 * Guarda o bloco pra depois. Congela o cronômetro como concluir e "não fiz"
 * fazem: o tempo já gasto é trabalho real e fica registrado neste dia.
 */
export function parkBlock(
  block: ScheduleBlock,
  nowIso: string = new Date().toISOString()
): ScheduleBlock {
  const frozen = pauseBlock(block, new Date(nowIso).getTime());
  return {
    ...frozen,
    parkedAt: block.parkedAt ?? nowIso,
    resumedAt: undefined,
    completedAt: undefined,
    skippedAt: undefined,
  };
}

/**
 * Retoma um bloco em espera.
 *
 * No MESMO dia, ele só volta a ficar aberto — nada a separar. Em OUTRO dia,
 * o bloco antigo fica onde está (marcado como retomado) e nasce um bloco
 * novo hoje, ligado à mesma tarefa. Mover o antigo pra hoje levaria junto o
 * tempo trabalhado ontem, e o relatório passaria a mentir sobre os dois dias.
 *
 * O bloco novo começa com o que FALTAVA do planejado; se já tinha estourado,
 * volta com o planejado original em vez de um prazo zero ou negativo.
 * `anteriorMs` é o que este bloco já trazia de antes dele (`tempoAnteriorMs`).
 */
export function retomarBloco(
  block: ScheduleBlock,
  hoje: string,
  nowIso: string,
  novoId: string,
  proximaOrdem: number,
  anteriorMs = 0
): { antigo: ScheduleBlock; novo: ScheduleBlock | null } {
  if (block.date === hoje) {
    return { antigo: { ...block, parkedAt: undefined, resumedAt: undefined }, novo: null };
  }

  const faltavaMin = Math.ceil((block.plannedMinutes * MINUTE_MS - block.accumulatedMs - anteriorMs) / MINUTE_MS);
  const plannedMinutes = block.openEnded
    ? block.plannedMinutes
    : faltavaMin > 0
      ? faltavaMin
      : block.plannedMinutes;

  return {
    antigo: { ...block, resumedAt: nowIso },
    novo: {
      id: novoId,
      date: hoje,
      title: block.title,
      plannedMinutes,
      accumulatedMs: 0,
      order: proximaOrdem,
      topicId: block.topicId,
      taskId: block.taskId,
      openEnded: block.openEnded,
      // A meta e a classificação de intervalo são do TRABALHO que continua,
      // não do bloco de ontem em si — sem isto, retomar em outro dia parava
      // de contar pra meta e um intervalo retomado virava trabalho comum.
      metaIds: block.metaIds,
      isBreak: block.isBreak,
      continuaDe: block.id,
      // `programacaoId` fica de fora de propósito: o bloco novo não é o
      // expediente de hoje gerado pela programação, é uma continuação
      // manual — copiar o id faria dois blocos reivindicarem a mesma
      // identidade de ocorrência programada.
    },
  };
}

export function reopenBlock(block: ScheduleBlock): ScheduleBlock {
  return {
    ...block,
    completedAt: undefined,
    skippedAt: undefined,
    parkedAt: undefined,
    resumedAt: undefined,
  };
}

/** Zera o cronômetro sem apagar o bloco. */
export function resetBlock(block: ScheduleBlock): ScheduleBlock {
  return {
    ...block,
    accumulatedMs: 0,
    // Sem isto, o relatório de relógio (que lê `sessions`) continuava
    // mostrando o tempo de antes do reset enquanto o "acumulado" já
    // mostrava zero — dois números diferentes pro mesmo bloco.
    sessions: undefined,
    startedAt: undefined,
    completedAt: undefined,
    skippedAt: undefined,
    parkedAt: undefined,
    resumedAt: undefined,
  };
}

export interface ScheduleTotals {
  plannedMs: number;
  /**
   * Soma crua dos cronômetros, em que o mesmo minuto entra uma vez por tarefa
   * ligada. NÃO é quanto a pessoa trabalhou — pra isso, `tempo.ts`.
   */
  elapsedMs: number;
  doneCount: number;
  /** Encerrados sem terem sido feitos. */
  skippedCount: number;
  total: number;
  runningId: string | null;
  /** Todos os que estão correndo — pode ser mais de um em modo paralelo. */
  runningIds: string[];
}

export function scheduleTotals(
  blocks: ScheduleBlock[],
  now: number = Date.now()
): ScheduleTotals {
  let planned = 0;
  let elapsed = 0;
  let doneCount = 0;
  let skippedCount = 0;
  const runningIds: string[] = [];

  for (const b of blocks) {
    planned += plannedMs(b);
    elapsed += elapsedMs(b, now);
    if (b.completedAt) doneCount++;
    else if (b.skippedAt) skippedCount++;
    if (isRunning(b)) runningIds.push(b.id);
  }

  return {
    plannedMs: planned,
    elapsedMs: elapsed,
    doneCount,
    skippedCount,
    total: blocks.length,
    runningId: runningIds[0] ?? null,
    runningIds,
  };
}

export function blocksOfDay(blocks: ScheduleBlock[], date: string): ScheduleBlock[] {
  return blocks.filter((b) => b.date === date).sort((a, b) => a.order - b.order);
}

/**
 * Ordem de exibição do dia: o que ainda não foi feito primeiro, o concluído
 * no fim.
 *
 * Um bloco concluído no meio da lista empurra pra baixo justamente o que
 * ainda importa, e a cada tarefa terminada a próxima ficava mais escondida.
 * A `order` original é preservada dentro de cada grupo — reordenar tudo por
 * horário de conclusão embaralharia o plano do dia.
 */
export function ordenarParaExibicao(blocks: ScheduleBlock[]): ScheduleBlock[] {
  return [...blocks].sort((a, b) => {
    const feitoA = isFinished(a) ? 1 : 0;
    const feitoB = isFinished(b) ? 1 : 0;
    if (feitoA !== feitoB) return feitoA - feitoB;
    return a.order - b.order;
  });
}

/** Estica o tempo planejado do bloco. Nunca encolhe abaixo de 1 minuto. */
export function extendBlock(block: ScheduleBlock, minutos: number): ScheduleBlock {
  return { ...block, plannedMinutes: Math.max(1, block.plannedMinutes + minutos) };
}

/**
 * Cria um bloco já concluído, pro que foi feito sem cronômetro ligado.
 *
 * `minutosGastos` vira tempo acumulado E tempo planejado: registrar depois
 * significa que o combinado e o realizado são a mesma coisa, e inventar uma
 * diferença entre eles só sujaria o relatório.
 */
export function completedBlockData(minutosGastos: number, nowIso: string) {
  const minutos = Math.max(1, Math.round(minutosGastos));
  return {
    plannedMinutes: minutos,
    accumulatedMs: minutos * MINUTE_MS,
    completedAt: nowIso,
  };
}

/**
 * Instante em que o bloco rodando bate no teto do projeto, ou `null` sem teto.
 *
 * Quem continuou depois de já ter batido (`limiteDesdeMs`) tem o teto contado
 * dali em diante; o que foi feito antes não consome a janela nova.
 */
export function instanteDoLimite(block: ScheduleBlock, minutos: number | undefined): number | null {
  if (!minutos || !isRunning(block)) return null;
  const inicio = Date.parse(block.startedAt!);
  if (Number.isNaN(inicio)) return null;
  const usado = Math.max(0, block.accumulatedMs - (block.limiteDesdeMs ?? 0));
  return inicio + Math.max(0, minutos * MINUTE_MS - usado);
}

/**
 * Fecha sozinho um bloco que passou do teto de tempo do PROJETO — "pedido de
 * agência não passa de 30 min, se chegou lá é porque esqueci de concluir".
 *
 * Fecha NO INSTANTE do teto, não no da checagem: com o app suspenso por três
 * horas, as três horas entrariam como trabalho que ninguém fez.
 *
 * Só bloco de trabalho (não intervalo) rodando de verdade entra na checagem;
 * sem `topicId` não há de onde ler o teto. Idempotente como
 * `materializarProgramacoes`: sem nada pra fechar, devolve o MESMO board.
 */
export function autoConcluirBlocos(
  board: Board,
  now: number = Date.now()
): { board: Board; mudou: boolean } {
  let atual = board;
  let mudou = false;

  for (const block of board.schedule) {
    if (block.isBreak || !block.topicId) continue;
    const limite = board.topics.find((t) => t.id === block.topicId)?.autoCompleteMinutes;
    const fim = instanteDoLimite(block, limite);
    if (fim === null || fim > now) continue;

    mudou = true;
    const fimIso = new Date(fim).toISOString();
    const dia = localDayOf(fimIso);
    atual = {
      ...atual,
      schedule: atual.schedule.map((x) => (x.id === block.id ? completeBlock(x, fimIso) : x)),
    };
    // Mesma função de conclusão dos outros caminhos — sem isso, uma tarefa
    // recorrente concluída sozinha por tempo nunca gerava a próxima.
    if (block.taskId) atual = concluirTarefaNoBoard(atual, block.taskId, fimIso, dia);
    atual = aplicarMetasDoBloco(atual, block, dia);
  }

  return { board: atual, mudou };
}

/** Minutos padrão de um intervalo — o "10 minutinhos off". */
export const BREAK_MINUTES = 10;
/** Quanto cada toque no "+" acrescenta. */
export const EXTEND_MINUTES = 5;
