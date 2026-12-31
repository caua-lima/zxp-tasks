import { addDaysISO, localDayOf } from "./date-utils";
import { diaDentroDaMeta } from "./metas";
import { prazosCumpridos } from "./prazos";
import { DiaDoRelatorio, feitoNoDia } from "./report";
import { elapsedMs, plannedMs } from "./schedule";
import { tempoDoBloco, unir } from "./tempo";
import { Board, ScheduleBlock } from "./types";

/**
 * Desempenho: a nota do dia, com a conta aberta, e quando a pessoa mais rende.
 *
 * A nota mede o combinado contra o feito, e não quantidade: um dia planejado de
 * 3 horas e cumprido vale mais que um de 10 pela metade.
 */
export interface ParteDaNota {
  id: "plano" | "tarefas" | "blocos" | "metas";
  rotulo: string;
  feito: number;
  total: number;
  /** 0 a 1 */
  fracao: number;
  peso: number;
}

export interface Desempenho {
  /** 0 a 100; null quando não havia nada combinado, e nota nenhuma seria justa. */
  nota: number | null;
  partes: ParteDaNota[];
}

const PESOS = { plano: 2, tarefas: 2, blocos: 1, metas: 1 };

export function desempenhoDoDia(board: Board, dia: string, agoraMs: number, comMetas = true): Desempenho {
  const trabalho = board.schedule.filter((b) => b.date === dia && !b.isBreak);
  const comPlano = trabalho.filter((b) => plannedMs(b) > 0);
  const metas = comMetas
    ? (board.metas ?? []).filter((m) => diaDentroDaMeta(m, dia) && (!m.archivedAt || localDayOf(m.archivedAt) > dia))
    : [];
  // Terminar antes do previsto é cumprir o bloco inteiro; passar do tempo num
  // não compensa o que faltou em outro.
  const cumprido = (b: ScheduleBlock) => (b.completedAt ? plannedMs(b) : Math.min(elapsedMs(b, agoraMs), plannedMs(b)));
  const soma = (f: (b: ScheduleBlock) => number) => comPlano.reduce((t, b) => t + f(b), 0);

  const prazos = prazosCumpridos(board, dia);

  const partes = [
    { id: "plano" as const, rotulo: "Tempo planejado", feito: soma(cumprido), total: soma(plannedMs) },
    { id: "tarefas" as const, rotulo: "Tarefas do dia", feito: prazos.feitas, total: prazos.total },
    { id: "blocos" as const, rotulo: "Blocos feitos", feito: trabalho.filter((b) => b.completedAt).length, total: trabalho.length },
    { id: "metas" as const, rotulo: "Metas do dia", feito: metas.filter((m) => (m.registros[dia] ?? 0) >= m.dailyTarget).length, total: metas.length },
  ]
    .filter((p) => p.total > 0)
    .map((p) => ({ ...p, fracao: p.feito / p.total, peso: PESOS[p.id] }));

  const peso = partes.reduce((t, p) => t + p.peso, 0);
  return { nota: peso === 0 ? null : Math.round((partes.reduce((t, p) => t + p.fracao * p.peso, 0) / peso) * 100), partes };
}

export function nomeDaNota(nota: number): string {
  if (nota >= 80) return "Dia forte";
  if (nota >= 60) return "Dia bom";
  if (nota >= 40) return "Dia médio";
  return "Dia difícil";
}

/** O dia anterior mais recente que teve nota, até duas semanas atrás. */
export function notaAnterior(board: Board, dia: string, agoraMs: number, comMetas = true): { dia: string; nota: number } | null {
  for (let i = 1; i <= 14; i++) {
    const d = addDaysISO(dia, -i);
    // Dia sem nada feito não é comparação, é folga.
    const { nota } = desempenhoDoDia(board, d, agoraMs, comMetas);
    if (nota) return { dia: d, nota };
  }
  return null;
}

/* ------------------------------- horários --------------------------------- */

export interface HoraTrabalhada {
  /** Começo da hora cheia, em ms. */
  inicio: number;
  ms: number;
}

function proximaHora(ms: number): number {
  const d = new Date(ms);
  d.setMinutes(60, 0, 0);
  return d.getTime();
}

/**
 * Tempo de relógio de cada hora cheia em que houve trabalho. "Já fiz" fica de
 * fora: não tem horário, e inventar um mudaria a resposta.
 */
export function horasTrabalhadas(schedule: ScheduleBlock[], de: string, ate: string, agoraMs: number): HoraTrabalhada[] {
  const trechos = unir(
    schedule.filter((b) => !b.isBreak && b.date >= de && b.date <= ate).flatMap((b) => tempoDoBloco(b, agoraMs).trechos)
  );
  const horas = new Map<number, number>();
  for (const t of trechos) {
    for (let i = t.inicio; i < t.fim; ) {
      const fim = Math.min(t.fim, proximaHora(i));
      const inicio = new Date(i).setMinutes(0, 0, 0);
      horas.set(inicio, (horas.get(inicio) ?? 0) + fim - i);
      i = fim;
    }
  }
  return [...horas].map(([inicio, ms]) => ({ inicio, ms })).sort((a, b) => a.inicio - b.inicio);
}

const HORA = 3_600_000;
/** Uma sessão esquecida ligada não pode virar um gráfico de cem colunas. */
const MAXIMO_DE_COLUNAS = 30;

/** As horas de um dia em sequência, com as vazias no meio: é onde a pausa aparece. */
export function linhaDoDia(horas: HoraTrabalhada[]): HoraTrabalhada[] {
  if (horas.length === 0) return [];
  const porHora = new Map(horas.map((h) => [h.inicio, h.ms]));
  const linha: HoraTrabalhada[] = [];
  const fim = horas[horas.length - 1].inicio;
  for (let i = horas[0].inicio; i <= fim && linha.length < MAXIMO_DE_COLUNAS; i += HORA) linha.push({ inicio: i, ms: porHora.get(i) ?? 0 });
  return linha;
}

export interface MelhoresHorarios {
  /** Total por hora do relógio, 0 a 23. */
  porHora: number[];
  /** As duas horas seguidas que mais renderam. */
  faixa: { de: number; ate: number };
  /** Média por dia da semana (0 = domingo), contando também os dias parados. */
  semana: { dia: number; mediaMs: number }[];
  melhorDiaDaSemana: number;
}

const DIAS_MINIMOS = 3;

/** `null` enquanto há pouco registro: com um ou dois dias, "seu melhor horário" é acaso. */
export function melhoresHorarios(horas: HoraTrabalhada[], dias: DiaDoRelatorio[]): MelhoresHorarios | null {
  const trabalhados = dias.filter((d) => feitoNoDia(d) > 0);
  if (trabalhados.length < DIAS_MINIMOS || horas.length === 0) return null;

  const porHora = Array<number>(24).fill(0);
  for (const h of horas) porHora[new Date(h.inicio).getHours()] += h.ms;
  let de = 0;
  const par = (h: number) => porHora[h] + porHora[(h + 1) % 24];
  for (let h = 1; h < 24; h++) if (par(h) > par(de)) de = h;

  // De antes do primeiro registro não se sabe nada; contar como parado mentiria.
  const desde = trabalhados[0].date;
  const semana = [1, 2, 3, 4, 5, 6, 0].flatMap((dia) => {
    const desses = dias.filter((d) => d.date >= desde && new Date(`${d.date}T00:00:00`).getDay() === dia);
    if (desses.length === 0) return [];
    return [{ dia, mediaMs: desses.reduce((t, d) => t + feitoNoDia(d), 0) / desses.length }];
  });
  return {
    porHora,
    faixa: { de, ate: (de + 2) % 24 },
    semana,
    melhorDiaDaSemana: semana.reduce((a, b) => (b.mediaMs > a.mediaMs ? b : a)).dia,
  };
}

/* -------------------------------- filtros --------------------------------- */

/** Blocos e tarefas sem projeto, no filtro. */
export const SEM_PROJETO = "sem-projeto";

/**
 * O quadro visto por um projeto só. O tempo conta no projeto principal do bloco,
 * como em "Por projeto"; a tarefa aparece também nos projetos extras dela.
 */
export function quadroDoProjeto(board: Board, projeto: string | null): Board {
  if (!projeto) return board;
  const existe = new Set(board.topics.map((t) => t.id));
  const eDoBloco = (b: ScheduleBlock) => (projeto === SEM_PROJETO ? !b.topicId || !existe.has(b.topicId) : b.topicId === projeto);
  return {
    ...board,
    schedule: board.schedule.filter(eDoBloco),
    tasks: board.tasks.filter((t) =>
      projeto === SEM_PROJETO ? !existe.has(t.topicId) : t.topicId === projeto || (t.extraTopicIds ?? []).includes(projeto)
    ),
  };
}

/**
 * O dia que a tela abre: hoje, ou o último em que houve trabalho enquanto hoje
 * está vazio. À meia-noite e cinco, o dia que interessa ainda é o que acabou.
 */
export function diaParaAbrir(board: Board, hoje: string): string {
  const houve = (dia: string) =>
    board.schedule.some((b) => b.date === dia && !b.isBreak && (b.accumulatedMs > 0 || !!b.startedAt || !!b.completedAt)) ||
    board.tasks.some((t) => !!t.completedAt && !t.deletedAt && localDayOf(t.completedAt) === dia);
  for (let i = 0; i <= 7; i++) {
    const dia = addDaysISO(hoje, -i);
    if (houve(dia)) return dia;
  }
  return hoje;
}
