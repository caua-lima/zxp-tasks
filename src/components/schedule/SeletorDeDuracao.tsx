"use client";

import { useState } from "react";
import { DURATION_PRESETS } from "@/lib/schedule";

export const rotuloDaDuracao = (minutos: number, livre: boolean) => (livre ? "Tempo livre" : `${minutos} min`);

/** Quanto tempo vai dar. O mesmo controle ao criar e ao corrigir um bloco. */
export function SeletorDeDuracao({
  minutos,
  livre,
  onMudar,
}: {
  minutos: number;
  livre: boolean;
  onMudar: (minutos: number, livre: boolean) => void;
}) {
  // Enquanto digita, vale o texto: "4" a caminho de "45" não pode ser
  // reescrito, e apagar tudo não pode virar "1" sozinho.
  const [digitando, setDigitando] = useState<string | null>(null);
  const personalizado = !livre && !DURATION_PRESETS.includes(minutos);
  return (
    <div role="group" aria-label="Duração" className="space-y-1.5">
      <div className="grid grid-cols-5 gap-1.5">
        {DURATION_PRESETS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onMudar(m, false)}
            aria-pressed={minutos === m && !livre}
            aria-label={`${m} minutos`}
            className="botao botao-menor px-0 tabular-nums"
          >
            {m}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="relative block">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            value={digitando ?? (personalizado ? minutos : "")}
            onChange={(e) => {
              setDigitando(e.target.value);
              const n = Math.round(Number(e.target.value));
              if (n >= 1) onMudar(Math.min(1440, n), false);
            }}
            onBlur={() => setDigitando(null)}
            placeholder="Outra"
            aria-label="Outra duração, em minutos"
            className="campo campo-menor w-full pr-11 tabular-nums"
          />
          <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted)]">
            min
          </span>
        </label>
        <button
          type="button"
          onClick={() => onMudar(minutos, !livre)}
          aria-pressed={livre}
          title="O relógio conta pra cima, sem tempo combinado"
          className="botao botao-menor px-2"
        >
          Tempo livre
        </button>
      </div>
    </div>
  );
}
