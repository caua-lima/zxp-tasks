"use client";

import { addDaysISO } from "@/lib/date-utils";

/** Data com os dois dias mais usados a um toque. O campo ao lado é a "outra data". */
export function CampoDePrazo({
  id,
  valor,
  hoje,
  aoMudar,
  nome,
  comErro,
}: {
  id?: string;
  valor: string;
  hoje: string;
  aoMudar: (dia: string) => void;
  /** De qual tarefa, quando há várias na tela. */
  nome?: string;
  comErro?: boolean;
}) {
  const amanha = addDaysISO(hoje, 1);
  const de = nome ? `: ${nome}` : "";
  return (
    <div className="flex flex-wrap gap-2">
      {[
        { dia: hoje, rotulo: "Hoje" },
        { dia: amanha, rotulo: "Amanhã" },
      ].map(({ dia, rotulo }) => (
        <button
          key={dia}
          type="button"
          onClick={() => aoMudar(dia)}
          aria-pressed={valor === dia}
          aria-label={`Prazo ${rotulo.toLowerCase()}${de}`}
          className="botao"
        >
          {rotulo}
        </button>
      ))}
      <input
        id={id}
        type="date"
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        aria-label={`Outra data${de}`}
        aria-invalid={comErro}
        aria-describedby={comErro && id ? `${id}-erro` : undefined}
        className="campo min-w-36 flex-1 tabular-nums"
      />
    </div>
  );
}
