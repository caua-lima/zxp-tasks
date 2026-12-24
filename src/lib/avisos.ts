import { isRunning, plannedMs, tempoAnteriorMs } from "./schedule";
import { ScheduleBlock } from "./types";

/**
 * O que o cronômetro tem a avisar, derivado do quadro.
 *
 * Antes cada botão agendava e cancelava o próprio alarme, e os que esqueciam
 * (Kanban, +5, edição, outro aparelho) deixavam aviso velho pra trás. Agora o
 * alarme é consequência do estado: mudou o bloco, muda o aviso, e só o dele.
 */
export interface AvisoDeExecucao {
  blocoId: string;
  /** Bloco + início: duas execuções do mesmo bloco são avisos diferentes. */
  execucao: string;
  titulo: string;
  minutos: number;
  /** Quando o tempo combinado acaba. `null` = tempo livre, sem hora de fim. */
  fimMs: number | null;
  intervalo: boolean;
}

export const chaveDaExecucao = (blocoId: string, startedAt: string) => `${blocoId}@${startedAt}`;

export function avisosDeExecucao(schedule: ScheduleBlock[]): AvisoDeExecucao[] {
  return schedule.filter(isRunning).map((b) => ({
    blocoId: b.id,
    execucao: chaveDaExecucao(b.id, b.startedAt!),
    titulo: b.title,
    minutos: b.plannedMinutes,
    // O alarme toca na hora que a tela promete, então desconta também o que foi
    // feito antes da virada do dia.
    fimMs: b.openEnded
      ? null
      : Date.parse(b.startedAt!) + plannedMs(b) - b.accumulatedMs - tempoAnteriorMs(schedule, b),
    intervalo: !!b.isBreak,
  }));
}

/** O que mudou entre dois retratos: o que cancelar e o que (re)agendar. */
export function mudancasDeAviso(
  antes: AvisoDeExecucao[],
  depois: AvisoDeExecucao[]
): { encerrados: string[]; agendar: AvisoDeExecucao[] } {
  const velhos = new Map(antes.map((a) => [a.blocoId, a]));
  const vivos = new Set(depois.map((a) => a.blocoId));
  return {
    encerrados: antes.filter((a) => !vivos.has(a.blocoId)).map((a) => a.blocoId),
    agendar: depois.filter((a) => {
      const v = velhos.get(a.blocoId);
      return !v || v.execucao !== a.execucao || v.fimMs !== a.fimMs || v.titulo !== a.titulo;
    }),
  };
}
