import { elapsedMs, formatDuration, isFinished, isOvertime, isRunning, jaFoiRetomado, progressPercent, remainingMs } from "./schedule";
import { ScheduleBlock } from "./types";

/**
 * Como o dia é mostrado: qual bloco fica em evidência, em que parte da lista
 * cada um entra e o que o relógio de cada um diz. Cronograma, modo foco e Hoje
 * leem daqui, então o mesmo bloco nunca aparece com dois números.
 */

export type TomDoRelogio = "ativo" | "feito" | "risco" | "neutro";

export interface Relogio {
  /** Vazio quando não há número que valha mostrar. */
  texto: string;
  legenda: string;
  tom: TomDoRelogio;
  /** Quanto do combinado já foi. `null` no tempo livre: não existe "de quanto". */
  percentual: number | null;
}

export function relogioDoBloco(b: ScheduleBlock, agoraMs: number): Relogio {
  const gasto = elapsedMs(b, agoraMs);
  const percentual = b.openEnded ? null : progressPercent(b, agoraMs);
  const usado = gasto > 0 ? formatDuration(gasto) : "";
  // Encerrado mostra o que foi usado. O que sobrou do combinado não é tempo feito.
  if (b.completedAt) {
    return { texto: usado, legenda: usado ? "usados" : "concluído sem tempo registrado", tom: "feito", percentual: null };
  }
  if (b.skippedAt) {
    return { texto: usado, legenda: b.programacaoId ? "não aconteceu" : "não feito", tom: "neutro", percentual: null };
  }
  if (b.parkedAt) {
    return { texto: usado, legenda: b.resumedAt ? "continua em outro dia" : "guardado pra depois", tom: "neutro", percentual: null };
  }
  const correndo = isRunning(b);
  if (b.openEnded) {
    if (!correndo && gasto === 0) return { texto: "Livre", legenda: "sem tempo combinado", tom: "neutro", percentual };
    return {
      texto: formatDuration(gasto),
      legenda: correndo ? "decorridos" : "feitos, pausado",
      tom: correndo ? "ativo" : "neutro",
      percentual,
    };
  }
  if (isOvertime(b, agoraMs)) {
    return {
      texto: `+${formatDuration(-remainingMs(b, agoraMs))}`,
      legenda: correndo ? "além do previsto" : "além do previsto, pausado",
      tom: "risco",
      percentual,
    };
  }
  const resta = formatDuration(remainingMs(b, agoraMs));
  if (correndo) return { texto: resta, legenda: "restantes", tom: "ativo", percentual };
  return { texto: resta, legenda: gasto > 0 ? "restantes, pausado" : "previstos", tom: "neutro", percentual };
}

const aberto = (b: ScheduleBlock) => !isFinished(b);

/**
 * O bloco que fica no alto. Quem está correndo vence; entre vários, vale o que a
 * pessoa escolheu ver. Sem nada correndo, o último em que ela mexeu continua no
 * lugar enquanto estiver aberto (pausar não pode trocar o cartão debaixo do
 * dedo), e depois disso o primeiro da ordem.
 */
export function escolherDestaque(blocos: ScheduleBlock[], escolhidoId: string | null): ScheduleBlock | null {
  const trabalho = blocos.filter((b) => !b.isBreak);
  const correndo = trabalho.filter(isRunning);
  const candidatos = correndo.length > 0 ? correndo : trabalho.filter(aberto);
  return candidatos.find((b) => b.id === escolhidoId) ?? candidatos[0] ?? null;
}

export interface Fila {
  /** Correndo agora, fora o destaque: outra tarefa em paralelo ou o intervalo. */
  tambemCorrendo: ScheduleBlock[];
  proximos: ScheduleBlock[];
  /** Guardados deste dia que ainda não voltaram. Os de outros dias vêm à parte. */
  emEspera: ScheduleBlock[];
  /** Feitos, pulados e os guardados que já continuam em outro bloco. */
  historico: ScheduleBlock[];
}

/** `blocos` já vem do dia e na ordem de exibição; `todos` serve só pra achar continuações. */
export function dividirFila(blocos: ScheduleBlock[], destaqueId: string | null, todos: ScheduleBlock[]): Fila {
  const fila: Fila = { tambemCorrendo: [], proximos: [], emEspera: [], historico: [] };
  for (const b of blocos) {
    if (b.id === destaqueId) continue;
    if (isRunning(b)) fila.tambemCorrendo.push(b);
    else if (aberto(b)) fila.proximos.push(b);
    else if (b.parkedAt && !b.completedAt && !b.skippedAt && !jaFoiRetomado(todos, b)) fila.emEspera.push(b);
    else fila.historico.push(b);
  }
  return fila;
}

/** Os que entram na conta do dia sem terem sido feitos: ficam ditos à parte. */
export function naoConcluidos(blocos: ScheduleBlock[]): string {
  const trabalho = blocos.filter((b) => !b.isBreak && !b.completedAt);
  const pulados = trabalho.filter((b) => b.skippedAt).length;
  const guardados = trabalho.filter((b) => b.parkedAt && !b.skippedAt).length;
  return [
    guardados > 0 && `${guardados} ${guardados === 1 ? "guardado" : "guardados"}`,
    pulados > 0 && `${pulados} não ${pulados === 1 ? "feito" : "feitos"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "1h 06min", "3h", "47min". Pra total de dia, onde o segundo só distrai. */
export function duracaoPorExtenso(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  // Espaço que não quebra: "2h" numa linha e "30min" na outra vira outro número.
  return m === 0 ? `${h}h` : `${h}h\u00a0${String(m).padStart(2, "0")}min`;
}
