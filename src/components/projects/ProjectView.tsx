"use client";

import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { useExecucao } from "@/context/ExecucaoContext";
import { useAuth } from "@/context/AuthContext";
import type { EstadoDaPonte } from "@/context/usePonteMarket";
import { ehDono } from "@/lib/acessos";
import { podeUnirAoMarket } from "@/lib/ponte-market";
import { TaskFilters } from "@/lib/task-filters";
import { Task, Topic } from "@/lib/types";
import {
  getNextAction,
  getRecentlyCompleted,
  topicStats,
  topicInsights,
} from "@/lib/project-utils";
import { PRIORITY_COLOR, PRIORITY_ORDER, PRIORITY_TINT } from "@/lib/priority";
import { getOverdueTasks, taskBelongsToTopic } from "@/lib/task-utils";
import { execucoesPorTarefa } from "@/lib/task-execution";
import { formatMinutes } from "@/lib/weekly-review";
import { formatDateShort, localDayOf } from "@/lib/date-utils";
import { isWishlist, priorityLabel, statusLabel, topicKind, wishlistTotals } from "@/lib/wishlist";
import { formatBRL } from "@/lib/money";
import { TaskModal } from "../TaskModal";
import { TaskRow } from "../today/TaskRow";
import { MindMap } from "../MindMap";
import { KanbanBoard } from "../KanbanBoard";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";
import { ItemDeMenu, Menu } from "../ui/Menu";
import { Secao, Vazio } from "../ui/Secao";

const SEM_FILTRO: TaskFilters = {};
const dias = (n: number) => (n === 1 ? "1 dia" : `${n} dias`);

/** Quantas concluídas aparecem antes de "Ver todas": a lista só cresce. */
const CONCLUIDAS_A_VISTA = 5;

/** Onde ficam as concluídas: o quadro só mostra o que está em aberto. */
function Concluidas({
  tarefas,
  topic,
  mostrarTarefa,
  onAbrir,
  onIniciar,
  onVoltar,
}: {
  tarefas: Task[];
  topic: Topic;
  mostrarTarefa?: string;
  onAbrir: (task: Task) => void;
  onIniciar: (task: Task) => void;
  onVoltar: (task: Task) => void;
}) {
  const [todas, setTodas] = useState(false);
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!mostrarTarefa) return;
    const item = lista.current?.querySelector<HTMLElement>(`[data-concluida="${CSS.escape(mostrarTarefa)}"]`);
    item?.scrollIntoView({ block: "nearest" });
    item?.focus({ preventScroll: true });
  }, [mostrarTarefa]);

  const wishlist = isWishlist(topic);
  const visiveis = todas
    ? tarefas
    : tarefas.filter((t, i) => i < CONCLUIDAS_A_VISTA || t.id === mostrarTarefa);
  return (
    <Secao
      titulo={wishlist ? "Comprados recentemente" : "Concluídas recentemente"}
      quantidade={tarefas.length}
      recolhivel
      comecaAberta
    >
      {tarefas.length === 0 ? (
        <Vazio>{wishlist ? "Nada comprado por aqui ainda." : "Nada concluído por aqui ainda."}</Vazio>
      ) : (
        <ul ref={lista} className="space-y-2">
          {visiveis.map((task) => (
            <li key={task.id} className="flex items-center gap-1 rounded-2xl bg-[var(--surface2)] pr-1.5">
              <button
                type="button"
                data-concluida={task.id}
                onClick={() => onAbrir(task)}
                className="item min-w-0 flex-1 bg-transparent py-2"
              >
                <Icone nome="concluir" tamanho={18} className="text-[var(--success)]" />
                <span className="min-w-0 flex-1 break-words">{task.title}</span>
                {task.completedAt && (
                  <span className="shrink-0 text-xs tabular-nums">{formatDateShort(localDayOf(task.completedAt))}</span>
                )}
              </button>
              <Menu
                rotulo={`Opções de ${task.title}`}
                itens={[
                  ...(wishlist
                    ? []
                    : [{ rotulo: "Reabrir e iniciar", icone: "reabrir" as const, aoEscolher: () => onIniciar(task) }]),
                  {
                    rotulo: `Voltar para ${statusLabel("todo", topicKind(topic))}`,
                    icone: "anterior",
                    aoEscolher: () => onVoltar(task),
                  },
                ]}
                className="botao botao-icone bg-transparent text-[var(--muted)]"
              />
            </li>
          ))}
        </ul>
      )}
      {visiveis.length < tarefas.length && (
        <button type="button" onClick={() => setTodas(true)} className="botao mt-2 w-full">
          Ver todas as {tarefas.length}
        </button>
      )}
    </Secao>
  );
}

/** Só o dono vê: a aba de Tarefas do Market que se une aqui é a dele. */
function EspelhoNoMarket({
  projeto,
  ligado,
  ponte,
  onMudar,
}: {
  projeto: string;
  ligado: boolean;
  ponte: EstadoDaPonte;
  onMudar: (ligado: boolean) => void;
}) {
  if (!podeUnirAoMarket(projeto)) return null;
  if (!ligado) {
    return (
      <button type="button" onClick={() => onMudar(true)} className="botao botao-menor">
        <Icone nome="link" tamanho={16} />
        Unir com o ZXP Market
      </button>
    );
  }

  const erro = ponte.estado === "erro";
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 text-sm text-[var(--muted)]">
      <Icone nome={erro ? "alerta" : "link"} tamanho={16} className={erro ? "text-[var(--danger)]" : ""} />
      <span aria-live="polite">
        Unido ao ZXP Market,{" "}
        <span className={erro ? "text-[var(--danger)]" : undefined}>
          {erro ? ponte.mensagem : ponte.estado === "sincronizando" ? "sincronizando" : "em dia"}
        </span>
      </span>
      <button type="button" onClick={() => onMudar(false)} className="botao botao-menor">
        Desligar
      </button>
    </span>
  );
}

/** Um número com o nome embaixo. */
function Numero({ valor, nome, cor }: { valor: string; nome: ReactNode; cor?: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface2)] p-3">
      <p className="font-[family-name:var(--font-display)] text-xl font-semibold tabular-nums" style={{ color: cor ?? "var(--foreground)" }}>
        {valor}
      </p>
      <p className="text-xs text-[var(--muted)]">{nome}</p>
    </div>
  );
}

export function ProjectView({
  topicId,
  mostrarTarefa,
}: {
  topicId: string;
  /** Tarefa a revelar, no quadro ou entre as concluídas, vinda de "Ver no projeto". */
  mostrarTarefa?: string;
}) {
  const {
    topics,
    tasks,
    schedule,
    updateTopic,
    archiveTopic,
    restoreTopic,
    espelharNoMarket,
    ponteMarket,
  } = useApp();
  const { concluir, iniciar, mudarColuna } = useExecucao();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [modalTask, setModalTask] = useState<Task | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  // Quadro aberto por padrão: é a visão que responde "o que falta aqui".
  const [visual, setVisual] = useState<"kanban" | "mapa" | "nenhum">("kanban");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [editingAutoComplete, setEditingAutoComplete] = useState(false);
  const [autoCompleteDraft, setAutoCompleteDraft] = useState("");

  // Excluído conta como "não encontrado" aqui: o registro continua existindo
  // só pra tarefas órfãs terem uma referência válida, não pra abrir a
  // página do projeto de novo.
  const topic = topics.find((t) => t.id === topicId && !t.deletedAt);

  const stats = useMemo(() => topicStats(tasks, topicId), [tasks, topicId]);
  const insights = useMemo(() => topicInsights(tasks, topicId), [tasks, topicId]);
  const wishlist = isWishlist(topic);
  const totals = useMemo(
    () => (wishlist ? wishlistTotals(tasks, topicId) : null),
    [wishlist, tasks, topicId]
  );
  const execucoes = useMemo(() => execucoesPorTarefa(schedule), [schedule]);
  const nextAction = useMemo(() => getNextAction(tasks, topicId), [tasks, topicId]);
  const concluidas = useMemo(() => getRecentlyCompleted(tasks, topicId), [tasks, topicId]);
  const doing = useMemo(
    () =>
      tasks.filter(
        (t) => taskBelongsToTopic(t, topicId) && !t.deletedAt && !t.archivedAt && t.status === "doing"
      ),
    [tasks, topicId]
  );
  const overdue = useMemo(
    () => getOverdueTasks(tasks).filter((t) => taskBelongsToTopic(t, topicId)),
    [tasks, topicId]
  );

  if (!topic) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-[var(--muted)]">
        Projeto não encontrado.
      </div>
    );
  }

  function open(task: Task) {
    setModalTask(task);
    setModalOpen(true);
  }

  const linha = (task: Task) => (
    <TaskRow
      key={task.id}
      task={task}
      topic={topic}
      semProjeto
      execucao={execucoes.get(task.id)}
      onOpen={() => open(task)}
      onComplete={() => concluir({ taskId: task.id })}
    />
  );

  function salvarDescricao() {
    updateTopic(topicId, { description: descriptionDraft.trim() });
    setEditingDescription(false);
  }

  function salvarLimite() {
    const min = Math.round(Number(autoCompleteDraft));
    updateTopic(topicId, { autoCompleteMinutes: min > 0 ? min : undefined });
    setEditingAutoComplete(false);
  }

  function editarNome() {
    setNameDraft(topic!.name);
    setEditingName(true);
  }

  // Nome vazio deixaria o projeto sem jeito de ser identificado em lugar
  // nenhum — nem na barra lateral, nem no seletor de tópico da tarefa.
  function salvarNome() {
    const limpo = nameDraft.trim();
    if (limpo) updateTopic(topicId, { name: limpo });
    setEditingName(false);
  }

  const opcoes: ItemDeMenu[] = [
    { rotulo: "Renomear", icone: "editar", aoEscolher: editarNome },
    {
      rotulo: topic.description ? "Editar descrição" : "Adicionar descrição",
      icone: "editar",
      aoEscolher: () => {
        setDescriptionDraft(topic.description ?? "");
        setEditingDescription(true);
      },
    },
    ...(wishlist
      ? []
      : [
          {
            rotulo: "Concluir sozinho após um tempo",
            icone: "cronograma" as const,
            dica: topic.autoCompleteMinutes ? `Hoje: ${topic.autoCompleteMinutes} min` : "Pra cronômetro esquecido ligado",
            aoEscolher: () => {
              setAutoCompleteDraft(String(topic.autoCompleteMinutes ?? ""));
              setEditingAutoComplete(true);
            },
          },
        ]),
    topic.archivedAt
      ? {
          rotulo: "Restaurar",
          icone: "restaurar",
          aoEscolher: () => {
            restoreTopic(topicId);
            showToast("Projeto restaurado.");
          },
        }
      : { rotulo: "Arquivar", icone: "arquivar", aoEscolher: () => setConfirmArchive(true) },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 p-4">
      <header className="painel p-4">
        <div className="flex items-start gap-3">
          <span className="mt-2.5 h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: topic.color }} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            {editingName ? (
              <input
                autoFocus
                value={nameDraft}
                // Nome inteiro selecionado ao abrir: renomear quase sempre é
                // trocar o nome, não emendar no fim dele.
                onFocus={(e) => e.target.select()}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={salvarNome}
                onKeyDown={(e) => {
                  if (e.key === "Enter") salvarNome();
                  if (e.key === "Escape") setEditingName(false);
                }}
                aria-label={`Novo nome de ${topic.name}`}
                className="campo max-w-xl"
              />
            ) : (
              <h1 className="titulo-tela break-words text-[var(--foreground)]">
                <button type="button" onClick={editarNome} title="Renomear" className="cursor-text rounded-lg text-left hover:text-[var(--gelo)] pointer-coarse:min-h-11">
                  {topic.name}
                </button>
                {topic.archivedAt && (
                  <span className="ml-2 inline-block rounded-lg bg-[var(--surface3)] px-2 py-0.5 align-middle font-[family-name:var(--font-sans)] text-xs font-medium tracking-normal text-[var(--muted)]">
                    Arquivado
                  </span>
                )}
              </h1>
            )}
            {topic.description && !editingDescription && (
              <p className="mt-1 max-w-3xl whitespace-pre-line break-words text-[15px] text-[var(--muted)]">{topic.description}</p>
            )}
          </div>
          <Menu rotulo={`Opções de ${topic.name}`} itens={opcoes} className="botao botao-icone bg-transparent text-[var(--muted)]" />
        </div>

        {editingDescription && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              salvarDescricao();
            }}
            className="mt-3 max-w-3xl space-y-2"
          >
            <label htmlFor="projeto-descricao" className="rotulo">
              Descrição
            </label>
            <textarea
              id="projeto-descricao"
              autoFocus
              rows={3}
              value={descriptionDraft}
              onChange={(e) => setDescriptionDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setEditingDescription(false);
              }}
              className="campo resize-y"
            />
            <div className="flex gap-2">
              <button type="submit" className="botao botao-primario">
                Salvar
              </button>
              <button type="button" onClick={() => setEditingDescription(false)} className="botao">
                Cancelar
              </button>
            </div>
          </form>
        )}

        {editingAutoComplete && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              salvarLimite();
            }}
            className="mt-3 flex flex-wrap items-end gap-2"
          >
            <div>
              <label htmlFor="projeto-limite" className="rotulo">
                Concluir sozinho após, em minutos
              </label>
              <input
                id="projeto-limite"
                autoFocus
                type="number"
                inputMode="numeric"
                min={1}
                value={autoCompleteDraft}
                onChange={(e) => setAutoCompleteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditingAutoComplete(false);
                }}
                className="campo w-40 tabular-nums"
              />
            </div>
            <button type="submit" className="botao botao-primario">
              Salvar
            </button>
            {topic.autoCompleteMinutes ? (
              <button
                type="button"
                onClick={() => {
                  updateTopic(topicId, { autoCompleteMinutes: undefined });
                  setEditingAutoComplete(false);
                }}
                className="botao"
              >
                Desligar
              </button>
            ) : (
              <button type="button" onClick={() => setEditingAutoComplete(false)} className="botao">
                Cancelar
              </button>
            )}
          </form>
        )}

        {totals ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Numero
              valor={formatBRL(totals.wantedCents)}
              nome={
                <>
                  {totals.itemsWanted} {totals.itemsWanted === 1 ? "item" : "itens"} que quero
                  {totals.itemsWithoutPrice > 0 && (
                    <span className="text-[var(--warning)]"> · {totals.itemsWithoutPrice} sem preço</span>
                  )}
                </>
              }
            />
            <Numero
              valor={formatBRL(totals.boughtCents)}
              cor="var(--success)"
              nome={`${totals.itemsBought} já ${totals.itemsBought === 1 ? "comprado" : "comprados"}`}
            />
            <div className="col-span-2 sm:col-span-1">
              <Numero valor={formatBRL(totals.wantedCents + totals.boughtCents)} nome="Lista inteira" />
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm tabular-nums">
              <span className="text-[var(--foreground)]">
                {stats.total === 0 ? "Nenhuma tarefa ainda" : `${stats.done} de ${stats.total} feitas`}
              </span>
              <span className="flex flex-wrap gap-x-3 text-[var(--muted)]">
                <span>{stats.todo} a fazer</span>
                <span>{stats.doing} fazendo</span>
                {stats.overdue > 0 && (
                  <span className="text-[var(--danger)]">
                    {stats.overdue} {stats.overdue === 1 ? "atrasada" : "atrasadas"}
                  </span>
                )}
                {stats.estimatedMinutesPending > 0 && <span>{formatMinutes(stats.estimatedMinutesPending)} estimados</span>}
              </span>
            </div>
            {stats.total > 0 && (
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface3)]"
                role="progressbar"
                aria-valuenow={stats.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Progresso de ${topic.name}`}
              >
                <div className="h-full rounded-full bg-[var(--success)]" style={{ width: `${stats.percent}%` }} />
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={() => {
              setModalTask(null);
              setModalOpen(true);
            }}
            className="botao botao-primario"
          >
            <Icone nome="adicionar" tamanho={18} />
            {wishlist ? "Novo item" : "Nova tarefa"}
          </button>
          {!wishlist && topic.autoCompleteMinutes && (
            <span className="inline-flex items-center gap-2 text-sm text-[var(--muted)]">
              <Icone nome="cronograma" tamanho={16} />
              Conclui sozinho após {topic.autoCompleteMinutes} min
            </span>
          )}
          {!wishlist && ehDono(user) && (
            <EspelhoNoMarket
              projeto={topic.name}
              ligado={!!topic.market}
              ponte={ponteMarket}
              onMudar={(ligado) => {
                espelharNoMarket(topicId, ligado);
                showToast(ligado ? "Projeto unido ao ZXP Market." : "União desligada. As tarefas ficaram nos dois.");
              }}
            />
          )}
        </div>
      </header>

      {nextAction && (
        <Secao titulo={wishlist ? "Próximo a comprar" : "Próxima ação"}>
          <ul>{linha(nextAction)}</ul>
        </Secao>
      )}

      <section aria-label="Visualização" className="painel p-3">
        <div role="group" aria-label="Como ver" className="mb-3 flex flex-wrap gap-1.5">
          {(
            [
              ["kanban", wishlist ? "Quadro" : "Kanban"],
              ["mapa", "Mapa mental"],
              ["nenhum", "Ocultar"],
            ] as const
          ).map(([chave, rotulo]) => (
            <button key={chave} type="button" onClick={() => setVisual(chave)} aria-pressed={visual === chave} className="botao">
              {rotulo}
            </button>
          ))}
        </div>
        {visual === "kanban" && (
          <KanbanBoard topicId={topicId} filters={SEM_FILTRO} sortKey="priority" mostrarTarefa={mostrarTarefa} />
        )}
        {visual === "mapa" && (
          <div className="h-[min(560px,70dvh)] overflow-hidden rounded-2xl">
            <MindMap topicId={topicId} filters={SEM_FILTRO} />
          </div>
        )}
        {visual === "nenhum" && <Vazio>Visualização oculta. As listas continuam abaixo.</Vazio>}
      </section>

      {(doing.length > 0 || overdue.length > 0) && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[repeat(auto-fit,minmax(380px,1fr))]">
          {doing.length > 0 && (
            <Secao titulo={wishlist ? "Pesquisando" : "Em andamento"} quantidade={doing.length}>
              <ul className="space-y-2">{doing.map(linha)}</ul>
            </Secao>
          )}
          {overdue.length > 0 && (
            <Secao titulo="Atrasadas" quantidade={overdue.length}>
              <ul className="space-y-2">{overdue.map(linha)}</ul>
            </Secao>
          )}
        </div>
      )}

      <Concluidas
        tarefas={concluidas}
        topic={topic}
        mostrarTarefa={mostrarTarefa}
        onAbrir={open}
        onIniciar={(task) => iniciar({ taskId: task.id })}
        onVoltar={(task) => {
          mudarColuna(task.id, "todo");
          showToast(`“${task.title}” voltou para ${statusLabel("todo", topicKind(topic))}.`);
        }}
      />

      <Secao titulo="Estatísticas" recolhivel>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Numero valor={String(insights.completedLast7)} nome={wishlist ? "Comprados em 7 dias" : "Concluídas em 7 dias"} cor="var(--success)" />
          <Numero valor={String(insights.completedLast30)} nome={wishlist ? "Comprados em 30 dias" : "Concluídas em 30 dias"} />
          <Numero
            valor={insights.medianDaysToComplete === null ? "Sem dado" : dias(insights.medianDaysToComplete)}
            nome={wishlist ? "Tempo típico até comprar" : "Tempo típico até concluir"}
          />
          <Numero
            valor={insights.daysSinceActivity === null ? "Sem dado" : dias(insights.daysSinceActivity)}
            nome="Desde a última mexida"
            cor={insights.daysSinceActivity !== null && insights.daysSinceActivity > 7 ? "var(--warning)" : undefined}
          />
        </div>

        {PRIORITY_ORDER.some((p) => insights.byPriority[p] > 0) && (
          <div className="mt-4">
            <p className="mb-2 text-sm text-[var(--muted)]">
              {wishlist ? "Em aberto por desejo" : "Em aberto por prioridade"}
              {insights.overdueShare > 0 && (
                <span className="text-[var(--danger)]"> · {insights.overdueShare}% já passou do prazo</span>
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PRIORITY_ORDER.filter((p) => insights.byPriority[p] > 0).map((p) => (
                <span
                  key={p}
                  className="rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums"
                  style={{ color: PRIORITY_COLOR[p], backgroundColor: PRIORITY_TINT[p] }}
                >
                  {priorityLabel(p, wishlist ? "wishlist" : "project")}: {insights.byPriority[p]}
                </span>
              ))}
            </div>
          </div>
        )}

        {insights.daysSinceActivity !== null && insights.daysSinceActivity > 14 && (
          <p className="mt-4 text-sm text-[var(--warning)]">
            Este projeto está parado há {insights.daysSinceActivity} dias. Vale revisar se ainda faz sentido ou arquivar.
          </p>
        )}
      </Secao>

      {modalOpen && (
        <TaskModal
          task={modalTask}
          defaultTopicId={topicId}
          defaultStatus="todo"
          onClose={() => setModalOpen(false)}
        />
      )}

      {confirmArchive && (
        <ConfirmDialog
          title="Arquivar projeto"
          message={
            stats.todo + stats.doing > 0
              ? `“${topic.name}” ainda tem ${stats.todo + stats.doing} em aberto. Arquivar tira o projeto do menu, mas nada é apagado: dá pra restaurar depois.`
              : `“${topic.name}” sai do menu e pode ser restaurado depois. Nada é apagado.`
          }
          confirmLabel="Arquivar"
          onCancel={() => setConfirmArchive(false)}
          onConfirm={() => {
            archiveTopic(topicId);
            setConfirmArchive(false);
            showToast("Projeto arquivado.", () => restoreTopic(topicId));
          }}
        />
      )}
    </div>
  );
}
