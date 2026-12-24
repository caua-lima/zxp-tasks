"use client";

import { ResumoDoDia } from "@/lib/tempo";
import { duracaoPorExtenso, naoConcluidos } from "@/lib/cronograma";
import { fracaoDoDia, textoDoProgresso } from "@/lib/percurso";
import { ScheduleBlock } from "@/lib/types";
import { TrilhaDoDia } from "../altitude/TrilhaDoDia";
import { Icone } from "../ui/Icone";

const emPortugues = (dia: string, opcoes: Intl.DateTimeFormatOptions) =>
  new Date(`${dia}T00:00:00`).toLocaleDateString("pt-BR", opcoes);

/** Uma por linha no celular; lado a lado, com ponto no meio, onde cabe. */
function Partes({ itens }: { itens: string[] }) {
  return itens.map((texto, i) => (
    <span key={texto} className="block @min-[620px]:inline-block">
      {texto}
      {i < itens.length - 1 && <span className="sr-only @min-[620px]:not-sr-only">&nbsp;·&nbsp;</span>}
    </span>
  ));
}

/** Máscara que apaga a serra do lado do texto. */
const MASCARA = "[mask-image:linear-gradient(to_right,transparent,black_42%)]";

/**
 * O alto do Cronograma: que dia é, quanto da trilha já foi e quanto tempo deu.
 * São medidas separadas: o relógio anda sozinho, a trilha só avança quando um
 * bloco é concluído.
 */
export function FaixaDoDia({
  date,
  today,
  blocos,
  resumo,
  abertosDeAntes,
  onMudarDia,
}: {
  date: string;
  today: string;
  blocos: ScheduleBlock[];
  resumo: ResumoDoDia;
  /** Em andamento na tela, mas de outro dia: o tempo deles conta lá. */
  abertosDeAntes: number;
  /** `null` = voltar a acompanhar o dia de hoje. */
  onMudarDia: (dia: string | null) => void;
}) {
  const hoje = date === today;
  const fracao = fracaoDoDia(resumo);
  const simultaneoMs = resumo.concorrencia.filter((f) => f.nivel > 1).reduce((s, f) => s + f.ms, 0);
  const fora = naoConcluidos(blocos);
  const tempos = [
    resumo.total > 0 && `${duracaoPorExtenso(resumo.relogioMs)} de trabalho`,
    resumo.planejadoMs > 0 && `${duracaoPorExtenso(resumo.planejadoMs)} planejadas`,
  ].filter((x): x is string => !!x);
  const extras = [
    resumo.total > 0 && abertosDeAntes > 0 && `+${abertosDeAntes} de antes em aberto (o tempo conta lá)`,
    resumo.semHorarioMs >= 60_000 && `+${duracaoPorExtenso(resumo.semHorarioMs)} sem horário`,
    simultaneoMs >= 60_000 && `${duracaoPorExtenso(simultaneoMs)} simultâneos, já no total`,
    resumo.intervaloMs >= 60_000 && `${duracaoPorExtenso(resumo.intervaloMs)} de intervalo`,
  ].filter((x): x is string => !!x);

  return (
    <header className="relative isolate overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--surface)]">
      <TrilhaDoDia
        formato="compacta"
        fracao={fracao}
        etapas={resumo.total}
        className={`absolute inset-y-0 right-0 -z-10 w-[57%] @min-[620px]:hidden ${MASCARA}`}
      />
      <TrilhaDoDia
        formato="ampla"
        fracao={fracao}
        etapas={resumo.total}
        className={`absolute inset-y-0 right-0 -z-10 hidden w-[78%] @min-[620px]:block ${MASCARA}`}
      />
      <div className="flex min-h-[132px] flex-col justify-center px-4 py-3.5 @min-[620px]:min-h-[156px] @min-[620px]:px-6">
        <h1 className="titulo-tela text-[var(--foreground)]">
          {hoje ? "Hoje" : emPortugues(date, { day: "numeric", month: "long" })}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative -ml-2 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2 text-sm text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--foreground)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--focus)]">
            <Icone nome="agenda" tamanho={18} />
            <span aria-hidden="true">
              {emPortugues(date, hoje ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long" })}
            </span>
            {/* O campo nativo cobre o texto inteiro: um toque em qualquer ponto abre o calendário. */}
            <input
              type="date"
              value={date}
              onChange={(e) => onMudarDia(!e.target.value || e.target.value === today ? null : e.target.value)}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  // Navegador sem showPicker abre sozinho no toque.
                }
              }}
              aria-label={`Dia do cronograma: ${emPortugues(date, { weekday: "long", day: "numeric", month: "long" })}`}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </span>
          {!hoje && (
            <button type="button" onClick={() => onMudarDia(null)} className="botao botao-menor">
              Voltar pra hoje
            </button>
          )}
        </div>
        <p className="mt-0.5 max-w-[60%] text-[15px] font-semibold text-[var(--foreground)] @min-[620px]:max-w-[46%]">
          {textoDoProgresso(resumo, abertosDeAntes)}
          {fora && <span className="block text-xs font-normal text-[var(--muted)]">{fora}</span>}
        </p>
        {tempos.length > 0 && (
          <p className="mt-0.5 max-w-[60%] text-sm tabular-nums text-[var(--muted)] @min-[620px]:max-w-[46%]">
            <Partes itens={tempos} />
          </p>
        )}
        {extras.length > 0 && (
          <p className="max-w-[60%] text-xs tabular-nums text-[var(--muted)] @min-[620px]:max-w-[46%]">
            <Partes itens={extras} />
          </p>
        )}
      </div>
    </header>
  );
}
