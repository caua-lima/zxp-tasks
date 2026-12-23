import { localDayOf } from "./date-utils";
import { getTasksDueToday, visibleTasks } from "./task-utils";
import { Task } from "./types";

export const MAXIMO_DE_FOCOS = 3;

/**
 * A régua do dia. Recebe TODAS as tarefas, nunca a lista já filtrada: buscar um
 * nome ou escolher uma prioridade não muda quanto do dia foi feito.
 *
 * A mesma tarefa pode ser foco e ter prazo hoje; por id, ela conta uma vez.
 * Id de tarefa que sumiu (apagada, arquivada) não ocupa vaga.
 */
export function tarefasDoDia(tasks: Task[], focoIds: string[], hoje: string) {
  const ativas = visibleTasks(tasks);
  const porId = new Map(ativas.map((t) => [t.id, t]));
  const focos = [...new Set(focoIds)].map((id) => porId.get(id)).filter((t): t is Task => !!t);
  const feitas = new Set(
    ativas.filter((t) => t.status === "done" && t.completedAt && localDayOf(t.completedAt) === hoje).map((t) => t.id)
  );
  const pendentes = new Set(
    [...getTasksDueToday(ativas, hoje), ...focos].filter((t) => t.status !== "done").map((t) => t.id)
  );
  return {
    focos,
    focosFeitos: focos.filter((t) => t.status === "done").length,
    vagas: Math.max(0, MAXIMO_DE_FOCOS - focos.length),
    feitas: feitas.size,
    total: feitas.size + pendentes.size,
  };
}
