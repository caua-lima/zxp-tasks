"use client";

import { useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { calculateWeeklyMetrics } from "@/lib/weekly-review";
import { addDaysISO, startOfWeekISO, formatDateShort } from "@/lib/date-utils";
import { WeeklyReviewNote } from "@/lib/types";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";
import { Secao, Vazio } from "../ui/Secao";
import { CartaoDaSemana } from "./CartaoDaSemana";

function Stat({ label, value, tone, title }: { label: string; value: string; tone?: string; title?: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface2)] p-3" title={title}>
      <p className="font-[family-name:var(--font-display)] text-xl font-semibold tabular-nums" style={{ color: tone ?? "var(--foreground)" }}>
        {value}
      </p>
      <p className="mt-0.5 text-sm text-[var(--muted)]">{label}</p>
    </div>
  );
}

type Respostas = Pick<WeeklyReviewNote, "stuck" | "toArchive" | "nextPriority" | "wastingTime">;
const VAZIAS: Respostas = { stuck: "", toArchive: "", nextPriority: "", wastingTime: "" };
const PERGUNTAS: { campo: keyof Respostas; pergunta: string; resumo: string }[] = [
  { campo: "stuck", pergunta: "O que ficou travado?", resumo: "O que ficou travado" },
  { campo: "toArchive", pergunta: "O que deve ser arquivado?", resumo: "O que arquivar" },
  { campo: "nextPriority", pergunta: "Qual é a prioridade da próxima semana?", resumo: "Prioridade da semana seguinte" },
  { campo: "wastingTime", pergunta: "Que tarefa ocupa espaço sem gerar resultado?", resumo: "Ocupando espaço sem resultado" },
];

export function WeeklyReview() {
  const { tasks, topics, board, today, saveWeeklyReview } = useApp();
  const { showToast } = useToast();
  const semanaAtual = startOfWeekISO(today);
  // Dá pra voltar semanas: a foto que a pessoa quer postar costuma ser a da
  // semana que acabou, não a que mal começou.
  const [weekStart, setWeekStart] = useState(semanaAtual);
  const ehSemanaAtual = weekStart === semanaAtual;
  // Modo foto: esconde tudo menos o cartão, pra o print sair limpo.
  const [modoFoto, setModoFoto] = useState(false);
  // Filtro de período do cartão. 7 dias segue a semana do calendário
  // (segunda a domingo); os maiores são janelas corridas terminando hoje.
  const [dias, setDias] = useState(7);
  const inicioDoCartao = dias === 7 ? weekStart : addDaysISO(today, -(dias - 1));

  const metrics = useMemo(
    // A revisão de uma semana passada usa o último dia daquela semana como
    // "hoje": calcular com a data de agora contaria atrasos que ainda nem
    // existiam quando a semana fechou.
    () => calculateWeeklyMetrics(tasks, topics, ehSemanaAtual ? today : addDaysISO(weekStart, 6)),
    [tasks, topics, today, weekStart, ehSemanaAtual]
  );

  const existing = board.weeklyReviews.find((w) => w.weekStart === weekStart);
  /**
   * O que foi digitado e ainda não foi salvo, por semana. Ir olhar outra semana
   * e voltar não perde o texto, e uma atualização vinda de outro aparelho não
   * apaga o que está sendo escrito aqui.
   */
  const [rascunhos, setRascunhos] = useState<Record<string, Respostas>>({});
  const rascunho = rascunhos[weekStart];
  const respostas: Respostas = rascunho ?? { ...VAZIAS, ...existing };

  function escrever(campo: keyof Respostas, texto: string) {
    setRascunhos((r) => ({ ...r, [weekStart]: { ...respostas, [campo]: texto } }));
  }

  function salvar() {
    const { stuck, toArchive, nextPriority, wastingTime } = respostas;
    saveWeeklyReview({ weekStart, stuck, toArchive, nextPriority, wastingTime });
    setRascunhos((r) => Object.fromEntries(Object.entries(r).filter(([semana]) => semana !== weekStart)));
    showToast("Revisão da semana salva.");
  }

  // A revisão anterior fecha o ciclo: o que você definiu como prioridade da
  // semana que vem é justamente o que precisa ser cobrado agora.
  const previous = useMemo(
    () =>
      board.weeklyReviews
        .filter((w) => w.weekStart < weekStart)
        .sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
    [board.weeklyReviews, weekStart]
  );
  const lastReview = previous[0];

  return (
    <div className={modoFoto ? "mx-auto max-w-lg p-4" : "mx-auto max-w-[1200px] space-y-4 p-4"}>
      {!modoFoto && <h1 className="titulo-tela px-1 pt-1 text-[var(--foreground)]">Revisão da semana</h1>}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Semana" className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDaysISO(w, -7))}
            disabled={dias !== 7}
            aria-label="Semana anterior"
            title="Semana anterior"
            className="botao botao-icone"
          >
            <Icone nome="anterior" />
          </button>
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDaysISO(w, 7))}
            disabled={ehSemanaAtual || dias !== 7}
            aria-label="Próxima semana"
            title="Próxima semana"
            className="botao botao-icone"
          >
            <Icone nome="proximo" />
          </button>
          {!ehSemanaAtual && dias === 7 && (
            <button type="button" onClick={() => setWeekStart(semanaAtual)} className="botao">
              Esta semana
            </button>
          )}
        </div>
        <div role="group" aria-label="Período do cartão" className="flex gap-1.5">
          {[7, 14, 30].map((n) => (
            <button key={n} type="button" onClick={() => setDias(n)} aria-pressed={dias === n} className="botao px-3">
              {n} dias
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setModoFoto((v) => !v)} className="botao sm:ml-auto">
          <Icone nome={modoFoto ? "fechar" : "camera"} tamanho={18} />
          {modoFoto ? "Sair do modo foto" : "Modo foto"}
        </button>
      </div>

      {modoFoto ? (
        <>
          <div className="mt-4">
            <CartaoDaSemana weekStart={inicioDoCartao} dias={dias} />
          </div>
          <p className="mt-3 text-center text-sm text-[var(--muted)]">Tire o print e recorte no cartão.</p>
        </>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <CartaoDaSemana weekStart={inicioDoCartao} dias={dias} />

          <div className="space-y-4">
            {lastReview?.nextPriority && (
              <section className="painel border-[var(--planning)] p-4">
                <h2 className="text-sm font-medium text-[var(--planning)]">Você definiu como prioridade desta semana</h2>
                <p className="mt-1 whitespace-pre-line break-words text-[17px] text-[var(--foreground)]">{lastReview.nextPriority}</p>
                <p className="mt-1.5 text-sm text-[var(--muted)]">Anotado na revisão de {formatDateShort(lastReview.weekStart)}.</p>
              </section>
            )}

            <Secao titulo="Perguntas da semana">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  salvar();
                }}
                className="space-y-4"
              >
                {PERGUNTAS.map(({ campo, pergunta }) => (
                  <div key={campo}>
                    <label htmlFor={`revisao-${campo}`} className="rotulo">
                      {pergunta}
                    </label>
                    <textarea
                      id={`revisao-${campo}`}
                      rows={2}
                      value={respostas[campo]}
                      onChange={(e) => escrever(campo, e.target.value)}
                      className="campo resize-y"
                    />
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-3">
                  <button type="submit" className="botao botao-primario">
                    Salvar revisão
                  </button>
                  {rascunho && <span className="text-sm text-[var(--warning)]">Ainda não salva</span>}
                </div>
              </form>
            </Secao>
          </div>

          <Secao
            titulo="Execução"
            dica={
              ehSemanaAtual
                ? undefined
                : "Atrasadas e abertas mostram como essas tarefas estão agora, não como estavam no fim daquela semana."
            }
          >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="Concluídas" value={String(metrics.completed)} tone="var(--success)" />
              <Stat label="Criadas" value={String(metrics.created)} />
              <Stat label="Arquivadas" value={String(metrics.archived)} />
              <Stat
                label="Atrasadas agora"
                value={String(metrics.overdue)}
                tone={metrics.overdue > 0 ? "var(--danger)" : undefined}
              />
              <Stat
                label="Concluídas por criadas"
                value={`${metrics.completionRate}%`}
                title="Passa de 100% quando você conclui tarefas antigas numa semana em que criou poucas."
              />
            </div>
          </Secao>

          <Secao titulo="Prioridades e projetos">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="Críticas concluídas" value={String(metrics.criticalCompleted)} tone="var(--success)" />
              <Stat
                label="Críticas abertas"
                value={String(metrics.criticalOpen)}
                tone={metrics.criticalOpen > 0 ? "var(--danger)" : undefined}
              />
              <Stat
                label="Altas e críticas atrasadas"
                value={String(metrics.highOverdue)}
                tone={metrics.highOverdue > 0 ? "var(--warning)" : undefined}
              />
            </div>
            <dl className="mt-4 space-y-1.5 text-[15px]">
              {[
                ["Maior avanço", metrics.topTopic?.name],
                ["Mais parado", metrics.stuckTopic?.name],
              ].map(([nome, projeto]) => (
                <div key={nome} className="flex flex-wrap gap-x-2">
                  <dt className="text-[var(--muted)]">{nome}:</dt>
                  <dd className="min-w-0 break-words text-[var(--foreground)]">{projeto ?? "nenhum por enquanto"}</dd>
                </div>
              ))}
            </dl>
          </Secao>

          {previous.length > 0 && (
            <div className="lg:col-span-2">
              <Secao titulo="Revisões anteriores" quantidade={previous.length} recolhivel>
                <div className="space-y-2">
                  {previous.map((review) => {
                    const escritas = PERGUNTAS.filter(({ campo }) => review[campo]);
                    return (
                      <details key={review.id} className="rounded-2xl bg-[var(--surface2)]">
                        <summary className="min-h-11 cursor-pointer px-4 py-3 text-[15px] text-[var(--foreground)]">
                          Semana de {formatDateShort(review.weekStart)}
                        </summary>
                        <dl className="space-y-3 px-4 pb-4 text-sm">
                          {escritas.map(({ campo, resumo }) => (
                            <div key={campo}>
                              <dt className="text-[var(--muted)]">{resumo}</dt>
                              <dd className="whitespace-pre-line break-words text-[15px] text-[var(--foreground)]">{review[campo]}</dd>
                            </div>
                          ))}
                          {escritas.length === 0 && <Vazio>Revisão sem anotações.</Vazio>}
                        </dl>
                      </details>
                    );
                  })}
                </div>
              </Secao>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
