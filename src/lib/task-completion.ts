import { Board } from "./types";
import { createRecurringTask, idDaProximaOcorrencia } from "./recurrence";
import { aplicarConclusaoNasMetas } from "./metas";

/**
 * Conclui UMA tarefa com a mesma semântica em qualquer lugar do app que
 * concluir passe a chamar: carimba `completedAt` (sem apagar o que já
 * tinha), gera a próxima ocorrência de quem é recorrente — uma única vez,
 * guardado por `recurrenceSpawned` — e marca o dia nas metas ligadas a ela.
 *
 * Existia batido em quatro lugares diferentes (concluir pelo quadro,
 * concluir bloco do cronograma, auto-conclusão por tempo, "já fiz" com
 * tarefa existente), e só UM deles gerava a próxima ocorrência — concluir
 * uma recorrente pelo cronograma quebrava a corrente sem avisar. Função
 * única em vez de regra espalhada: só existe um jeito de "concluir".
 *
 * Idempotente: tarefa já concluída não é reprocessada (não gera segunda
 * ocorrência, não regrava a data de conclusão).
 *
 * O id da próxima sai do id desta (`idDaProximaOcorrencia`): a mesma conclusão
 * vista por dois aparelhos cria uma ocorrência só.
 */
export function concluirTarefaNoBoard(
  board: Board,
  taskId: string,
  nowIso: string,
  dia: string,
  gerarId: () => string = () => idDaProximaOcorrencia(taskId)
): Board {
  const alvo = board.tasks.find((t) => t.id === taskId);
  if (!alvo || alvo.status === "done") return board;

  const deveGerarProxima = !!alvo.recurrence && !alvo.recurrenceSpawned;
  const tasks = board.tasks.map((t) =>
    t.id === taskId
      ? {
          ...t,
          status: "done" as const,
          completedAt: t.completedAt ?? nowIso,
          recurrenceSpawned: t.recurrenceSpawned || deveGerarProxima,
          updatedAt: nowIso,
        }
      : t
  );

  if (deveGerarProxima) {
    const proxima = createRecurringTask(alvo, gerarId(), nowIso);
    if (proxima && !tasks.some((t) => t.id === proxima.id)) tasks.push(proxima);
  }

  return aplicarConclusaoNasMetas({ ...board, tasks }, [taskId], dia);
}
