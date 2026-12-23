"use client";

import { Task, Topic } from "@/lib/types";
import { PRIORITY_COLOR, PRIORITY_ICON, PRIORITY_TINT, formatEstimate } from "@/lib/priority";
import { checklistProgress, isTaskOverdue } from "@/lib/task-utils";
import { formatDateShort } from "@/lib/date-utils";
import { formatBRL } from "@/lib/money";
import { linkHost, priorityLabel, statusLabel, topicKind } from "@/lib/wishlist";
import { ExecucaoNoCartao, verboDeInicio } from "@/lib/task-execution";
import { TempoDaTarefa } from "./shared/TempoDaTarefa";

interface TaskCardProps {
  task: Task;
  topic?: Topic;
  showTopic: boolean;
  onClick: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onMove?: (direction: -1 | 1) => void;
  /** Estado do cronômetro desta tarefa. Ausente = nunca foi cronometrada. */
  execucao?: ExecucaoNoCartao;
  onStart: () => void;
  onPause: (blocoId: string) => void;
  onFinish: () => void;
  /** Volta pra A fazer sem ligar o relógio. */
  onRequeue: () => void;
}

const botao =
  "min-h-[36px] rounded border px-2 py-1 text-[11px] font-medium text-[var(--muted)] border-[var(--border)] hover:bg-[var(--surface3)] hover:text-[var(--foreground)]";
const botaoPrincipal =
  "min-h-[36px] rounded border border-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]";

export function TaskCard({
  task,
  topic,
  showTopic,
  onClick,
  onDragStart,
  onMove,
  execucao,
  onStart,
  onPause,
  onFinish,
  onRequeue,
}: TaskCardProps) {
  const overdue = isTaskOverdue(task);
  const { done, total } = checklistProgress(task);
  const kind = topicKind(topic);
  // Compra não é sessão de trabalho: nada de cronômetro nela.
  const cronometravel = kind !== "wishlist";
  const correndo = execucao?.estado === "correndo";
  const acao = (fazer: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fazer();
  };

  return (
    <div
      data-tarefa={task.id}
      draggable
      onDragStart={onDragStart}
      onClick={onClick}
      onKeyDown={(e) => {
        // Sem este check, Enter/Espaço num botão filho (▶ Iniciar, ←, →)
        // também abre o modal do card: `keydown` chega até aqui por
        // propagação mesmo quando o `onClick` do botão faz `stopPropagation`
        // — isso impede o CLIQUE de subir, não a TECLA.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`${task.title}. ${priorityLabel(task.priority, kind)}${
        task.priceCents !== undefined ? `. ${formatBRL(task.priceCents)}` : ""
      }${overdue ? ". Atrasada" : ""}${correndo ? ". Cronômetro ligado" : ""}`}
      className={`group relative min-h-[44px] cursor-pointer overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface2)] p-3 pl-4 shadow-sm transition hover:border-[var(--accent)] focus:outline-none focus-visible:border-[var(--focus)] active:cursor-grabbing ${
        correndo ? "border-[var(--accent)]" : ""
      }`}
    >
      <span
        aria-hidden="true"
        className="absolute left-0 top-0 h-full w-1"
        style={{ backgroundColor: PRIORITY_COLOR[task.priority] }}
      />

      {showTopic && topic && (
        <div className="mb-1.5 flex items-center gap-1.5">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: topic.color }}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium text-[var(--muted)]">{topic.name}</span>
        </div>
      )}

      <p className="text-sm font-medium leading-snug text-[var(--foreground)]">{task.title}</p>

      {task.description && (
        <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{task.description}</p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
        {task.priceCents !== undefined && (
          <span className="inline-flex items-center gap-1 rounded bg-[var(--accent)]/15 px-1.5 py-0.5 font-[family-name:var(--font-display)] tabular-nums text-[var(--accent)]">
            {formatBRL(task.priceCents)}
          </span>
        )}

        <span
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5"
          style={{
            color: PRIORITY_COLOR[task.priority],
            backgroundColor: PRIORITY_TINT[task.priority],
          }}
        >
          <span aria-hidden="true">{PRIORITY_ICON[task.priority]}</span>
          {priorityLabel(task.priority, kind)}
        </span>

        {task.dueDate && (
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 tabular-nums ${
              overdue
                ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                : "bg-[var(--surface3)] text-[var(--muted)]"
            }`}
          >
            {overdue && <span aria-hidden="true">!</span>}
            {formatDateShort(task.dueDate)}
            {overdue && <span className="sr-only">atrasada</span>}
          </span>
        )}

        {total > 0 && (
          <span className="inline-flex items-center gap-1 rounded bg-[var(--surface3)] px-1.5 py-0.5 tabular-nums text-[var(--muted)]">
            ☑ {done}/{total}
          </span>
        )}

        {task.estimatedMinutes !== undefined && (
          <span className="inline-flex items-center gap-1 rounded bg-[var(--surface3)] px-1.5 py-0.5 tabular-nums text-[var(--muted)]">
            {formatEstimate(task.estimatedMinutes)}
          </span>
        )}

        {task.recurrence && (
          <span
            className="inline-flex items-center gap-1 rounded bg-[var(--surface3)] px-1.5 py-0.5 text-[var(--muted)]"
            title="Tarefa recorrente"
          >
            ↻
          </span>
        )}

        {task.store && (
          <span className="inline-flex items-center gap-1 rounded bg-[var(--surface3)] px-1.5 py-0.5 text-[var(--muted)]">
            {task.store}
          </span>
        )}

        {task.url && (
          // stopPropagation: o card inteiro abre o modal no clique — sem isso,
          // tocar no link abriria a loja E o modal por cima.
          <a
            href={task.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded bg-[var(--surface3)] px-1.5 py-0.5 text-[var(--accent)] underline-offset-2 hover:underline"
          >
            {linkHost(task.url)} ↗
          </a>
        )}
      </div>

      {cronometravel && execucao && (
        <TempoDaTarefa execucao={execucao} feita={task.status === "done"} className="mt-2" />
      )}

      <div className="mt-2 flex flex-wrap gap-1">
        {cronometravel &&
          (correndo ? (
            <>
              <button onClick={acao(() => onPause(execucao!.bloco!.id))} className={botaoPrincipal}>
                Pausar
              </button>
              <button onClick={acao(onFinish)} className={botao}>
                Concluir
              </button>
            </>
          ) : (
            <button onClick={acao(onStart)} className={botaoPrincipal}>
              {verboDeInicio(task, execucao)}
            </button>
          ))}
        {task.status === "done" && (
          <button onClick={acao(onRequeue)} className={botao}>
            Voltar para {statusLabel("todo", kind)}
          </button>
        )}
        {onMove && (
          // Setas sempre visíveis no celular: passar o mouse não existe lá, e
          // com `opacity-0` elas eram inalcançáveis por toque.
          <span className="ml-auto flex gap-1 opacity-100 transition md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            {task.status !== "todo" && (
              <button onClick={acao(() => onMove(-1))} aria-label="Mover para a coluna anterior" className={botao}>
                ←
              </button>
            )}
            {task.status !== "done" && (
              <button onClick={acao(() => onMove(1))} aria-label="Mover para a próxima coluna" className={botao}>
                →
              </button>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
