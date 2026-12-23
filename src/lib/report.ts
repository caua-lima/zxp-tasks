import { Board, ScheduleBlock, Task } from "./types";
import { elapsedMs, plannedMs } from "./schedule";
import { FatiaDeConcorrencia, tempoDoPeriodo } from "./tempo";
import { addDaysISO, localDayOf, todayISO } from "./date-utils";

/**
 * Bloco começado num dia e concluído em outro.
 *
 * O caso real: começar às 23h40 e terminar 00h20. O tempo continua contando
 * no dia em que o bloco foi planejado — é a mesma sessão de trabalho, e
 * partir o total no meio da noite não ajudaria ninguém a entender o próprio
 * dia. Mas a tarefa vinculada é marcada como concluída no instante em que
 * foi concluída, ou seja, já no dia seguinte.
 *
 * Essas duas verdades juntas fazem os números "não baterem" se ninguém
 * disser nada. Por isso o relatório mostra a virada em vez de escondê-la.
 */
export interface ViradaDeDia {
  id: string;
  title: string;
  /** Dia a que o bloco pertence (onde o tempo é contado). */
  diaDoBloco: string;
  /** Dia local em que foi efetivamente concluído. */
  diaDaConclusao: string;
  elapsedMs: number;
}

export interface DiaDoRelatorio {
  date: string;
  /** Só blocos de trabalho — intervalo tem seu próprio total. */
  plannedMs: number;
  /** Tempo de RELÓGIO do dia: cada minuto uma vez, tenha quantos cronômetros tiver. */
  relogioMs: number;
  /** Parte de `relogioMs` reconstruída de registro antigo, sem medição. */
  estimadoMs: number;
  /** Informado sem horário ("Já fiz"). Não está dentro de `relogioMs`. */
  semHorarioMs: number;
  /** O `relogioMs` repartido por quantos cronômetros corriam em cada instante. */
  concorrencia: FatiaDeConcorrencia[];
  intervaloMs: number;
  blocosFeitos: number;
  /** Encerrados como "não fiz" — fechados, mas não produtividade. */
  blocosNaoFeitos: number;
  blocosTotal: number;
  /** Tarefas cujo `completedAt` cai neste dia local. */
  tarefasConcluidas: number;
  viradas: ViradaDeDia[];
}

export interface Relatorio {
  de: string;
  ate: string;
  dias: DiaDoRelatorio[];
  totalPlanejadoMs: number;
  totalRelogioMs: number;
  totalEstimadoMs: number;
  totalSemHorarioMs: number;
  /** Soma das fatias de cada dia do período, por nível de concorrência. */
  concorrencia: FatiaDeConcorrencia[];
  totalIntervaloMs: number;
  blocosFeitos: number;
  blocosNaoFeitos: number;
  blocosTotal: number;
  tarefasConcluidas: number;
  viradas: ViradaDeDia[];
  /** Dia com mais tempo trabalhado no período; null se ninguém trabalhou. */
  melhorDia: DiaDoRelatorio | null;
}

/** Tudo que a pessoa fez no dia, medido ou informado. Pra comparar um dia com outro. */
export const feitoNoDia = (d: Pick<DiaDoRelatorio, "relogioMs" | "semHorarioMs">) => d.relogioMs + d.semHorarioMs;

function diasDoIntervalo(de: string, ate: string): string[] {
  const dias: string[] = [];
  let atual = de;
  // Trava de segurança: intervalo invertido ou data inválida não pode virar
  // laço infinito na tela de relatório.
  for (let i = 0; i < 400 && atual <= ate; i++) {
    dias.push(atual);
    atual = addDaysISO(atual, 1);
  }
  return dias;
}

function ehVirada(block: ScheduleBlock): boolean {
  if (!block.completedAt) return false;
  return localDayOf(block.completedAt) !== block.date;
}

/**
 * Monta o relatório do período. Datas são dias locais "AAAA-MM-DD" — usar
 * UTC aqui jogaria tudo que acontece depois das 21h no dia seguinte.
 */
export function montarRelatorio(
  board: Board,
  de: string,
  ate: string = todayISO(),
  agora: number = Date.now()
): Relatorio {
  const tempo = tempoDoPeriodo(board.schedule, de, ate, agora);
  const dias = diasDoIntervalo(de, ate);
  const dentroDoPeriodo = new Set(dias);

  const concluidasPorDia = new Map<string, number>();
  for (const t of board.tasks) {
    if (!t.completedAt || t.deletedAt) continue;
    const dia = localDayOf(t.completedAt);
    if (!dentroDoPeriodo.has(dia)) continue;
    concluidasPorDia.set(dia, (concluidasPorDia.get(dia) ?? 0) + 1);
  }

  const porDia = new Map<string, ScheduleBlock[]>();
  for (const b of board.schedule) {
    if (!dentroDoPeriodo.has(b.date)) continue;
    const lista = porDia.get(b.date);
    if (lista) lista.push(b);
    else porDia.set(b.date, [b]);
  }

  const linhas: DiaDoRelatorio[] = dias.map((date) => {
    const blocos = porDia.get(date) ?? [];
    const trabalho = blocos.filter((b) => !b.isBreak);
    const intervalos = blocos.filter((b) => b.isBreak);

    return {
      date,
      plannedMs: trabalho.reduce((soma, b) => soma + plannedMs(b), 0),
      relogioMs: tempo.porDia.get(date)?.relogioMs ?? 0,
      estimadoMs: tempo.porDia.get(date)?.estimadoMs ?? 0,
      semHorarioMs: tempo.porDia.get(date)?.semHorarioMs ?? 0,
      concorrencia: tempo.porDia.get(date)?.concorrencia ?? [],
      intervaloMs: intervalos.reduce((soma, b) => soma + elapsedMs(b, agora), 0),
      blocosFeitos: trabalho.filter((b) => b.completedAt).length,
      blocosNaoFeitos: trabalho.filter((b) => b.skippedAt).length,
      blocosTotal: trabalho.length,
      tarefasConcluidas: concluidasPorDia.get(date) ?? 0,
      viradas: blocos.filter(ehVirada).map((b) => ({
        id: b.id,
        title: b.title,
        diaDoBloco: b.date,
        diaDaConclusao: localDayOf(b.completedAt!),
        elapsedMs: elapsedMs(b, agora),
      })),
    };
  });

  const soma = (pegar: (d: DiaDoRelatorio) => number) =>
    linhas.reduce((total, d) => total + pegar(d), 0);

  // Melhor dia pelo relógio, não pela soma: um dia de 4h com três cronômetros
  // ligados juntos ganharia de um de 9h de trabalho seguido.
  const comTrabalho = linhas.filter((d) => feitoNoDia(d) > 0);
  const melhorDia =
    comTrabalho.length === 0
      ? null
      : comTrabalho.reduce((a, b) => (feitoNoDia(b) > feitoNoDia(a) ? b : a));

  return {
    de,
    ate,
    dias: linhas,
    totalPlanejadoMs: soma((d) => d.plannedMs),
    totalRelogioMs: tempo.relogioMs,
    totalEstimadoMs: tempo.estimadoMs,
    totalSemHorarioMs: tempo.semHorarioMs,
    concorrencia: tempo.concorrencia,
    totalIntervaloMs: soma((d) => d.intervaloMs),
    blocosFeitos: soma((d) => d.blocosFeitos),
    blocosNaoFeitos: soma((d) => d.blocosNaoFeitos),
    blocosTotal: soma((d) => d.blocosTotal),
    tarefasConcluidas: soma((d) => d.tarefasConcluidas),
    viradas: linhas.flatMap((d) => d.viradas),
    melhorDia,
  };
}

export interface TarefaConcluida {
  task: Task;
  /** Dia local da conclusão. */
  dia: string;
}

/** Tarefas concluídas no período, da mais recente pra mais antiga. */
export function tarefasConcluidasNoPeriodo(
  board: Board,
  de: string,
  ate: string = todayISO()
): TarefaConcluida[] {
  return board.tasks
    .filter((t) => t.completedAt && !t.deletedAt)
    .map((t) => ({ task: t, dia: localDayOf(t.completedAt!) }))
    .filter((x) => x.dia >= de && x.dia <= ate)
    .sort((a, b) => (b.task.completedAt! < a.task.completedAt! ? -1 : 1));
}
