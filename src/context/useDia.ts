"use client";

import { useMemo } from "react";
import { useAgora } from "@/lib/agora";
import { blocksOfDay, isRunning, ordenarParaExibicao } from "@/lib/schedule";
import { blocosDoPeriodo, resumoDoDia } from "@/lib/tempo";
import { useApp } from "./AppContext";

/**
 * Os blocos de um dia e os números dele, com o relógio ligado só se algo corre.
 * Cronograma e Hoje leem daqui: o mesmo dia não pode dar dois totais.
 */
export function useDia(date: string) {
  const { schedule } = useApp();
  const blocos = useMemo(() => ordenarParaExibicao(blocksOfDay(schedule, date)), [schedule, date]);
  const medir = useMemo(() => blocosDoPeriodo(schedule, date, date), [schedule, date]);
  const correndo = useMemo(() => blocos.filter(isRunning), [blocos]);
  const agora = useAgora(correndo.length > 0 || medir.some(isRunning));
  const resumo = useMemo(() => resumoDoDia(blocos, medir, date, agora), [blocos, medir, date, agora]);
  return { blocos, correndo, agora, resumo };
}
