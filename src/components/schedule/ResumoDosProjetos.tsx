"use client";

import { useApp } from "@/context/AppContext";
import { sortTasks } from "@/lib/task-filters";
import { taskBelongsToTopic } from "@/lib/task-utils";
import { isWishlist } from "@/lib/wishlist";

const POR_PROJETO = 4;

/**
 * O que está em aberto, por projeto, logo abaixo do cronograma.
 *
 * O app abre no Cronograma. Quem ainda não montou o dia via uma tela vazia, e no
 * celular os projetos ficam atrás do menu: parecia que as tarefas tinham sumido.
 */
export function ResumoDosProjetos({ onAbrir }: { onAbrir: (topicId: string) => void }) {
  const { topics, tasks } = useApp();
  const projetos = topics
    .filter((t) => !t.archivedAt && !t.deletedAt && !isWishlist(t))
    .map((topico) => ({
      topico,
      abertas: sortTasks(
        tasks.filter(
          (t) => !t.deletedAt && !t.archivedAt && t.status !== "done" && taskBelongsToTopic(t, topico.id)
        ),
        "priority"
      ),
    }));
  if (projetos.length === 0) return null;

  return (
    <section className="mx-auto max-w-2xl px-4 pb-6" aria-label="Seus projetos">
      <h2 className="mb-2 font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--foreground)]">
        Seus projetos
      </h2>
      <ul className="space-y-2">
        {projetos.map(({ topico, abertas }) => (
          <li key={topico.id}>
            <button
              onClick={() => onAbrir(topico.id)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition hover:border-[var(--accent)]"
            >
              <span className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: topico.color }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--foreground)]">
                  {topico.name}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]">
                  {abertas.length === 0
                    ? "nada em aberto"
                    : `${abertas.length} em aberto`}
                </span>
              </span>
              {abertas.slice(0, POR_PROJETO).map((t) => (
                <span key={t.id} className="mt-1.5 block truncate pl-5 text-xs text-[var(--muted)]">
                  {t.title}
                </span>
              ))}
              {abertas.length > POR_PROJETO && (
                <span className="mt-1.5 block pl-5 text-xs text-[var(--accent)]">
                  Ver mais {abertas.length - POR_PROJETO}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
