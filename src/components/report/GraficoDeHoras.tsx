"use client";

import { KeyboardEvent, useRef, useState } from "react";
import { duracaoPorExtenso } from "@/lib/cronograma";

export interface ColunaDeHora {
  chave: string | number;
  /** O que vai no eixo: "14h". */
  rotulo: string;
  /** Por extenso, pra leitura da coluna: "14h às 15h". */
  nome: string;
  ms: number;
  /** Fora do destaque a coluna fica apagada. */
  apagada?: boolean;
}

/**
 * Colunas de uma hora cada. O valor de uma coluna aparece na linha de cima ao
 * passar o mouse, tocar ou andar com as setas; por cima dela ficaria sob o dedo.
 */
export function GraficoDeHoras({
  colunas,
  tetoMs,
  descricao,
  comTrilho,
}: {
  colunas: ColunaDeHora[];
  /** O que a altura inteira vale. */
  tetoMs: number;
  descricao: string;
  /** Mostra atrás de cada coluna até onde ela poderia ir. */
  comTrilho?: boolean;
}) {
  const [ativa, setAtiva] = useState<number | null>(null);
  const grupo = useRef<HTMLDivElement>(null);
  const passo = Math.ceil(colunas.length / 10);
  const lida = ativa === null ? undefined : colunas[ativa];

  function andar(e: KeyboardEvent) {
    const para = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!para) return;
    e.preventDefault();
    const proxima = Math.min(colunas.length - 1, Math.max(0, (ativa ?? 0) + para));
    grupo.current?.querySelectorAll("button")[proxima]?.focus();
  }

  return (
    <div>
      <p className="mb-2 min-h-5 text-sm tabular-nums text-[var(--muted)]">
        {lida ? (
          <>
            {lida.nome}: <span className="font-medium text-[var(--foreground)]">{lida.ms > 0 ? duracaoPorExtenso(lida.ms) : "parado"}</span>
          </>
        ) : (
          descricao
        )}
      </p>
      <div
        ref={grupo}
        role="group"
        aria-label={descricao}
        onKeyDown={andar}
        onPointerLeave={(e) => e.pointerType === "mouse" && setAtiva(null)}
        className="flex h-32 border-b border-[var(--borda-forte)]"
      >
        {colunas.map((c, i) => (
          <button
            key={c.chave}
            type="button"
            tabIndex={i === (ativa ?? 0) ? 0 : -1}
            aria-label={`${c.nome}: ${c.ms > 0 ? duracaoPorExtenso(c.ms) : "parado"}`}
            onPointerEnter={() => setAtiva(i)}
            onFocus={() => setAtiva(i)}
            onClick={() => setAtiva(i)}
            className="flex max-w-14 min-w-0 flex-1 cursor-default items-end px-px"
          >
            <span className={`flex h-full w-full items-end rounded-t ${comTrilho ? "bg-[var(--surface2)]" : ""}`}>
              <span
                className={`block w-full rounded-t ${i === ativa ? "bg-[var(--gelo)]" : "bg-[var(--accent)]"} ${c.apagada && i !== ativa ? "opacity-45" : ""}`}
                // Pouco tempo ainda é tempo: some da vista só quem está em zero.
                style={{ height: c.ms > 0 ? `max(3px, ${Math.min(100, (c.ms / tetoMs) * 100)}%)` : 0 }}
              />
            </span>
          </button>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1 flex text-xs tabular-nums text-[var(--muted)]">
        {colunas.map((c, i) => (
          <span key={c.chave} className="flex max-w-14 min-w-0 flex-1 justify-center whitespace-nowrap">
            {i % passo === 0 ? c.rotulo : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
