"use client";

import { ReactNode, useId, useState } from "react";
import { Icone } from "./Icone";

/** Painel com título. `recolhivel` guarda o que é consulta, não trabalho do dia. */
export function Secao({
  titulo,
  dica,
  quantidade,
  recolhivel,
  comecaAberta = !recolhivel,
  acoes,
  children,
}: {
  titulo: string;
  dica?: string;
  quantidade?: number;
  recolhivel?: boolean;
  comecaAberta?: boolean;
  acoes?: ReactNode;
  children: ReactNode;
}) {
  const [aberta, setAberta] = useState(comecaAberta);
  const id = useId();
  const nome = (
    <>
      {titulo}
      {quantidade !== undefined && quantidade > 0 && (
        <span className="ml-2 font-[family-name:var(--font-sans)] text-sm font-normal tabular-nums text-[var(--muted)]">
          {quantidade}
        </span>
      )}
    </>
  );
  return (
    <section aria-labelledby={id} className="painel p-4">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="titulo-secao min-w-0 text-[var(--foreground)]">
          {recolhivel ? (
            <button
              type="button"
              onClick={() => setAberta((v) => !v)}
              aria-expanded={aberta}
              className="flex min-h-11 cursor-pointer items-center gap-2 text-left"
            >
              <Icone nome={aberta ? "abrir" : "proximo"} tamanho={18} className="text-[var(--muted)]" />
              <span>{nome}</span>
            </button>
          ) : (
            nome
          )}
        </h2>
        {acoes}
      </div>
      {aberta && (
        <>
          {dica && <p className="text-sm text-[var(--muted)]">{dica}</p>}
          <div className="mt-3">{children}</div>
        </>
      )}
    </section>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[var(--muted)]">{children}</p>;
}
