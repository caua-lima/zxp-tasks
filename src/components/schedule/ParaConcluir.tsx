"use client";

import { useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { useExecucao } from "@/context/ExecucaoContext";
import { addDaysISO, formatDateShort } from "@/lib/date-utils";
import { paraConcluir, tarefasSemPrazo } from "@/lib/prazos";
import { execucoesPorTarefa, ResultadoDoInicio, verboDeInicio } from "@/lib/task-execution";
import { ScheduleBlock, Task } from "@/lib/types";
import { AvisosModal } from "../metas/AvisosModal";
import { useToast } from "../shared/Toast";
import { TaskModal } from "../TaskModal";
import { TaskRow } from "../today/TaskRow";
import { Icone } from "../ui/Icone";
import { ItemDeMenu } from "../ui/Menu";
import { Secao, Vazio } from "../ui/Secao";
import { SemPrazoModal } from "./SemPrazoModal";

/** Mais que isso empurraria os blocos pra fora da tela. */
const A_VISTA = 6;

/**
 * As tarefas que precisam ser concluídas no dia. Quem já tem bloco na tela não
 * aparece de novo aqui: entra na conta e é feita por lá.
 */
export function ParaConcluir({
  date,
  blocosNaTela,
  aoIniciar,
  onVerNoQuadro,
}: {
  date: string;
  blocosNaTela: ScheduleBlock[];
  aoIniciar: (r: ResultadoDoInicio) => void;
  onVerNoQuadro: (topicId: string, taskId: string) => void;
}) {
  const { tasks, topics, schedule, today, updateTask, addBlock } = useApp();
  const { iniciar, concluir } = useExecucao();
  const { showToast } = useToast();
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const [semPrazoAberto, setSemPrazoAberto] = useState(false);
  const [avisos, setAvisos] = useState(false);

  const hoje = date === today;
  const { atrasadas, doDia, feitas } = useMemo(() => paraConcluir({ tasks, topics }, date, today), [tasks, topics, date, today]);
  const semPrazo = useMemo(() => tarefasSemPrazo({ tasks, topics }).length, [tasks, topics]);
  const execucoes = useMemo(() => execucoesPorTarefa(schedule), [schedule]);
  const projetos = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const aberta = abertaId ? tasks.find((t) => t.id === abertaId) : undefined;

  // "Não fiz" encerra o bloco, não a tarefa: ela volta pra lista.
  const comBloco = new Set(blocosNaTela.filter((b) => !b.isBreak && !b.skippedAt).map((b) => b.taskId));
  const abertas = [...atrasadas, ...doDia];
  const total = abertas.length + feitas.length;
  const nosBlocos = abertas.filter((t) => comBloco.has(t.id)).length;
  const linhas = [...abertas, ...feitas].filter((t) => !comBloco.has(t.id));
  const aVista = todas ? linhas : linhas.slice(0, A_VISTA);

  // Dia que já passou sem nada vencendo nele não tem o que dizer.
  if (total === 0 && date < today) return null;

  function mudarPrazo(task: Task, dia: string, quando: string) {
    const antes = task.dueDate;
    updateTask(task.id, { dueDate: dia });
    showToast(`Prazo mudado pra ${quando}.`, () => updateTask(task.id, { dueDate: antes }));
  }

  function porNosBlocos(task: Task) {
    addBlock(date, task.title, task.estimatedMinutes ?? 30, {
      topicId: task.topicId,
      taskId: task.id,
      // Sem estimativa, tempo livre: inventar uma duração viraria atraso.
      openEnded: task.estimatedMinutes === undefined,
    });
    showToast(`“${task.title}” foi pros blocos do dia.`);
  }

  const opcoesDe = (task: Task): ItemDeMenu[] => {
    const seguinte = addDaysISO(date < today ? today : date, 1);
    return [
      ...(hoje ? [{ rotulo: "Pôr nos blocos sem começar", icone: "cronograma" as const, aoEscolher: () => porNosBlocos(task) }] : []),
      ...(task.dueDate! < today
        ? [{ rotulo: "Mudar o prazo pra hoje", icone: "agenda" as const, aoEscolher: () => mudarPrazo(task, today, "hoje") }]
        : []),
      {
        rotulo: `Deixar pra ${seguinte === addDaysISO(today, 1) ? "amanhã" : formatDateShort(seguinte)}`,
        icone: "proximo",
        aoEscolher: () => mudarPrazo(task, seguinte, seguinte === addDaysISO(today, 1) ? "amanhã" : formatDateShort(seguinte)),
      },
      { rotulo: "Mudar prazo ou detalhes", icone: "editar", aoEscolher: () => setAbertaId(task.id) },
      { rotulo: "Ver no projeto", icone: "projetos", aoEscolher: () => onVerNoQuadro(task.topicId, task.id) },
    ];
  };

  const acaoDe = (task: Task) => {
    if (hoje) {
      const verbo = verboDeInicio(task, execucoes.get(task.id));
      const rotulo = verbo === "Iniciar" ? "Começar" : verbo;
      return (
        <button
          type="button"
          onClick={() => iniciar({ taskId: task.id }, aoIniciar)}
          aria-label={`${rotulo}: ${task.title}`}
          className="botao botao-menor bg-[var(--surface3)]"
        >
          <Icone nome="iniciar" tamanho={16} />
          {rotulo}
        </button>
      );
    }
    if (date < today) return undefined;
    return (
      <button
        type="button"
        onClick={() => porNosBlocos(task)}
        aria-label={`Pôr nos blocos: ${task.title}`}
        className="botao botao-menor bg-[var(--surface3)]"
      >
        Pôr nos blocos
      </button>
    );
  };

  return (
    <>
      <Secao
        titulo={`Para concluir ${hoje ? "hoje" : `em ${formatDateShort(date)}`}`}
        acoes={
          <span className="flex items-center gap-2 text-sm tabular-nums text-[var(--muted)]">
            {total > 0 && `${feitas.length} de ${total}`}
            <button
              type="button"
              onClick={() => setAvisos(true)}
              aria-label="Avisos das tarefas do dia"
              className="botao botao-icone bg-transparent text-[var(--muted)]"
            >
              <Icone nome="aviso" tamanho={18} />
            </button>
          </span>
        }
      >
        {total === 0 && <Vazio>Nenhuma tarefa com prazo {hoje ? "pra hoje" : "neste dia"}.</Vazio>}
        {total > 0 && abertas.length === 0 && (
          <p className={`text-[15px] text-[var(--success)] ${linhas.length > 0 ? "mb-3" : ""}`}>
            {hoje ? "Tudo concluído por hoje." : "Tudo concluído."}
          </p>
        )}
        {aVista.length > 0 && (
          <ul className="space-y-2">
            {aVista.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                topic={projetos.get(task.topicId)}
                execucao={execucoes.get(task.id)}
                onOpen={() => setAbertaId(task.id)}
                onComplete={() => concluir({ taskId: task.id })}
                acoes={task.status === "done" ? undefined : acaoDe(task)}
                opcoes={task.status === "done" ? [] : opcoesDe(task)}
              />
            ))}
          </ul>
        )}
        {linhas.length > A_VISTA && (
          <button type="button" onClick={() => setTodas((v) => !v)} aria-expanded={todas} className="botao botao-menor mt-2">
            {todas ? "Ver menos" : `Ver todas as ${linhas.length}`}
          </button>
        )}
        {nosBlocos > 0 && (
          <p className={`text-sm text-[var(--muted)] ${linhas.length > 0 ? "mt-3" : ""}`}>
            {linhas.length > 0 ? "Mais " : ""}
            {nosBlocos} {nosBlocos === 1 ? "tarefa já está" : "tarefas já estão"} nos blocos do dia.
          </p>
        )}
        {hoje && semPrazo > 0 && (
          <button type="button" onClick={() => setSemPrazoAberto(true)} className="botao mt-3 w-full justify-between">
            <span className="flex items-center gap-2">
              <Icone nome="alerta" tamanho={18} className="text-[var(--warning)]" />
              {semPrazo} {semPrazo === 1 ? "tarefa sem prazo" : "tarefas sem prazo"}
            </span>
            Escolher data
          </button>
        )}
      </Secao>

      {aberta && <TaskModal task={aberta} defaultTopicId={null} defaultStatus="todo" onClose={() => setAbertaId(null)} />}
      {semPrazoAberto && <SemPrazoModal onClose={() => setSemPrazoAberto(false)} />}
      {avisos && <AvisosModal onClose={() => setAvisos(false)} />}
    </>
  );
}
