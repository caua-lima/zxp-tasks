"use client";

import { useMemo } from "react";
import { duracaoPorExtenso } from "@/lib/cronograma";
import { horasTrabalhadas, melhoresHorarios } from "@/lib/desempenho";
import { Relatorio } from "@/lib/report";
import { ScheduleBlock } from "@/lib/types";
import { Secao, Vazio } from "../ui/Secao";
import { Barra } from "./Barra";
import { GraficoDeHoras } from "./GraficoDeHoras";

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** Em que horas e em que dias da semana o trabalho acontece. */
export function MelhoresHorarios({ schedule, relatorio, agora }: { schedule: ScheduleBlock[]; relatorio: Relatorio; agora: number }) {
  const m = useMemo(
    () => melhoresHorarios(horasTrabalhadas(schedule, relatorio.de, relatorio.ate, agora), relatorio.dias),
    [schedule, relatorio, agora]
  );
  // Em 7 dias cada dia da semana aparece uma vez: seria "Por dia" de novo, com cara de hábito.
  const comSemana = relatorio.dias.length > 7;

  if (!m) {
    return (
      <Secao titulo="Seus melhores horários">
        <Vazio>Aparece quando houver pelo menos 3 dias com cronômetro no período.</Vazio>
      </Secao>
    );
  }
  const { de, ate } = m.faixa;
  const maiorMedia = Math.max(1, ...m.semana.map((s) => s.mediaMs));
  return (
    <Secao
      titulo="Seus melhores horários"
      dica={`Você trabalha mais das ${de}h às ${ate}h.${comSemana ? ` ${DIAS[m.melhorDiaDaSemana]} é o seu dia mais forte.` : ""}`}
    >
      <GraficoDeHoras
        tetoMs={Math.max(1, ...m.porHora)}
        descricao="Tempo somado em cada hora do dia."
        colunas={m.porHora.map((ms, h) => ({
          chave: h,
          rotulo: `${h}h`,
          nome: `${h}h às ${(h + 1) % 24}h`,
          ms,
          apagada: h !== de && h !== (de + 1) % 24,
        }))}
      />
      {comSemana && (
        <>
          <h3 className="mt-5 mb-1 text-sm font-medium text-[var(--foreground)]">Média por dia da semana</h3>
          <ul>
            {m.semana.map((s) => (
              <li key={s.dia} className="grid min-h-8 grid-cols-[4.5rem_1fr_5.5rem] items-center gap-x-3 text-sm">
                <span className="text-[var(--muted)]">{DIAS[s.dia]}</span>
                <Barra fracao={s.mediaMs / maiorMedia} />
                <span className="text-right tabular-nums text-[var(--foreground)]">{s.mediaMs >= 60_000 ? duracaoPorExtenso(s.mediaMs) : "Sem tempo"}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Secao>
  );
}
