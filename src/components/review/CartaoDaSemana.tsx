"use client";

import { useMemo } from "react";
import { useApp } from "@/context/AppContext";
import { useMinuto } from "@/lib/agora";
import { feitoNoDia, montarRelatorio } from "@/lib/report";
import { isRunning } from "@/lib/schedule";
import { tempoDosProjetos } from "@/lib/tempo";
import { addDaysISO } from "@/lib/date-utils";
import { Serra } from "../altitude/Serra";
import { ZxpMark } from "../ZxpMark";

/**
 * O cartão da semana — feito pra virar foto.
 *
 * Diferente do resto do app, este bloco é desenhado pra ser recortado e
 * postado: ele se explica sozinho. Traz a marca, o intervalo de datas e o
 * número que importa em tamanho grande, porque numa imagem sem legenda
 * ninguém tem o contexto que quem está usando o app tem.
 *
 * O número grande é o tempo de relógio: cada minuto uma vez, mesmo com duas
 * tarefas juntas. O que veio sem cronômetro aparece à parte e com esse nome.
 * Uma semana postada com "12h" que na verdade era um palpite seria a pior coisa
 * que este app poderia produzir.
 */

const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

/** "12h 40" — compacto o suficiente pra caber num número gigante. */
function horas(ms: number): { valor: string; unidade: string } {
  const totalMin = Math.floor(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return { valor: String(m), unidade: "min" };
  if (m === 0) return { valor: String(h), unidade: "h" };
  return { valor: `${h}h ${String(m).padStart(2, "0")}`, unidade: "min" };
}

function curto(ms: number): string {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

function intervaloLegivel(de: string, ate: string): string {
  const a = new Date(de + "T00:00:00");
  const b = new Date(ate + "T00:00:00");
  const dia = (d: Date) => String(d.getDate()).padStart(2, "0");
  const mes = (d: Date) =>
    d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase();
  return a.getMonth() === b.getMonth()
    ? `${dia(a)}–${dia(b)} ${mes(b)}`
    : `${dia(a)} ${mes(a)} – ${dia(b)} ${mes(b)}`;
}

/** Número da semana no ano (ISO 8601) — o "SEMANA 36" do cabeçalho. */
function numeroDaSemana(iso: string): number {
  const d = new Date(iso + "T00:00:00");
  // Quinta-feira da mesma semana define o ano ISO; sem isso, a virada de
  // ano devolveria semana 1 pra dezembro e semana 53 pra janeiro.
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const primeira = new Date(d.getFullYear(), 0, 4);
  primeira.setDate(primeira.getDate() + 3 - ((primeira.getDay() + 6) % 7));
  return 1 + Math.round((d.getTime() - primeira.getTime()) / (7 * 86_400_000));
}

function Metrica({
  valor,
  rotulo,
  cor,
}: {
  valor: string;
  rotulo: string;
  cor?: string;
}) {
  return (
    <div className="min-w-0">
      <p
        className="font-[family-name:var(--font-display)] text-2xl font-semibold leading-none tabular-nums"
        style={{ color: cor ?? "var(--foreground)" }}
      >
        {valor}
      </p>
      <p className="mt-1.5 text-xs text-[var(--muted)]">{rotulo}</p>
    </div>
  );
}

export function CartaoDaSemana({
  weekStart,
  dias = 7,
}: {
  /** Primeiro dia do período. Em 7 dias é a segunda-feira da semana. */
  weekStart: string;
  dias?: number;
}) {
  const { board, topics } = useApp();
  const weekEnd = addDaysISO(weekStart, dias - 1);
  const inicioAnterior = addDaysISO(weekStart, -dias);
  // Em 7 dias o cabeçalho fala "Semana 37" e os rótulos são Seg..Dom. Em
  // períodos maiores isso deixa de fazer sentido: viram dias do mês.
  const ehSemana = dias === 7;

  const agora = useMinuto(board.schedule.some(isRunning));
  const relatorio = useMemo(
    () => montarRelatorio(board, weekStart, weekEnd, agora),
    [board, weekStart, weekEnd, agora]
  );
  const anterior = useMemo(
    () => montarRelatorio(board, inicioAnterior, addDaysISO(inicioAnterior, dias - 1), agora),
    [board, inicioAnterior, dias, agora]
  );
  const { projetos, compartilhadoMs } = useMemo(
    () => tempoDosProjetos(board.schedule, weekStart, weekEnd, agora),
    [board.schedule, weekStart, weekEnd, agora]
  );
  const nomeDoProjeto = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);

  // Relógio, não a soma por tarefa: duas tarefas ligadas juntas por 6h são 6h
  // de vida, não 12. O número grande do cartão é o que vai numa foto pra fora
  // do app — inflar ele seria mentir de forma especialmente difícil de notar.
  const foco = horas(relatorio.totalRelogioMs);
  const diasAtivos = relatorio.dias.filter((d) => feitoNoDia(d) > 0).length;
  const rotuloDoDia = (i: number, iso: string) =>
    ehSemana ? DIAS[i] : String(new Date(iso + "T00:00:00").getDate());
  const feito = relatorio.totalRelogioMs + relatorio.totalSemHorarioMs;
  const mediaPorDia = diasAtivos === 0 ? 0 : Math.round(feito / diasAtivos);

  // Só compara quando há com o que comparar: "+100%" partindo de zero não
  // diz nada sobre a semana, só que a anterior estava vazia.
  const variacao =
    anterior.totalRelogioMs > 0
      ? Math.round(
          ((relatorio.totalRelogioMs - anterior.totalRelogioMs) /
            anterior.totalRelogioMs) *
            100
        )
      : null;

  const maiorDia = Math.max(1, ...relatorio.dias.map(feitoNoDia));
  const maiorProjeto = Math.max(1, ...projetos.map(feitoNoDia));
  const vazia = feito === 0 && relatorio.tarefasConcluidas === 0;

  return (
    <article
      aria-label={`Cartão de ${intervaloLegivel(weekStart, weekEnd)}`}
      // Contorno mais claro que o do app: numa foto o recorte precisa ser óbvio.
      className="overflow-hidden rounded-3xl border border-[var(--borda-forte)] bg-[var(--surface)]"
    >
      {/* A serra tem a própria faixa: nada é escrito por cima dela. */}
      <div aria-hidden="true" className="relative h-24 border-b border-[var(--border)] sm:h-28">
        <Serra versao="compacta" />
      </div>

      <div className="p-5 sm:p-6">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <ZxpMark size={32} />
          <div>
            <p className="font-[family-name:var(--font-display)] text-[15px] font-semibold leading-tight text-[var(--foreground)]">ZXP Tasks</p>
            <p className="text-xs text-[var(--muted)]">{ehSemana ? `Semana ${numeroDaSemana(weekStart)}` : `${dias} dias`}</p>
          </div>
        </div>
        <p className="font-[family-name:var(--font-display)] text-[15px] font-semibold leading-tight tabular-nums text-[var(--gelo)]">
          {intervaloLegivel(weekStart, weekEnd)}
        </p>
      </header>

      <div className="mt-6 sm:mt-8">
        <p className="text-sm text-[var(--muted)]">Tempo em foco</p>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span
            className="font-[family-name:var(--font-display)] text-[52px] font-semibold leading-none tracking-tight tabular-nums text-[var(--foreground)] sm:text-[60px]"
          >
            {foco.valor}
          </span>
          <span className="font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--muted)]">
            {foco.unidade}
          </span>
          {variacao !== null && (
            <span
              className="ml-1 rounded-lg px-2 py-1 text-xs font-semibold tabular-nums"
              style={{
                color: variacao >= 0 ? "var(--success)" : "var(--muted)",
                backgroundColor:
                  variacao >= 0
                    ? "color-mix(in srgb, var(--success) 14%, transparent)"
                    : "var(--surface3)",
              }}
            >
              {variacao >= 0 ? "+" : "−"}
              {Math.abs(variacao)}%
            </span>
          )}
        </div>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {variacao !== null
            ? `${variacao >= 0 ? "acima" : "abaixo"} do período anterior (${curto(
                anterior.totalRelogioMs
              )})`
            : relatorio.totalEstimadoMs > 0
              ? "inclui registros antigos, com horário aproximado"
              : "tempo medido pelo cronômetro"}
        </p>
        {relatorio.totalSemHorarioMs > 0 && (
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            + {curto(relatorio.totalSemHorarioMs)} registrados sem cronômetro
          </p>
        )}
      </div>

      <div className="mt-6 grid grid-cols-4 gap-3 border-y border-[var(--border)] py-4">
        <Metrica
          valor={String(relatorio.tarefasConcluidas)}
          rotulo="Tarefas"
          cor="var(--success)"
        />
        <Metrica
          valor={`${relatorio.blocosFeitos}/${relatorio.blocosTotal}`}
          rotulo="Blocos"
        />
        <Metrica valor={`${diasAtivos}/${dias}`} rotulo="Dias" />
        <Metrica valor={curto(mediaPorDia)} rotulo="Por dia ativo" />
      </div>

      {!vazia && (
      <div className="mt-5">
        {/* A barra é filha DIRETA do contêiner de altura fixa: dentro de um
            wrapper sem altura, o `height: %` não tinha contra o que resolver
            e o gráfico inteiro saía invisível. */}
        <div className={`flex h-24 items-end sm:h-28 ${ehSemana ? "gap-1.5" : "gap-[2px]"}`}>
          {relatorio.dias.map((d) => {
            const altura = Math.max(3, Math.round((feitoNoDia(d) / maiorDia) * 100));
            const melhor = feitoNoDia(d) === maiorDia && feitoNoDia(d) > 0;
            return (
              <span
                key={d.date}
                title={`${rotuloDoDia(relatorio.dias.indexOf(d), d.date)}: ${curto(feitoNoDia(d))}`}
                className="min-w-0 flex-1 rounded-t-[4px]"
                style={{
                  height: `${altura}%`,
                  background: melhor
                    ? "var(--gelo)"
                    : feitoNoDia(d) > 0
                      ? "color-mix(in srgb, var(--accent) 62%, var(--surface))"
                      : "var(--surface3)",
                }}
              />
            );
          })}
        </div>
        <div className={`mt-2 flex ${ehSemana ? "gap-1.5" : "gap-[2px]"}`}>
          {relatorio.dias.map((d, i) => {
            // Trinta rótulos lado a lado viram borrão: em período longo só
            // um a cada cinco dias aparece.
            const mostra = ehSemana || i % 5 === 0 || i === relatorio.dias.length - 1;
            return (
              <span
                key={d.date}
                className="min-w-0 flex-1 overflow-hidden text-center text-xs tabular-nums"
                style={{
                  color:
                    feitoNoDia(d) === maiorDia && feitoNoDia(d) > 0
                      ? "var(--gelo)"
                      : "var(--muted)",
                }}
              >
                {mostra ? rotuloDoDia(i, d.date) : ""}
              </span>
            );
          })}
        </div>
        {relatorio.melhorDia && (
          <p className="mt-2.5 text-sm text-[var(--muted)]">
            Melhor dia:{" "}
            <span className="font-semibold text-[var(--foreground)]">
              {rotuloDoDia(
                relatorio.dias.findIndex((d) => d.date === relatorio.melhorDia!.date),
                relatorio.melhorDia.date
              )}
            </span>{" "}
            com{" "}
            <span className="tabular-nums text-[var(--foreground)]">
              {curto(feitoNoDia(relatorio.melhorDia))}
            </span>
          </p>
        )}
      </div>
      )}

      {projetos.length > 0 && (
        <div className="mt-6">
          <p className="text-sm text-[var(--muted)]">Onde o tempo foi</p>
          <ul className="mt-2.5 space-y-2">
            {projetos.slice(0, 4).map((p) => {
              const topico = p.topicId ? nomeDoProjeto.get(p.topicId) : undefined;
              return (
                <li key={p.topicId ?? "sem"} className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: topico?.color ?? "var(--muted)" }}
                  />
                  <span className="w-28 shrink-0 truncate text-sm text-[var(--foreground)] sm:w-40">
                    {topico?.name ?? "Sem projeto"}
                  </span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface3)]">
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${Math.max(4, (feitoNoDia(p) / maiorProjeto) * 100)}%`,
                        backgroundColor: topico?.color ?? "var(--muted)",
                      }}
                    />
                  </span>
                  <span className="w-14 shrink-0 text-right text-sm font-medium tabular-nums text-[var(--foreground)]">
                    {curto(feitoNoDia(p))}
                  </span>
                </li>
              );
            })}
          </ul>
          {compartilhadoMs > 0 && (
            <p className="mt-2 text-sm text-[var(--muted)]">
              {curto(compartilhadoMs)} com mais de um projeto ao mesmo tempo: aparecem em cada um deles e uma vez só no
              total.
            </p>
          )}
        </div>
      )}

      {vazia && (
        <p className="mt-6 text-center text-[15px] text-[var(--muted)]">
          Nenhum tempo registrado neste período. Rode um bloco no Cronograma e este cartão se preenche sozinho.
        </p>
      )}

      <p className="mt-6 text-center text-xs text-[var(--muted)]">ZXP Solutions</p>
      </div>
    </article>
  );
}
