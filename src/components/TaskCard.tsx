"use client";

import { Task, Topic } from "@/lib/types";
import { PRIORITY_COLOR, PRIORITY_ICON, PRIORITY_TINT, formatEstimate } from "@/lib/priority";
import { checklistProgress, isTaskOverdue } from "@/lib/task-utils";
import { formatDateShort } from "@/lib/date-utils";
import { formatBRL } from "@/lib/money";
import { linkHost, priorityLabel, statusLabel, topicKind } from "@/lib/wishlist";
import { ExecucaoNoCartao, verboDeInicio } from "@/lib/task-execution";
import { TempoDaTarefa } from "./shared/TempoDaTarefa";
import { Icone } from "./ui/Icone";

interface TaskCardProps {
  task: Task;
  topic?: Topic;
  showTopic: boolean;
  onClick: () => void;
  onDragStart: (e: React.DragEvent) => void;
  /** Leva pra outra coluna: A fazer e Fazendo são as duas que existem. */
  onMove: () => void;
  /** Estado do cronômetro desta tarefa. Ausente = nunca foi cronometrada. */
  execucao?: ExecucaoNoCartao;
  onStart: () => void;
  onPause: (blocoId: string) => void;
  onFinish: () => void;
}

const botao = "botao botao-menor bg-[var(--surface3)] hover:bg-[var(--borda-forte)]/40";
const seta = "botao botao-menor ml-auto w-9 bg-transparent px-0 text-[var(--muted)] pointer-coarse:w-11";
const ficha = "inline-flex items-center gap-1 rounded-lg bg-[var(--surface3)] px-2 py-0.5 text-[var(--foreground)]";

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
}: TaskCardProps) {
  const overdue = isTaskOverdue(task);
  const { done, total } = checklistProgress(task);
  const kind = topicKind(topic);
  // Compra não é sessão de trabalho: nada de cronômetro nela.
  const cronometravel = kind !== "wishlist";
  const correndo = execucao?.estado === "correndo";
  const fazendo = task.status === "doing";
  const mover = `Mover para ${statusLabel(fazendo ? "todo" : "doing", kind)}`;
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
        // Sem este check, Enter/Espaço num botão filho (Iniciar, Concluir, a seta)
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
      className={`cursor-pointer rounded-2xl border p-3 transition-colors duration-150 active:cursor-grabbing ${
        correndo
          ? "border-[var(--borda-forte)] bg-[var(--surface3)]"
          : "border-transparent bg-[var(--surface2)] hover:border-[var(--borda-forte)]"
      }`}
    >
      {showTopic && topic && (
        <p className="mb-1 flex items-center gap-1.5 text-xs text-[var(--muted)]">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: topic.color }} aria-hidden="true" />
          {topic.name}
        </p>
      )}

      <p className="break-words text-[15px] font-medium leading-snug text-[var(--foreground)]">{task.title}</p>

      {task.description && <p className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{task.description}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
        <span
          className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5"
          style={{ color: PRIORITY_COLOR[task.priority], backgroundColor: PRIORITY_TINT[task.priority] }}
        >
          <span aria-hidden="true">{PRIORITY_ICON[task.priority]}</span>
          {priorityLabel(task.priority, kind)}
        </span>

        {task.priceCents !== undefined && <span className={ficha}>{formatBRL(task.priceCents)}</span>}

        {task.dueDate && (
          <span
            className={overdue ? "inline-flex items-center gap-1 rounded-lg bg-[var(--danger-bg)] px-2 py-0.5 text-[var(--danger)]" : ficha}
          >
            <Icone nome={overdue ? "alerta" : "agenda"} tamanho={14} />
            {overdue && <span className="sr-only">Atrasada, </span>}
            {formatDateShort(task.dueDate)}
          </span>
        )}

        {total > 0 && (
          <span className={ficha}>
            <Icone nome="concluir" tamanho={14} />
            <span className="sr-only">Passos: </span>
            {done}/{total}
          </span>
        )}

        {task.estimatedMinutes !== undefined && (
          <span className={ficha}>
            <Icone nome="cronograma" tamanho={14} />
            {formatEstimate(task.estimatedMinutes)}
          </span>
        )}

        {task.recurrence && <span className={ficha}>Repete</span>}
        {task.store && <span className={ficha}>{task.store}</span>}

        {task.url && (
          // stopPropagation: o cartão inteiro abre a edição no clique. Sem isto,
          // tocar no link abriria a loja E a edição por cima.
          <a
            href={task.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`${ficha} min-h-8 text-[var(--accent)] pointer-coarse:min-h-11 underline-offset-2 hover:underline`}
          >
            <Icone nome="link" tamanho={14} />
            {linkHost(task.url)}
          </a>
        )}
      </div>

      {cronometravel && execucao && (
        <TempoDaTarefa execucao={execucao} feita={false} className="mt-2" />
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {cronometravel && (
          <button
            type="button"
            onClick={acao(correndo ? () => onPause(execucao!.bloco!.id) : onStart)}
            className={botao}
          >
            <Icone nome={correndo ? "pausar" : "iniciar"} tamanho={16} />
            {correndo ? "Pausar" : verboDeInicio(task, execucao)}
          </button>
        )}
        <button type="button" onClick={acao(onFinish)} className={botao}>
          <Icone nome="concluir" tamanho={16} />
          {cronometravel ? "Concluir" : "Marcar como comprado"}
        </button>
        <button type="button" onClick={acao(onMove)} aria-label={mover} title={mover} className={seta}>
          <Icone nome={fazendo ? "anterior" : "proximo"} tamanho={18} />
        </button>
      </div>
    </div>
  );
}
