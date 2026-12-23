"use client";

import { useAgora } from "@/lib/agora";
import { formatDuration } from "@/lib/schedule";
import { tempoDosBlocos } from "@/lib/tempo";
import { ExecucaoNoCartao } from "@/lib/task-execution";

const ROTULO: Record<ExecucaoNoCartao["estado"], string> = {
  correndo: "contando",
  pausada: "pausada",
  guardada: "guardada",
  parada: "",
};

/**
 * Quanto esta tarefa já tomou, somando os blocos dela. Só este pedaço redesenha
 * a cada segundo, e só enquanto o cronômetro corre — o cartão em volta não.
 */
export function TempoDaTarefa({
  execucao,
  feita,
  className = "",
}: {
  execucao: ExecucaoNoCartao;
  feita?: boolean;
  className?: string;
}) {
  const correndo = execucao.estado === "correndo";
  const agora = useAgora(correndo);
  const tempo = tempoDosBlocos(execucao.blocos, agora);
  const total = tempo.relogioMs + tempo.semHorarioMs;
  if (total === 0 && !correndo) return null;
  return (
    <span className={`flex items-center gap-1.5 text-xs text-[var(--muted)] ${className}`}>
      {correndo && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--gelo)]" />}
      <strong
        className={`font-semibold tabular-nums ${correndo ? "text-[var(--gelo)]" : "text-[var(--foreground)]"}`}
      >
        {formatDuration(total)}
      </strong>
      {!feita && ROTULO[execucao.estado]}
    </span>
  );
}
