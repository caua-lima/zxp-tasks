"use client";

const DIAS = [
  { d: 0, curto: "D", nome: "Domingo" },
  { d: 1, curto: "S", nome: "Segunda" },
  { d: 2, curto: "T", nome: "Terça" },
  { d: 3, curto: "Q", nome: "Quarta" },
  { d: 4, curto: "Q", nome: "Quinta" },
  { d: 5, curto: "S", nome: "Sexta" },
  { d: 6, curto: "S", nome: "Sábado" },
];

/** Os sete dias lado a lado: 0 = domingo … 6 = sábado. */
export function DiasDaSemana({ valor, aoMudar }: { valor: number[]; aoMudar: (dias: number[]) => void }) {
  return (
    <div role="group" aria-label="Dias da semana" className="flex gap-1.5">
      {DIAS.map(({ d, curto, nome }) => {
        const marcado = valor.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={marcado}
            aria-label={nome}
            title={nome}
            onClick={() => aoMudar(marcado ? valor.filter((x) => x !== d) : [...valor, d].sort())}
            className="botao flex-1 px-0"
          >
            {curto}
          </button>
        );
      })}
    </div>
  );
}
