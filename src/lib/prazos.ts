import { addDaysISO, localDayOf } from "./date-utils";
import { getTaskPriorityScore, visibleTasks } from "./task-utils";
import { Board, Task } from "./types";

/**
 * Toda tarefa tem prazo. Desejo não: "comprar um tripé" não vence.
 *
 * O formulário exige a data; o que ainda chega sem ela (tarefa antiga, ou vinda
 * do Market) aparece no Cronograma pra pessoa escolher, sem o app inventar uma.
 */

type Quadro = Pick<Board, "tasks" | "topics">;

/** Tarefas de projeto ativo, fora desejos, arquivadas e lixeira. */
function tarefasQueVencem({ tasks, topics }: Quadro): Task[] {
  const valem = new Set(topics.filter((t) => !t.archivedAt && !t.deletedAt && t.kind !== "wishlist").map((t) => t.id));
  return visibleTasks(tasks).filter((t) => valem.has(t.topicId));
}

const porUrgencia = (a: Task, b: Task) =>
  (a.dueDate ?? "").localeCompare(b.dueDate ?? "") ||
  getTaskPriorityScore(b.priority) - getTaskPriorityScore(a.priority) ||
  a.createdAt.localeCompare(b.createdAt);

export interface ParaConcluir {
  /** Venceram antes e seguem em aberto. Só em hoje: é onde dá pra resolver. */
  atrasadas: Task[];
  /** Vencem neste dia e estão em aberto. */
  doDia: Task[];
  /** As deste dia já concluídas, e as atrasadas resolvidas hoje. */
  feitas: Task[];
}

export function paraConcluir(quadro: Quadro, dia: string, hoje: string): ParaConcluir {
  const tarefas = tarefasQueVencem(quadro).filter((t) => !!t.dueDate).sort(porUrgencia);
  const ehHoje = dia === hoje;
  const abertas = tarefas.filter((t) => t.status !== "done");
  return {
    atrasadas: ehHoje ? abertas.filter((t) => t.dueDate! < hoje) : [],
    doDia: abertas.filter((t) => t.dueDate === dia),
    feitas: tarefas.filter(
      (t) =>
        t.status === "done" &&
        (t.dueDate === dia || (ehHoje && t.dueDate! < hoje && !!t.completedAt && localDayOf(t.completedAt) === hoje))
    ),
  };
}

export function tarefasSemPrazo(quadro: Quadro): Task[] {
  return tarefasQueVencem(quadro)
    .filter((t) => t.status !== "done" && !t.dueDate)
    .sort(porUrgencia);
}

/** Até esta hora, quem vira a noite ainda está fechando o dia anterior. */
const FIM_DA_MADRUGADA = 5;

/**
 * As tarefas que venciam no dia e quantas foram concluídas até ele acabar.
 * Concluir depois resolve a tarefa, mas não muda como aquele dia foi.
 */
export function prazosCumpridos(quadro: Quadro, dia: string): { feitas: number; total: number } {
  const doDia = tarefasQueVencem(quadro).filter((t) => t.dueDate === dia);
  const seguinte = addDaysISO(dia, 1);
  const noPrazo = (t: Task) => {
    if (t.status !== "done" || !t.completedAt) return false;
    const quando = localDayOf(t.completedAt);
    return quando <= dia || (quando === seguinte && new Date(t.completedAt).getHours() < FIM_DA_MADRUGADA);
  };
  return { feitas: doDia.filter(noPrazo).length, total: doDia.length };
}
