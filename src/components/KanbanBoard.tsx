"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { useExecucao } from "@/context/ExecucaoContext";
import { execucoesPorTarefa } from "@/lib/task-execution";
import { Task, TaskStatus } from "@/lib/types";
import { filterTasks, SortKey, TaskFilters, sortTasks } from "@/lib/task-filters";
import { statusLabel, topicKind } from "@/lib/wishlist";
import { TaskCard } from "./TaskCard";
import { TaskModal } from "./TaskModal";
import { Icone } from "./ui/Icone";

const COLUMN_ORDER: TaskStatus[] = ["todo", "doing", "done"];

interface KanbanBoardProps {
  topicId: string | null;
  filters: TaskFilters;
  sortKey: SortKey;
  /** Cartão a mostrar ao abrir, vindo de "Ver no Kanban" no Cronograma. */
  mostrarTarefa?: string;
}

/** Quantas feitas aparecem antes de "Ver todas": a coluna só cresce. */
const FEITAS_A_VISTA = 12;

export function KanbanBoard({ topicId, filters, sortKey, mostrarTarefa }: KanbanBoardProps) {
  const { topics, tasks, schedule } = useApp();
  const { iniciar, pausar, concluir, mudarColuna } = useExecucao();
  const execucoes = useMemo(() => execucoesPorTarefa(schedule), [schedule]);
  const quadroRef = useRef<HTMLDivElement>(null);
  // Cartão que acabou de mudar de coluna: a tela vai até ele, em vez de deixar
  // a pessoa procurando onde foi parar.
  const [revelar, setRevelar] = useState<string | null>(mostrarTarefa ?? null);
  const [todasAsFeitas, setTodasAsFeitas] = useState(false);
  useEffect(() => {
    if (!revelar) return;
    const cartao = quadroRef.current?.querySelector<HTMLElement>(`[data-tarefa="${CSS.escape(revelar)}"]`);
    cartao?.scrollIntoView({ block: "nearest", inline: "nearest" });
    cartao?.focus({ preventScroll: true });
  }, [revelar]);
  const [modalTask, setModalTask] = useState<Task | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus>("todo");
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [mobileTab, setMobileTab] = useState<TaskStatus>(
    () => tasks.find((t) => t.id === mostrarTarefa)?.status ?? "todo"
  );

  const topicMap = useMemo(
    () => Object.fromEntries(topics.map((t) => [t.id, t])),
    [topics]
  );

  const visible = useMemo(
    () => sortTasks(filterTasks(tasks, { ...filters, topicId }), sortKey),
    [tasks, filters, topicId, sortKey]
  );

  // Com um tópico aberto, as colunas falam a língua dele ("Quero / Pesquisando
  // / Comprado" numa lista de desejos). Em "todos os tópicos" não dá pra
  // escolher um dos dois, então fica o rótulo neutro de projeto.
  const boardKind = topicKind(topicId ? topicMap[topicId] : undefined);
  const COLUMNS = COLUMN_ORDER.map((status) => ({
    status,
    label: statusLabel(status, boardKind),
  }));

  function mostrar(id: string, status: TaskStatus) {
    setMobileTab(status);
    setRevelar(null);
    requestAnimationFrame(() => setRevelar(id));
  }

  function moveTo(task: Task, status: TaskStatus) {
    mudarColuna(task.id, status, () => mostrar(task.id, status));
  }

  function handleDrop(e: React.DragEvent, status: TaskStatus) {
    e.preventDefault();
    setDragOverCol(null);
    const id = e.dataTransfer.getData("text/task-id");
    const task = tasks.find((t) => t.id === id);
    if (task) moveTo(task, status);
  }

  function moveByOffset(task: Task, direction: -1 | 1) {
    const i = COLUMN_ORDER.indexOf(task.status);
    const next = COLUMN_ORDER[i + direction];
    if (next) moveTo(task, next);
  }

  if (topics.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-[var(--muted)]">
        Crie um projeto no menu pra começar a adicionar tarefas.
      </div>
    );
  }

  return (
    <div ref={quadroRef} className="@container">
      {/* Celular: uma situação por vez, em vez de três colunas espremidas. */}
      <div role="group" aria-label="Situação" className="mb-3 grid grid-cols-3 gap-1.5 @min-[640px]:hidden">
        {COLUMNS.map((col) => (
          <button
            key={col.status}
            type="button"
            onClick={() => setMobileTab(col.status)}
            aria-pressed={mobileTab === col.status}
            className="botao flex-wrap gap-x-1.5 gap-y-0 px-1"
          >
            {col.label}
            <span className="font-normal tabular-nums text-[var(--muted)]">
              {visible.filter((t) => t.status === col.status).length}
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-3 @min-[640px]:grid-cols-3">
        {COLUMNS.map((col) => {
          const colTasks = visible.filter((t) => t.status === col.status);
          const limitar = col.status === "done" && !todasAsFeitas && colTasks.length > FEITAS_A_VISTA;
          const feitasRecentes = limitar
            ? [...colTasks].sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")).slice(0, FEITAS_A_VISTA)
            : [];
          // Quem acabou de ser movido ou foi pedido de fora aparece mesmo no recorte.
          const mostrados = limitar ? colTasks.filter((t) => feitasRecentes.includes(t) || t.id === revelar) : colTasks;
          return (
            <section
              key={col.status}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.status);
              }}
              onDragLeave={(e) => {
                // Passar por cima de um cartão também dispara "saiu": só vale sair da coluna.
                if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                setDragOverCol((c) => (c === col.status ? null : c));
              }}
              onDrop={(e) => handleDrop(e, col.status)}
              aria-label={col.label}
              className={`min-h-[160px] rounded-2xl p-2 transition-colors duration-150 ${
                dragOverCol === col.status
                  ? "bg-[var(--surface2)] outline-2 outline-dashed outline-[var(--gelo)]"
                  : "bg-[var(--background)]"
              } ${mobileTab === col.status ? "" : "hidden @min-[640px]:block"}`}
            >
              <div className="mb-1.5 flex items-center justify-between pl-2">
                <h3 className="text-sm font-semibold text-[var(--foreground)]">
                  {col.label} <span className="font-normal tabular-nums text-[var(--muted)]">{colTasks.length}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setModalTask(null);
                    setNewTaskStatus(col.status);
                    setModalOpen(true);
                  }}
                  aria-label={`Adicionar em ${col.label}`}
                  title="Adicionar"
                  className="botao botao-icone bg-transparent text-[var(--muted)]"
                >
                  <Icone nome="adicionar" />
                </button>
              </div>
              <div className="space-y-2">
                {colTasks.length === 0 && <p className="px-2 pb-3 text-sm text-[var(--muted)]">Nada aqui.</p>}
                {mostrados.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    topic={topicMap[task.topicId]}
                    showTopic={!topicId || task.topicId !== topicId}
                    onClick={() => {
                      setModalTask(task);
                      setModalOpen(true);
                    }}
                    onDragStart={(e) => e.dataTransfer.setData("text/task-id", task.id)}
                    onMove={(dir) => moveByOffset(task, dir)}
                    execucao={execucoes.get(task.id)}
                    onStart={() => iniciar({ taskId: task.id }, () => mostrar(task.id, "doing"))}
                    onPause={pausar}
                    onFinish={() => concluir({ taskId: task.id }, () => mostrar(task.id, "doing"))}
                    onRequeue={() => moveTo(task, "todo")}
                  />
                ))}
                {limitar && (
                  <button type="button" onClick={() => setTodasAsFeitas(true)} className="botao w-full">
                    Ver todas as {colTasks.length}
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {modalOpen && (
        <TaskModal
          task={modalTask}
          defaultTopicId={topicId}
          defaultStatus={newTaskStatus}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
