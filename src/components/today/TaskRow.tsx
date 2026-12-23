"use client";

import { Task, Topic } from "@/lib/types";
import { PRIORITY_COLOR, PRIORITY_ICON, formatEstimate } from "@/lib/priority";
import { isTaskOverdue } from "@/lib/task-utils";
import { formatDateShort } from "@/lib/date-utils";
import { priorityLabel, topicKind } from "@/lib/wishlist";
import { formatBRL } from "@/lib/money";
import { ExecucaoNoCartao } from "@/lib/task-execution";
import { TempoDaTarefa } from "../shared/TempoDaTarefa";
import { Icone } from "../ui/Icone";
import { ItemDeMenu, Menu } from "../ui/Menu";

interface TaskRowProps {
  task: Task;
  topic?: Topic;
  onOpen: () => void;
  onComplete: () => void;
  /** Mostra o cronômetro da tarefa enquanto ela corre ou está pausada. */
  execucao?: ExecucaoNoCartao;
  /** Dentro do próprio projeto, repetir o nome dele é ruído. */
  semProjeto?: boolean;
  /** Ações de um toque. No celular vão pra linha de baixo. */
  acoes?: React.ReactNode;
  opcoes?: ItemDeMenu[];
}

/**
 * Uma tarefa em lista. O círculo conclui; depois de feita ele vira um sinal, sem
 * toque: tocar de novo anunciaria a conclusão pela segunda vez.
 */
export function TaskRow({ task, topic, onOpen, onComplete, execucao, semProjeto, acoes, opcoes = [] }: TaskRowProps) {
  const overdue = isTaskOverdue(task);
  const kind = topicKind(topic);
  const feita = task.status === "done";
  const partes = [
    !semProjeto && topic && <span key="projeto">{topic.name}</span>,
    task.dueDate && (
      <span key="prazo" className={`tabular-nums ${overdue ? "text-[var(--danger)]" : ""}`}>
        {overdue ? "Atrasada, " : ""}
        {formatDateShort(task.dueDate)}
      </span>
    ),
    task.priceCents !== undefined && (
      <span key="preco" className="tabular-nums text-[var(--foreground)]">
        {formatBRL(task.priceCents)}
      </span>
    ),
    task.estimatedMinutes !== undefined && (
      <span key="estimativa" className="tabular-nums">
        {formatEstimate(task.estimatedMinutes)}
      </span>
    ),
  ].filter(Boolean);
  return (
    <li className="flex flex-wrap items-center gap-x-1 rounded-2xl bg-[var(--surface2)] p-1 pr-1.5">
      {feita ? (
        <span className="feito flex h-11 w-11 shrink-0 items-center justify-center text-[var(--success)]">
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[var(--success)] text-[var(--accent-ink)]">
            <Icone nome="concluir" tamanho={14} />
          </span>
          <span className="sr-only">{kind === "wishlist" ? "Comprado" : "Concluída"}</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={onComplete}
          aria-label={`${kind === "wishlist" ? "Marcar como comprado" : "Concluir"}: ${task.title}`}
          className="group flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-transparent hover:text-[var(--success)]"
        >
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-[var(--borda-forte)] group-hover:border-[var(--success)]">
            <Icone nome="concluir" tamanho={14} />
          </span>
        </button>
      )}
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 cursor-pointer rounded-lg py-2 text-left">
        <span
          className={`block break-words text-[15px] font-medium leading-snug ${
            feita ? "text-[var(--muted)]" : "text-[var(--foreground)]"
          }`}
        >
          {task.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--muted)]">
          <span style={{ color: PRIORITY_COLOR[task.priority] }}>
            <span aria-hidden="true">{PRIORITY_ICON[task.priority]}</span> {priorityLabel(task.priority, kind)}
          </span>
          {execucao && kind !== "wishlist" && execucao.estado !== "parada" && (
            <TempoDaTarefa execucao={execucao} feita={feita} />
          )}
          {partes}
        </span>
      </button>
      {acoes && (
        <div className="order-last flex basis-full gap-1.5 pb-1.5 pl-12 sm:order-none sm:basis-auto sm:p-0">{acoes}</div>
      )}
      <Menu
        rotulo={`Opções de ${task.title}`}
        itens={opcoes}
        className="botao botao-icone bg-transparent text-[var(--muted)]"
      />
    </li>
  );
}
