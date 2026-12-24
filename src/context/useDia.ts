"use client";

import { useMemo } from "react";
import { useAgora } from "@/lib/agora";
import { comVindosDeAntes, vindosDeAntes } from "@/lib/cronograma";
import { blocksOfDay, isFinished, isRunning, ordenarParaExibicao } from "@/lib/schedule";
import { blocosDoPeriodo, resumoDoDia } from "@/lib/tempo";
import { useApp } from "./AppContext";

/**
 * Os blocos de um dia e os números dele, com o relógio ligado só se algo corre.
 * Cronograma e Hoje leem daqui: o mesmo dia não pode dar dois totais.
 *
 * `blocos` são os do dia, e só eles entram no `resumo`. `naTela` soma, quando o
 * dia é hoje, o que começou antes e ainda está em andamento.
 */
export function useDia(date: string) {
  const { schedule, tasks, today } = useApp();
  const blocos = useMemo(() => ordenarParaExibicao(blocksOfDay(schedule, date)), [schedule, date]);
  const deAntes = useMemo(
    () => (date === today ? vindosDeAntes(schedule, tasks, today) : []),
    [schedule, tasks, date, today]
  );
  const naTela = useMemo(() => comVindosDeAntes(blocos, deAntes), [blocos, deAntes]);
  const abertosDeAntes = useMemo(() => deAntes.filter((b) => !b.isBreak && !isFinished(b)).length, [deAntes]);
  const medir = useMemo(() => blocosDoPeriodo(schedule, date, date), [schedule, date]);
  const correndo = useMemo(() => naTela.filter(isRunning), [naTela]);
  const agora = useAgora(correndo.length > 0 || medir.some(isRunning));
  const resumo = useMemo(() => resumoDoDia(blocos, medir, date, agora), [blocos, medir, date, agora]);
  return { blocos, naTela, abertosDeAntes, correndo, agora, resumo };
}
