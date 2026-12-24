import { addDaysISO, localDayOf } from "./date-utils";
import {
  blocosAnteriores,
  elapsedMs,
  formatDuration,
  isFinished,
  isOvertime,
  isRunning,
  jaFoiRetomado,
  progressPercent,
  remainingMs,
} from "./schedule";
import { ScheduleBlock, Task } from "./types";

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
 * O que começou antes de hoje e continua sendo assunto de hoje.
 *
 * Quem começa às 21h30 e segue trabalhando não vira a página à meia-noite: o
 * bloco continua na data dele (é lá que o tempo conta), mas fica à mão aqui.
 * - correndo: sempre, desde que dia for;
 * - pausado: se alguém mexeu nele ontem ou hoje. Mais velho que isso é sobra;
 * - encerrado hoje: vai pro histórico, em vez de sumir ao toque em Concluir.
 *
 * Quem já continua em outro bloco fica de fora: a continuação é que aparece.
 * "Em espera" também, porque já tem lista própria (`listarBlocosEmEspera`).
 */
export function vindosDeAntes(schedule: ScheduleBlock[], tasks: Task[], hoje: string): ScheduleBlock[] {
  const ontem = addDaysISO(hoje, -1);
  return schedule.filter((b) => {
    if (b.date >= hoje) return false;
    if (isRunning(b)) return true;
    const fim = b.sessions?.at(-1)?.end;
    const encerrado = b.completedAt ?? b.skippedAt;
    // Sem sessão não houve cronômetro: é "Já fiz" registrado depois.
    if (encerrado) return !!fim && localDayOf(encerrado) === hoje && !jaFoiRetomado(schedule, b);
    if (b.parkedAt || b.isBreak || b.accumulatedMs <= 0) return false;
    if ((fim ? localDayOf(fim) : b.date) < ontem || jaFoiRetomado(schedule, b)) return false;
    if (!b.taskId) return true;
    // Bloco da mesma tarefa em hoje é quem manda; tarefa encerrada não volta.
    const task = tasks.find((t) => t.id === b.taskId);
    if (task && (task.status === "done" || task.deletedAt || task.archivedAt)) return false;
    return !schedule.some((x) => x.date === hoje && x.taskId === b.taskId && !x.isBreak && !x.skippedAt);
  });
}

/** O dia na tela: o dele, o que veio de antes, e os encerrados no fim. */
export function comVindosDeAntes(doDia: ScheduleBlock[], deAntes: ScheduleBlock[]): ScheduleBlock[] {
  const todos = [...doDia, ...deAntes];
  return [...todos.filter(aberto), ...todos.filter(isFinished)];
}

/** Por que o relógio, ou a data, não é o que se esperaria de um bloco de hoje. */
export function origemDoBloco(todos: ScheduleBlock[], b: ScheduleBlock, dia: string): string | undefined {
  const quando = (data: string) =>
    data === addDaysISO(dia, -1)
      ? "ontem"
      : new Date(`${data}T00:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
  if (b.date < dia) return `começou ${b.date === addDaysISO(dia, -1) ? "" : "em "}${quando(b.date)}`;
  const antes = blocosAnteriores(todos, b);
  const ms = antes.reduce((soma, x) => soma + x.accumulatedMs, 0);
  if (ms < 60_000) return undefined;
  return `inclui ${duracaoPorExtenso(ms)} de ${antes.length > 1 ? "outros dias" : quando(antes[0].date)}`;
}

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
