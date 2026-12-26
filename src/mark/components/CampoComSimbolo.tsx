"use client";

import { ReactNode, useId, useState } from "react";
import { Icone as Traco } from "@/components/ui/Icone";
import { SIMBOLOS } from "@/mark/lib/deteccao";

/**
 * Símbolo ao lado do nome. O app escolhe pelo que se escreve; tocar nele abre a
 * lista pra trocar, e "Automático" devolve a escolha ao app.
 */
export function CampoComSimbolo({
  simbolo,
  automatico,
  aoEscolher,
  children,
}: {
  simbolo: string;
  /** o que o app escolheria sozinho */
  automatico: string;
  /** null = volta a acompanhar o que está escrito */
  aoEscolher: (simbolo: string | null) => void;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const lista = useId();
  function escolher(s: string | null) {
    aoEscolher(s);
    setAberto(false);
  }
  return (
    <div>
      <div className="flex items-end gap-3">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          aria-controls={lista}
          aria-label={`Símbolo ${simbolo}. Trocar`}
          className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl border border-borda bg-white/[0.03] text-2xl active:bg-white/[0.08]"
        >
          <span aria-hidden>{simbolo}</span>
          <span aria-hidden className="absolute -right-1.5 -bottom-1.5 flex size-6 items-center justify-center rounded-full border border-borda bg-[var(--surface3)] text-suave">
            <Traco nome="editar" tamanho={12} />
          </span>
        </button>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {aberto && (
        <div id={lista} role="group" aria-label="Escolher símbolo" className="surge mt-3 rounded-2xl border border-borda bg-white/[0.03] p-3">
          <button type="button" onClick={() => escolher(null)} className="botao botao-menor">
            <span aria-hidden>{automatico}</span> Automático
          </button>
          <div className="mt-2.5 grid max-h-60 grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5 overflow-y-auto overscroll-contain">
            {SIMBOLOS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => escolher(s)}
                aria-label={`Usar ${s}`}
                aria-pressed={s === simbolo}
                className={`flex h-11 items-center justify-center rounded-xl border text-[22px] ${
                  s === simbolo ? "border-brand/50 bg-brand/15" : "border-transparent active:bg-white/[0.08]"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
