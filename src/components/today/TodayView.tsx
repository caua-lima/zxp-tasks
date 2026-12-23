"use client";

import { useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { useExecucao } from "@/context/ExecucaoContext";
import { MAXIMO_DE_FOCOS, tarefasDoDia } from "@/lib/hoje";
import { Task, TaskPriority } from "@/lib/types";
import { PRIORITY_LABEL } from "@/lib/priority";
import { addDaysISO } from "@/lib/date-utils";
import { execucoesPorTarefa } from "@/lib/task-execution";
import {
  getOverdueTasks,
  getQuickWins,
  getTasksDueToday,
  getUpcomingTasks,
  suggestFocusTasks,
  visibleTasks,
} from "@/lib/task-utils";
import { isWishlist } from "@/lib/wishlist";
import { TaskModal } from "../TaskModal";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";
import { ItemDeMenu } from "../ui/Menu";
import { Secao, Vazio } from "../ui/Secao";
import { CronogramaDeHoje } from "./CronogramaDeHoje";
import { TaskRow } from "./TaskRow";

/** As três vagas de foco: feita, escolhida e livre. A legenda diz o mesmo em texto. */
function VagasDeFoco({ focos }: { focos: Task[] }) {
  return (
    <span aria-hidden="true" className="flex items-center gap-1.5">
      {Array.from({ length: MAXIMO_DE_FOCOS }, (_, i) => {
        const t = focos[i];
        return (
          <span
            key={i}
            className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
              t?.status === "done"
                ? "border-[var(--success)] bg-[var(--success)] text-[var(--accent-ink)]"
                : t
                  ? "border-[var(--gelo)]"
                  : "border-dashed border-[var(--borda-forte)]"
            }`}
          >
            {t?.status === "done" && <Icone nome="concluir" tamanho={12} />}
          </span>
        );
      })}
    </span>
  );
}

export function TodayView({
  onOpenProjects,
  onAbrirCronograma,
  priorityFilter = null,
  searchTerm = "",
}: {
  onOpenProjects: () => void;
  onAbrirCronograma: () => void;
  priorityFilter?: TaskPriority | null;
  searchTerm?: string;
}) {
  const { tasks, topics, schedule, updateTask, archiveTask, restoreTask, today, focusToday, toggleFocus } = useApp();
  const { iniciar, concluir } = useExecucao();
  const { showToast } = useToast();
  const [modalTask, setModalTask] = useState<Task | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [planejando, setPlanejando] = useState(false);
  const secaoDeFoco = useRef<HTMLDivElement>(null);

  // Busca e prioridade valem pras listas. A régua do dia e as três vagas contam
  // tudo: filtrar a régua junto faria o número do alto mentir.
  const termo = searchTerm.trim().toLowerCase();
  const filtrando = !!termo || !!priorityFilter;
  const active = useMemo(
    () =>
      visibleTasks(tasks).filter(
        (t) => (!priorityFilter || t.priority === priorityFilter) && (!termo || t.title.toLowerCase().includes(termo))
      ),
    [tasks, priorityFilter, termo]
  );
  const dia = useMemo(() => tarefasDoDia(tasks, focusToday, today), [tasks, focusToday, today]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const execucoes = useMemo(() => execucoesPorTarefa(schedule), [schedule]);

  const overdue = useMemo(() => getOverdueTasks(active, today), [active, today]);
  const proximas = useMemo(
    () => [...getTasksDueToday(active, today), ...getUpcomingTasks(active, 7, today)],
    [active, today]
  );
  const quickWins = useMemo(() => getQuickWins(active, today), [active, today]);
  const noFoco = new Set(dia.focos.map((t) => t.id));
  const focosVisiveis = dia.focos.filter((t) => active.includes(t));
  const sugestoes = planejando ? suggestFocusTasks(active.filter((t) => !noFoco.has(t.id)), today) : [];
  const nadaPlanejado = dia.total === 0;

  function abrir(task: Task | null) {
    setModalTask(task);
    setModalOpen(true);
  }

  function planejar() {
    setPlanejando(true);
    // No celular o foco pode estar fora da vista quando se toca em planejar.
    requestAnimationFrame(() => secaoDeFoco.current?.scrollIntoView({ block: "nearest" }));
  }

  function reagendar(task: Task, dueDate: string, quando: string) {
    const antes = task.dueDate;
    updateTask(task.id, { dueDate });
    showToast(`Reagendada pra ${quando}.`, () => updateTask(task.id, { dueDate: antes }));
  }

  const linha = (task: Task, extra?: { acoes?: React.ReactNode; opcoes?: ItemDeMenu[] }) => (
    <TaskRow
      key={task.id}
      task={task}
      topic={topicMap.get(task.topicId)}
      execucao={execucoes.get(task.id)}
      onOpen={() => abrir(task)}
      onComplete={() => concluir({ taskId: task.id })}
      {...extra}
    />
  );
  /** Pôr ou tirar do foco vale em qualquer lista, não só nas sugestões. */
  const opcaoDeFoco = (task: Task): ItemDeMenu[] =>
    noFoco.has(task.id)
      ? [{ rotulo: "Tirar do foco", icone: "fechar", aoEscolher: () => toggleFocus(task.id) }]
      : dia.vagas > 0
        ? [{ rotulo: "Pôr no foco de hoje", icone: "foco", aoEscolher: () => toggleFocus(task.id) }]
        : [];

  const hora = new Date().getHours();
  const saudacao = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";

  return (
    <div className="@container mx-auto max-w-[1200px] space-y-4 p-4">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-1 pt-1">
        <div>
          <h1 className="titulo-tela text-[var(--foreground)]">{saudacao}</h1>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            {new Date(`${today}T00:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <p className="mt-2 text-[15px] tabular-nums text-[var(--foreground)]">
            {nadaPlanejado
              ? "Nada planejado pra hoje ainda."
              : `${dia.feitas} de ${dia.total} ${dia.total === 1 ? "tarefa concluída" : "tarefas concluídas"} hoje`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => abrir(null)} className="botao botao-primario">
            <Icone nome="adicionar" tamanho={18} />
            Nova tarefa
          </button>
          <button
            type="button"
            onClick={() => (planejando ? setPlanejando(false) : planejar())}
            aria-expanded={planejando}
            className="botao"
          >
            Planejar dia
          </button>
        </div>
      </header>

      {filtrando && (
        <p role="status" className="flex items-center gap-2 px-1 text-sm text-[var(--gelo)]">
          <Icone nome="filtro" tamanho={18} />
          As listas mostram só{" "}
          {[
            priorityFilter && `prioridade ${PRIORITY_LABEL[priorityFilter].toLowerCase()}`,
            termo && `“${searchTerm.trim()}”`,
          ]
            .filter(Boolean)
            .join(" e ")}
          .
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-4 @min-[860px]:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        <div className="space-y-4">
          <div ref={secaoDeFoco}>
            <Secao titulo="Foco de hoje" acoes={<VagasDeFoco focos={dia.focos} />}>
              <p className="-mt-2 mb-3 text-sm tabular-nums text-[var(--muted)]">
                {dia.focos.length === 0
                  ? "Escolha até três. Nada entra aqui sozinho."
                  : `${dia.focosFeitos} de ${dia.focos.length} ${dia.focos.length === 1 ? "concluído" : "concluídos"}` +
                    (dia.vagas > 0 ? ` · ${dia.vagas} ${dia.vagas === 1 ? "vaga livre" : "vagas livres"}` : "")}
              </p>
              {dia.focos.length > 0 && focosVisiveis.length === 0 && <Vazio>Nenhum foco corresponde ao filtro.</Vazio>}
              {focosVisiveis.length > 0 && (
                <ul className="space-y-2">
                  {focosVisiveis.map((task) =>
                    linha(task, {
                      opcoes: [
                        ...(task.status === "done" && !isWishlist(topicMap.get(task.topicId))
                          ? [
                              {
                                rotulo: "Reabrir e iniciar",
                                icone: "reabrir" as const,
                                aoEscolher: () => iniciar({ taskId: task.id }),
                              },
                            ]
                          : []),
                        ...opcaoDeFoco(task),
                      ],
                    })
                  )}
                </ul>
              )}
              {!planejando && dia.vagas > 0 && (
                <button type="button" onClick={planejar} className={`botao w-full ${focosVisiveis.length > 0 ? "mt-2" : ""}`}>
                  <Icone nome="foco" tamanho={18} />
                  Ver sugestões de foco
                </button>
              )}
              {planejando && (
                <div className="mt-4 border-t border-[var(--border)] pt-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--planning)]">Sugestões</h3>
                    <button type="button" onClick={() => setPlanejando(false)} className="botao botao-menor">
                      Fechar
                    </button>
                  </div>
                  {dia.vagas === 0 && (
                    <p className="mb-2 text-sm text-[var(--muted)]">As três vagas estão ocupadas. Tire uma do foco pra trocar.</p>
                  )}
                  {sugestoes.length === 0 ? (
                    <Vazio>{filtrando ? "Nenhuma sugestão corresponde ao filtro." : "Nenhuma outra tarefa em aberto."}</Vazio>
                  ) : (
                    <ul className="space-y-2">
                      {sugestoes.map((task) =>
                        linha(task, {
                          acoes: (
                            <button
                              type="button"
                              onClick={() => toggleFocus(task.id)}
                              disabled={dia.vagas === 0}
                              aria-label={`Focar: ${task.title}`}
                              className="botao botao-menor bg-[var(--surface3)]"
                            >
                              Focar
                            </button>
                          ),
                        })
                      )}
                    </ul>
                  )}
                </div>
              )}
            </Secao>
          </div>

          {(overdue.length > 0 || !filtrando) && (
            <Secao titulo="Atrasadas" quantidade={overdue.length}>
              {overdue.length === 0 ? (
                <Vazio>Nada atrasado.</Vazio>
              ) : (
                <ul className="space-y-2">
                  {overdue.map((task) =>
                    linha(task, {
                      acoes: (
                        <>
                          <button
                            type="button"
                            onClick={() => reagendar(task, today, "hoje")}
                            aria-label={`Reagendar pra hoje: ${task.title}`}
                            className="botao botao-menor bg-[var(--surface3)]"
                          >
                            Hoje
                          </button>
                          <button
                            type="button"
                            onClick={() => reagendar(task, addDaysISO(today, 1), "amanhã")}
                            aria-label={`Reagendar pra amanhã: ${task.title}`}
                            className="botao botao-menor bg-[var(--surface3)]"
                          >
                            Amanhã
                          </button>
                        </>
                      ),
                      opcoes: [
                        ...opcaoDeFoco(task),
                        {
                          rotulo: "Arquivar",
                          icone: "arquivar",
                          aoEscolher: () => {
                            archiveTask(task.id);
                            showToast("Tarefa arquivada.", () => restoreTask(task.id));
                          },
                        },
                      ],
                    })
                  )}
                </ul>
              )}
            </Secao>
          )}

          <Secao titulo="Próximas" quantidade={proximas.length}>
            {proximas.length === 0 ? (
              <Vazio>
                {filtrando ? "Nenhuma tarefa com prazo corresponde ao filtro." : "Nenhuma tarefa com prazo nos próximos 7 dias."}
              </Vazio>
            ) : (
              <ul className="space-y-2">{proximas.map((t) => linha(t, { opcoes: opcaoDeFoco(t) }))}</ul>
            )}
          </Secao>
        </div>

        <div className="space-y-4">
          <CronogramaDeHoje today={today} onAbrir={onAbrirCronograma} />
          <Secao
            titulo="Vitória rápida"
            quantidade={quickWins.length}
            dica="Tarefas curtas pra destravar quando bater a inércia."
          >
            {quickWins.length === 0 ? (
              <Vazio>
                {filtrando ? "Nenhuma corresponde ao filtro." : "Marque uma tarefa com energia rápida pra ela aparecer aqui."}
              </Vazio>
            ) : (
              <ul className="space-y-2">{quickWins.map((t) => linha(t, { opcoes: opcaoDeFoco(t) }))}</ul>
            )}
          </Secao>
          <button type="button" onClick={onOpenProjects} className="botao w-full">
            <Icone nome="projetos" tamanho={18} />
            Ver todos os projetos
          </button>
        </div>
      </div>

      {modalOpen && (
        <TaskModal task={modalTask} defaultTopicId={null} defaultStatus="todo" onClose={() => setModalOpen(false)} />
      )}
    </div>
  );
}
