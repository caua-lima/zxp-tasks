"use client";

import { useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { formatBRL } from "@/lib/money";
import { getNextAction } from "@/lib/project-utils";
import { calculateTopicProgress } from "@/lib/task-utils";
import { Task, Topic } from "@/lib/types";
import { isWishlist, wishlistTotals } from "@/lib/wishlist";
import { NovoProjeto } from "../NovoProjeto";
import { Icone } from "../ui/Icone";

function CartaoDoProjeto({ topic, tasks, onAbrir }: { topic: Topic; tasks: Task[]; onAbrir: () => void }) {
  const desejos = isWishlist(topic);
  const p = calculateTopicProgress(tasks, topic.id);
  const totais = desejos ? wishlistTotals(tasks, topic.id) : null;
  const proxima = getNextAction(tasks, topic.id);
  const abertas = p.total - p.done;
  return (
    <li>
      <button
        type="button"
        onClick={onAbrir}
        className="painel flex h-full w-full cursor-pointer flex-col p-4 text-left transition-colors duration-150 hover:bg-[var(--surface2)]"
      >
        <span className="flex items-start gap-3">
          <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: topic.color }} aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words text-[17px] font-semibold leading-snug text-[var(--foreground)]">
            {topic.name}
          </span>
          <Icone nome={desejos ? "sacola" : "proximo"} tamanho={18} className="mt-1 text-[var(--muted)]" />
        </span>
        {totais && (
          <span className="mt-2 text-xl font-semibold tabular-nums text-[var(--foreground)]">
            {formatBRL(totais.wantedCents)}
          </span>
        )}
        <span className="mt-1.5 block text-sm text-[var(--muted)]">
          {proxima ? (
            <>
              <span className="sr-only">{desejos ? "Próximo a comprar: " : "Próxima ação: "}</span>
              <span className="line-clamp-2 break-words">{proxima.title}</span>
            </>
          ) : p.total === 0 ? (
            "Vazio. Toque pra adicionar."
          ) : desejos ? (
            "Tudo comprado."
          ) : (
            "Tudo feito."
          )}
        </span>
        {p.total > 0 && (
          <span className="mt-auto block pt-3">
            <span className="flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-[var(--muted)]">
              <span>
                {desejos
                  ? `${abertas} ${abertas === 1 ? "item" : "itens"} · ${p.done} ${p.done === 1 ? "comprado" : "comprados"}`
                  : `${abertas} em aberto · ${p.done} de ${p.total} feitas`}
              </span>
              {p.overdue > 0 && (
                <span className="text-[var(--danger)]">
                  {p.overdue} {p.overdue === 1 ? "atrasada" : "atrasadas"}
                </span>
              )}
            </span>
            <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--surface3)]">
              <span className="block h-full rounded-full bg-[var(--success)]" style={{ width: `${p.percent}%` }} />
            </span>
          </span>
        )}
      </button>
    </li>
  );
}

/** As pastas onde as tarefas e os desejos moram. Bater o olho e escolher onde entrar. */
export function GoalsView({ onOpenTopic }: { onOpenTopic: (id: string) => void }) {
  const { topics, tasks, groups } = useApp();
  const [criando, setCriando] = useState(false);

  // A mesma ordem do menu: por grupo, e "Outros" no fim.
  const secoes = useMemo(() => {
    const ativos = topics.filter((t) => !t.archivedAt && !t.deletedAt);
    const ordenados = [...groups].sort((a, b) => a.order - b.order);
    const ids = new Set(ordenados.map((g) => g.id));
    return [
      ...ordenados.map((g) => ({ id: g.id, nome: g.name, lista: ativos.filter((t) => t.groupId === g.id) })),
      { id: "", nome: "Outros", lista: ativos.filter((t) => !t.groupId || !ids.has(t.groupId)) },
    ].filter((s) => s.lista.length > 0);
  }, [topics, groups]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3 px-1 pt-1">
        <h1 className="titulo-tela text-[var(--foreground)]">Projetos</h1>
        {!criando && (
          <button type="button" onClick={() => setCriando(true)} className="botao botao-primario">
            <Icone nome="adicionar" tamanho={18} />
            Novo projeto
          </button>
        )}
      </header>

      {criando && (
        <section aria-label="Novo projeto" className="painel max-w-lg p-4">
          <NovoProjeto aoCancelar={() => setCriando(false)} aoCriar={(t) => onOpenTopic(t.id)} />
        </section>
      )}

      {secoes.length === 0 && !criando && (
        <p className="painel p-6 text-center text-[15px] text-[var(--muted)]">
          Nenhum projeto ainda. Crie o primeiro pra guardar tarefas ou uma lista de desejos.
        </p>
      )}
      {secoes.map(({ id, nome, lista }) => (
        <section key={id} aria-label={nome}>
          {(secoes.length > 1 || id) && <h2 className="titulo-secao mb-2 px-1 text-[var(--foreground)]">{nome}</h2>}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((topic) => (
              <CartaoDoProjeto key={topic.id} topic={topic} tasks={tasks} onAbrir={() => onOpenTopic(topic.id)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
