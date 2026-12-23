import { relogioDoBloco, TomDoRelogio } from "@/lib/cronograma";
import { ScheduleBlock } from "@/lib/types";
import { Icone } from "../ui/Icone";

export const COR_DO_TOM: Record<TomDoRelogio, string> = {
  ativo: "var(--gelo)",
  feito: "var(--success)",
  risco: "var(--danger)",
  neutro: "var(--foreground)",
};

/** De onde o bloco vem e pra onde ele conta, em texto. */
export function Vinculos({ block, projeto, className = "" }: { block: ScheduleBlock; projeto?: string; className?: string }) {
  const partes = [
    projeto && { icone: "projetos" as const, texto: projeto },
    block.programacaoId && { icone: "agenda" as const, texto: "Programado" },
    !!block.metaIds?.length && { icone: "metas" as const, texto: "Conta pra meta" },
  ].filter((x) => !!x);
  if (partes.length === 0) return null;
  return (
    <span className={`flex flex-wrap gap-x-3 gap-y-0.5 text-[var(--muted)] ${className}`}>
      {partes.map((p) => (
        <span key={p.icone} className="inline-flex min-w-0 items-center gap-1.5">
          <Icone nome={p.icone} tamanho={14} />
          <span className="min-w-0 break-words">{p.texto}</span>
        </span>
      ))}
    </span>
  );
}

/** Quanto do combinado já foi. Tempo livre não tem barra: não existe "de quanto". */
export function BarraDoBloco({ block, agora, className = "" }: { block: ScheduleBlock; agora: number; className?: string }) {
  const { percentual, tom } = relogioDoBloco(block, agora);
  if (percentual === null) return null;
  return (
    <div
      role="progressbar"
      aria-label="Tempo combinado já usado"
      aria-valuenow={percentual}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`overflow-hidden rounded-full bg-[var(--surface3)] ${className}`}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${percentual}%`, backgroundColor: tom === "risco" ? "var(--danger)" : "var(--gelo)" }}
      />
    </div>
  );
}
