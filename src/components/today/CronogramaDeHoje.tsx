"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { useDia } from "@/context/useDia";
import { duracaoPorExtenso, relogioDoBloco } from "@/lib/cronograma";
import { textoDoProgresso } from "@/lib/percurso";
import { comTempoAnterior, isRunning } from "@/lib/schedule";
import { ScheduleBlock } from "@/lib/types";
import { COR_DO_TOM } from "../schedule/PecasDoBloco";
import { Secao, Vazio } from "../ui/Secao";

function Linha({ block, agora }: { block: ScheduleBlock; agora: number }) {
  const relogio = relogioDoBloco(block, agora);
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-sm">
      <span
        className={`min-w-0 flex-1 break-words ${
          isRunning(block) ? "font-medium text-[var(--foreground)]" : "text-[var(--muted)]"
        }`}
      >
        {block.title}
      </span>
      <span className="shrink-0 text-xs text-[var(--muted)]">
        {relogio.texto && (
          <strong className="font-semibold tabular-nums" style={{ color: COR_DO_TOM[relogio.tom] }}>
            {relogio.texto}
          </strong>
        )}{" "}
        {relogio.legenda}
      </span>
    </li>
  );
}

/**
 * O cronograma do dia em modo leitura. Mexer num bloco é só no Cronograma: dois
 * lugares pra mudar a mesma coisa é como ela começa a divergir.
 *
 * Componente à parte pra que só ele redesenhe a cada segundo.
 */
export function CronogramaDeHoje({ today, onAbrir }: { today: string; onAbrir: () => void }) {
  const { schedule } = useApp();
  const { naTela, abertosDeAntes, correndo, agora, resumo } = useDia(today);
  const [inteiro, setInteiro] = useState(false);
  const visiveis = inteiro ? naTela : correndo;
  return (
    <Secao
      titulo="Cronograma de hoje"
      acoes={
        <button type="button" onClick={onAbrir} className="botao botao-menor">
          Abrir cronograma
        </button>
      }
    >
      {naTela.length === 0 ? (
        <Vazio>Nenhum bloco planejado ainda.</Vazio>
      ) : (
        <>
          <p className="text-[15px] text-[var(--foreground)]">{textoDoProgresso(resumo, abertosDeAntes)}</p>
          <p className="text-sm tabular-nums text-[var(--muted)]">
            {duracaoPorExtenso(resumo.relogioMs)} de trabalho
            {resumo.planejadoMs > 0 && ` · ${duracaoPorExtenso(resumo.planejadoMs)} planejadas`}
          </p>
          {visiveis.length > 0 && (
            <ul className="mt-2 divide-y divide-[var(--border)]">
              {visiveis.map((b) => (
                <Linha key={b.id} block={comTempoAnterior(schedule, b)} agora={agora} />
              ))}
            </ul>
          )}
          {naTela.length > correndo.length && (
            <button
              type="button"
              onClick={() => setInteiro((v) => !v)}
              aria-expanded={inteiro}
              className="botao botao-menor mt-2"
            >
              {inteiro ? "Ver menos" : "Ver o dia inteiro"}
            </button>
          )}
        </>
      )}
    </Secao>
  );
}
