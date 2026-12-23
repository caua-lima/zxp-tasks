"use client";

import { useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { feitoNoDia, montarRelatorio, tarefasConcluidasNoPeriodo } from "@/lib/report";
import { useMinuto } from "@/lib/agora";
import { duracaoPorExtenso } from "@/lib/cronograma";
import { formatDuration, isRunning } from "@/lib/schedule";
import { rotuloDeConcorrencia } from "@/lib/tempo";
import { addDaysISO } from "@/lib/date-utils";
import { Secao, Vazio } from "../ui/Secao";

/** Tarefas concluídas mostradas antes de "Ver todas". */
const A_VISTA = 12;

const PERIODOS = [
  { dias: 7, rotulo: "7 dias" },
  { dias: 30, rotulo: "30 dias" },
  { dias: 90, rotulo: "90 dias" },
];

function diaLegivel(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
}

function Cartao({ valor, rotulo, cor }: { valor: string; rotulo: string; cor?: string }) {
  return (
    <div className="painel p-4">
      <p className="font-[family-name:var(--font-display)] text-2xl font-semibold tabular-nums" style={{ color: cor ?? "var(--foreground)" }}>
        {valor}
      </p>
      <p className="mt-0.5 text-sm text-[var(--muted)]">{rotulo}</p>
    </div>
  );
}

/** O que não veio do cronômetro, dito com todas as letras. */
function NotaDoTempo({ semHorarioMs, estimadoMs }: { semHorarioMs: number; estimadoMs: number }) {
  if (semHorarioMs === 0 && estimadoMs === 0) return null;
  return (
    <p className="px-1 text-sm text-[var(--muted)]">
      {semHorarioMs > 0 &&
        `Mais ${duracaoPorExtenso(semHorarioMs)} registrados sem horário (“Já fiz”), fora do tempo de relógio e somados nas barras por dia. `}
      {estimadoMs > 0 &&
        `${duracaoPorExtenso(estimadoMs)} do relógio vêm de registros antigos, com horário aproximado.`}
    </p>
  );
}

/**
 * Relatório do que foi feito: tempo por dia, tarefas concluídas e — o caso
 * que mais confunde — os blocos que começaram num dia e terminaram no outro.
 */
export function RelatorioView() {
  const { board, topics, today: hoje } = useApp();
  const [dias, setDias] = useState(7);
  const [todas, setTodas] = useState(false);

  const agora = useMinuto(board.schedule.some(isRunning));
  const de = addDaysISO(hoje, -(dias - 1));

  const relatorio = useMemo(() => montarRelatorio(board, de, hoje, agora), [board, de, hoje, agora]);
  const concluidas = useMemo(
    () => tarefasConcluidasNoPeriodo(board, de, hoje),
    [board, de, hoje]
  );
  const nomeDoTopico = useMemo(
    () => new Map(topics.map((t) => [t.id, t.name])),
    [topics]
  );

  // Relógio, igual ao cartão do topo: a barra do dia com dois cronômetros
  // juntos ficaria o dobro do tamanho pra um dia que não foi maior.
  const maiorDoPeriodo = Math.max(1, ...relatorio.dias.map(feitoNoDia));

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 p-4">
      <header className="flex flex-wrap items-end justify-between gap-3 px-1 pt-1">
        <div>
          <h1 className="titulo-tela text-[var(--foreground)]">Relatório</h1>
          <p className="mt-1 text-[15px] tabular-nums text-[var(--muted)]">
            {diaLegivel(de)} até {diaLegivel(hoje)}
          </p>
        </div>
        <div role="group" aria-label="Período" className="flex gap-1.5">
          {PERIODOS.map((p) => (
            <button key={p.dias} type="button" onClick={() => setDias(p.dias)} aria-pressed={dias === p.dias} className="botao">
              {p.rotulo}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cartao valor={duracaoPorExtenso(relatorio.totalRelogioMs)} rotulo="Tempo de relógio" />
        <Cartao valor={`${relatorio.blocosFeitos} de ${relatorio.blocosTotal}`} rotulo="Blocos concluídos" />
        <Cartao valor={String(relatorio.tarefasConcluidas)} rotulo="Tarefas feitas" cor="var(--success)" />
        <Cartao
          valor={String(relatorio.blocosNaoFeitos)}
          rotulo="Não fiz"
          cor={relatorio.blocosNaoFeitos > 0 ? "var(--warning)" : undefined}
        />
      </div>

      <NotaDoTempo semHorarioMs={relatorio.totalSemHorarioMs} estimadoMs={relatorio.totalEstimadoMs} />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[3fr_2fr]">
        <Secao
          titulo="Por dia"
          dica={[
            relatorio.melhorDia &&
              `Melhor dia: ${diaLegivel(relatorio.melhorDia.date)}, com ${duracaoPorExtenso(feitoNoDia(relatorio.melhorDia))}.`,
            relatorio.totalIntervaloMs > 0 && `${duracaoPorExtenso(relatorio.totalIntervaloMs)} em intervalo no período.`,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <ul className="space-y-1">
            {[...relatorio.dias].reverse().map((d) => {
              const feito = feitoNoDia(d);
              return (
                <li key={d.date} className="grid min-h-9 grid-cols-[5.5rem_1fr_5.5rem] items-center gap-x-3 text-sm">
                  <span className="tabular-nums text-[var(--muted)]">{diaLegivel(d.date)}</span>
                  <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-[var(--surface3)]">
                    <span
                      className="block h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${(feito / maiorDoPeriodo) * 100}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-[var(--foreground)]">
                    {feito > 0 ? duracaoPorExtenso(feito) : "Sem tempo"}
                  </span>
                  {(d.tarefasConcluidas > 0 || d.blocosNaoFeitos > 0) && (
                    <span className="col-start-2 col-end-4 flex flex-wrap gap-x-3 pb-1.5 text-xs tabular-nums">
                      {d.tarefasConcluidas > 0 && (
                        <span className="text-[var(--success)]">
                          {d.tarefasConcluidas} {d.tarefasConcluidas === 1 ? "tarefa feita" : "tarefas feitas"}
                        </span>
                      )}
                      {d.blocosNaoFeitos > 0 && (
                        <span className="text-[var(--warning)]">
                          {d.blocosNaoFeitos} {d.blocosNaoFeitos === 1 ? "bloco não feito" : "blocos não feitos"}
                        </span>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </Secao>

        <div className="space-y-4">
          {/* Só aparece quando houve mesmo cronômetro em paralelo: pra quem nunca
              usa dois de uma vez, explicar a diferença seria ruído. */}
          {relatorio.concorrencia.some((f) => f.nivel > 1) && (
            <Secao
              titulo="Tempo dividido entre tarefas"
              dica={`Cada minuto entra uma vez só. Estas faixas somadas dão o tempo de relógio, ${formatDuration(relatorio.totalRelogioMs)}.`}
            >
              <ul className="space-y-1.5">
                {relatorio.concorrencia.map((f) => (
                  <li key={f.nivel} className="flex items-baseline justify-between gap-3 rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-sm">
                    <span className="inline-block text-[var(--muted)] first-letter:uppercase">{rotuloDeConcorrencia(f.nivel)}</span>
                    <span className="shrink-0 font-medium tabular-nums text-[var(--foreground)]">{formatDuration(f.ms)}</span>
                  </li>
                ))}
              </ul>
            </Secao>
          )}

          {relatorio.viradas.length > 0 && (
            <Secao
              titulo="Começou num dia, terminou no outro"
              dica="O tempo fica no dia em que o bloco foi planejado, porque é a mesma sessão. A tarefa conta como concluída no dia em que você a fechou."
            >
              <ul className="space-y-1.5">
                {relatorio.viradas.map((v) => (
                  <li key={v.id} className="rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-sm">
                    <span className="block break-words text-[15px] text-[var(--foreground)]">{v.title}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 tabular-nums text-[var(--muted)]">
                      <span>
                        {duracaoPorExtenso(v.elapsedMs)} em {diaLegivel(v.diaDoBloco)}
                      </span>
                      <span className="text-[var(--warning)]">Concluído em {diaLegivel(v.diaDaConclusao)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Secao>
          )}

          <Secao titulo="Tarefas concluídas" quantidade={concluidas.length}>
            {concluidas.length === 0 ? (
              <Vazio>Nada concluído neste período ainda.</Vazio>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {(todas ? concluidas : concluidas.slice(0, A_VISTA)).map(({ task, dia }) => (
                  <li key={task.id} className="py-2.5 text-sm">
                    <span className="block break-words text-[15px] text-[var(--foreground)]">{task.title}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 tabular-nums text-[var(--muted)]">
                      <span>{nomeDoTopico.get(task.topicId) ?? "Sem projeto"}</span>
                      <span>{diaLegivel(dia)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!todas && concluidas.length > A_VISTA && (
              <button type="button" onClick={() => setTodas(true)} className="botao mt-2 w-full">
                Ver todas as {concluidas.length}
              </button>
            )}
          </Secao>
        </div>
      </div>
    </div>
  );
}
