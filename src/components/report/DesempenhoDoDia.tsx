"use client";

import { useMemo } from "react";
import { duracaoPorExtenso } from "@/lib/cronograma";
import { addDaysISO } from "@/lib/date-utils";
import { desempenhoDoDia, horasTrabalhadas, linhaDoDia, nomeDaNota, notaAnterior, ParteDaNota } from "@/lib/desempenho";
import { comUnidade, diaDentroDaMeta } from "@/lib/metas";
import { paraConcluir } from "@/lib/prazos";
import { montarRelatorio, tarefasConcluidasNoPeriodo } from "@/lib/report";
import { elapsedMs, isRunning, plannedMs } from "@/lib/schedule";
import { Board, ScheduleBlock } from "@/lib/types";
import { Secao, Vazio } from "../ui/Secao";
import { Barra } from "./Barra";
import { GraficoDeHoras } from "./GraficoDeHoras";

const HORA_MS = 3_600_000;

const emTexto = (p: ParteDaNota) =>
  p.id === "plano" ? `${duracaoPorExtenso(p.feito)} de ${duracaoPorExtenso(p.total)}` : `${p.feito} de ${p.total}`;

const nomeDoDia = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });

function comparar(nota: number, anterior: { dia: string; nota: number }, dia: string, emCurso: boolean): string {
  const vespera = anterior.dia === addDaysISO(dia, -1);
  const quando = vespera ? (emCurso ? "ontem" : "o dia anterior") : nomeDoDia(anterior.dia);
  const aQuando = vespera && !emCurso ? "ao dia anterior" : `a ${quando}`;
  // O dia ainda corre: dizer "-60" às dez da manhã cobraria o que nem era hora de ter.
  if (emCurso && nota < anterior.nota) return `${quando[0].toUpperCase()}${quando.slice(1)} fechou em ${anterior.nota}.`;
  const d = nota - anterior.nota;
  if (d === 0) return `Igual ${aQuando}.`;
  return `${d > 0 ? "+" : "−"}${Math.abs(d)} em relação ${aQuando}.`;
}

function situacao(b: ScheduleBlock, emCurso: boolean): string {
  if (isRunning(b)) return "Em andamento";
  if (b.skippedAt) return "Não fiz";
  if (b.resumedAt) return "Continuou em outro dia";
  if (b.parkedAt) return "Ficou para depois";
  return emCurso ? "Ainda falta" : "Não foi concluído";
}

/** Um dia inteiro: a nota e a conta dela, as horas, o que foi feito e o que ficou. */
export function DesempenhoDoDia({
  board,
  dia,
  hoje,
  agora,
  comMetas,
  nomeDoProjeto,
}: {
  /** Já filtrado pelo projeto, se houver um. */
  board: Board;
  dia: string;
  hoje: string;
  agora: number;
  /** Meta não é de projeto nenhum: com filtro, fica de fora. */
  comMetas: boolean;
  nomeDoProjeto: (id: string | undefined) => string | undefined;
}) {
  const emCurso = dia === hoje;
  const { nota, partes } = useMemo(() => desempenhoDoDia(board, dia, agora, comMetas), [board, dia, agora, comMetas]);
  const anterior = useMemo(() => notaAnterior(board, dia, agora, comMetas), [board, dia, agora, comMetas]);
  const horas = useMemo(() => linhaDoDia(horasTrabalhadas(board.schedule, dia, dia, agora)), [board.schedule, dia, agora]);
  const r = useMemo(() => montarRelatorio(board, dia, dia, agora), [board, dia, agora]);

  const blocos = board.schedule.filter((b) => b.date === dia && !b.isBreak).sort((a, b) => a.order - b.order);
  const feitos = blocos.filter((b) => b.completedAt);
  const ficaram = blocos.filter((b) => !b.completedAt);
  // A tarefa que veio junto do bloco já está na lista por ele.
  const doBloco = new Set(feitos.map((b) => b.taskId));
  const tarefas = tarefasConcluidasNoPeriodo(board, dia, dia).filter(({ task }) => !doBloco.has(task.id));
  // Venciam no dia e ficaram; a que tem bloco já está na lista por ele.
  const doQueFicou = new Set(ficaram.map((b) => b.taskId));
  const venceram = paraConcluir(board, dia, hoje).doDia.filter((t) => !doQueFicou.has(t.id));
  const metas = comMetas ? (board.metas ?? []).filter((m) => !m.archivedAt && diaDentroDaMeta(m, dia)) : [];

  const resumo = [
    r.totalRelogioMs > 0 && `${duracaoPorExtenso(r.totalRelogioMs)} de trabalho`,
    r.totalSemHorarioMs > 0 && `${duracaoPorExtenso(r.totalSemHorarioMs)} em “Já fiz”`,
    r.totalIntervaloMs > 0 && `${duracaoPorExtenso(r.totalIntervaloMs)} de intervalo`,
    r.tarefasConcluidas > 0 && `${r.tarefasConcluidas} ${r.tarefasConcluidas === 1 ? "tarefa feita" : "tarefas feitas"}`,
  ].filter(Boolean);

  if (nota === null && resumo.length === 0) {
    return (
      <section className="painel p-4">
        <Vazio>{comMetas ? "Nada planejado nem feito neste dia." : "Nada deste projeto neste dia."}</Vazio>
      </section>
    );
  }

  return (
    <>
      <section aria-label="Nota do dia" className="painel grid gap-5 p-4 sm:p-5 lg:grid-cols-[auto_1fr] lg:gap-10">
        <div className="lg:min-w-56">
          {nota === null ? (
            <p className="text-[15px] text-[var(--foreground)]">Sem nota: nada foi planejado neste dia.</p>
          ) : (
            <>
              <p className="flex items-baseline gap-2">
                <span className="font-[family-name:var(--font-display)] text-[52px] leading-none font-semibold tracking-tight tabular-nums text-[var(--foreground)]">
                  {nota}
                </span>
                <span className="text-[15px] text-[var(--muted)]">de 100</span>
              </p>
              {/* De manhã todo dia é "difícil": o nome só sai antes da hora se for bom.
                  Com filtro ele também não cabe: a nota é do projeto, não do dia. */}
              <p className="mt-2 text-lg font-semibold text-[var(--foreground)]">
                {!comMetas ? "Só neste projeto" : emCurso && nota < 80 ? "Até agora" : nomeDaNota(nota)}
              </p>
              {anterior && <p className="mt-0.5 text-sm tabular-nums text-[var(--muted)]">{comparar(nota, anterior, dia, emCurso)}</p>}
            </>
          )}
          {resumo.length > 0 && <p className="mt-3 text-sm tabular-nums text-[var(--muted)]">{resumo.join(" · ")}</p>}
        </div>
        {partes.length > 0 && (
          <div>
            <ul className="space-y-3">
              {partes.map((p) => (
                <li key={p.id}>
                  <p className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-[var(--foreground)]">{p.rotulo}</span>
                    <span className="tabular-nums text-[var(--muted)]">
                      {emTexto(p)}
                      <span className="ml-3 inline-block min-w-10 text-right font-medium text-[var(--foreground)]">{Math.round(p.fracao * 100)}%</span>
                    </span>
                  </p>
                  <Barra fracao={p.fracao} />
                </li>
              ))}
            </ul>
            <details className="mt-3 text-sm text-[var(--muted)]">
              <summary className="cursor-pointer py-2 marker:text-[var(--muted)] hover:text-[var(--foreground)]">Como a nota é feita</summary>
              <p>
                O tempo planejado e as tarefas que venciam no dia pesam o dobro dos blocos e das metas. Se o dia não teve uma dessas partes, as
                outras dividem o peso dela. Terminar um bloco antes do previsto conta como cumprido inteiro, e bloco sem tempo definido fica
                fora do planejado. Tarefa atrasada conta no dia em que vencia: concluída depois,
                não muda a nota, a não ser na madrugada seguinte, até as 5h.
              </p>
            </details>
          </div>
        )}
      </section>

      {horas.length > 0 && (
        <Secao titulo="Hora a hora">
          <GraficoDeHoras
            key={dia}
            comTrilho
            tetoMs={HORA_MS}
            descricao="Quanto de cada hora foi de trabalho."
            colunas={horas.map((h) => {
              const de = new Date(h.inicio).getHours();
              return { chave: h.inicio, rotulo: `${de}h`, nome: `${de}h às ${(de + 1) % 24}h`, ms: h.ms };
            })}
          />
        </Secao>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Secao titulo="O que você fez" quantidade={feitos.length + tarefas.length}>
          {feitos.length + tarefas.length === 0 ? (
            <Vazio>Nada concluído {emCurso ? "ainda" : "neste dia"}.</Vazio>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {feitos.map((b) => (
                <Linha key={b.id} titulo={b.title} detalhes={[nomeDoProjeto(b.topicId), tempoDoBlocoEmTexto(b, agora)]} />
              ))}
              {tarefas.map(({ task }) => (
                <Linha key={task.id} titulo={task.title} detalhes={[nomeDoProjeto(task.topicId), "Tarefa concluída"]} />
              ))}
            </ul>
          )}
        </Secao>

        <div className="space-y-4">
          <Secao titulo={emCurso ? "O que falta" : "O que ficou"} quantidade={ficaram.length + venceram.length}>
            {ficaram.length + venceram.length === 0 ? (
              <Vazio>{blocos.length + tarefas.length > 0 ? "Nada: tudo o que era do dia foi concluído." : "Nenhum bloco nem tarefa com prazo neste dia."}</Vazio>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {ficaram.map((b) => (
                  <Linha key={b.id} titulo={b.title} detalhes={[situacao(b, emCurso), nomeDoProjeto(b.topicId), tempoDoBlocoEmTexto(b, agora)]} />
                ))}
                {venceram.map((t) => (
                  <Linha key={t.id} titulo={t.title} detalhes={[emCurso ? "Vence hoje" : "Vencia neste dia", nomeDoProjeto(t.topicId)]} />
                ))}
              </ul>
            )}
          </Secao>
          {metas.length > 0 && (
            <Secao titulo="Metas do dia">
              <ul className="divide-y divide-[var(--border)]">
                {metas.map((m) => {
                  const feito = m.registros[dia] ?? 0;
                  return (
                    <Linha
                      key={m.id}
                      titulo={m.title}
                      detalhes={[feito >= m.dailyTarget ? "Batida" : "Não batida", `${feito.toLocaleString("pt-BR")} de ${comUnidade(m.dailyTarget, m.unit)}`]}
                    />
                  );
                })}
              </ul>
            </Secao>
          )}
        </div>
      </div>
    </>
  );
}

function tempoDoBlocoEmTexto(b: ScheduleBlock, agora: number): string {
  const [feito, planejado] = [elapsedMs(b, agora), plannedMs(b)];
  if (planejado === 0) return duracaoPorExtenso(feito);
  return feito === 0 ? `${duracaoPorExtenso(planejado)} planejados` : `${duracaoPorExtenso(feito)} de ${duracaoPorExtenso(planejado)}`;
}

function Linha({ titulo, detalhes }: { titulo: string; detalhes: (string | undefined)[] }) {
  return (
    <li className="py-2.5 text-sm first:pt-0 last:pb-0">
      <span className="block break-words text-[15px] text-[var(--foreground)]">{titulo}</span>
      <span className="mt-0.5 block tabular-nums text-[var(--muted)]">{detalhes.filter(Boolean).join(" · ")}</span>
    </li>
  );
}
