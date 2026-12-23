import { localDayOf } from "./date-utils";
import { elapsedMs, isRunning, scheduleTotals } from "./schedule";
import { ScheduleBlock, Sessao } from "./types";

/**
 * Quanto tempo de verdade.
 *
 * Duas perguntas diferentes, que nunca se misturam:
 * - quanto ESTA tarefa tomou: cada cartão conta o próprio tempo inteiro
 *   (`elapsedMs`, em `schedule.ts`);
 * - quanto a pessoa trabalhou: a união dos trechos. O mesmo minuto entra uma
 *   vez, tenha um cronômetro ligado ou três.
 *
 * Tudo em milissegundos e intervalos semiabertos [início, fim): encostar não é
 * sobrepor. Arredondar é assunto de quem formata.
 */
export interface Trecho {
  inicio: number;
  fim: number;
}

function instante(v: string | undefined): number | null {
  const ms = Date.parse(v ?? "");
  return Number.isNaN(ms) ? null : ms;
}

/** Em ordem e sem repetição: o que se sobrepõe vira um trecho só. */
export function unir(trechos: Trecho[]): Trecho[] {
  const resultado: Trecho[] = [];
  for (const t of trechos.filter((x) => x.fim > x.inicio).sort((a, b) => a.inicio - b.inicio || a.fim - b.fim)) {
    const ultimo = resultado[resultado.length - 1];
    if (ultimo && t.inicio < ultimo.fim) ultimo.fim = Math.max(ultimo.fim, t.fim);
    else resultado.push({ ...t });
  }
  return resultado;
}

const duracao = (trechos: Trecho[]) => trechos.reduce((soma, t) => soma + t.fim - t.inicio, 0);

/**
 * Sessões de UM bloco, limpas: comparadas como instantes (e não como texto, que
 * erra entre fusos), sem as impossíveis e sem repetidas. Um bloco não corre duas
 * vezes ao mesmo tempo, então repetição é cópia, nunca simultaneidade.
 */
export function normalizarSessoes(sessoes: Sessao[]): Sessao[] {
  const trechos = sessoes.flatMap((s) => {
    const [inicio, fim] = [instante(s.start), instante(s.end)];
    return inicio === null || fim === null ? [] : [{ inicio, fim }];
  });
  return unir(trechos).map((t) => ({
    start: new Date(t.inicio).toISOString(),
    end: new Date(t.fim).toISOString(),
  }));
}

/** Fica com os primeiros `ms`: quem corrige o tempo pra menos esqueceu de PARAR. */
function cortarNoFim(trechos: Trecho[], ms: number): Trecho[] {
  let resta = ms;
  const resultado: Trecho[] = [];
  for (const t of trechos) {
    if (resta <= 0) break;
    const fim = Math.min(t.fim, t.inicio + resta);
    resultado.push({ inicio: t.inicio, fim });
    resta -= fim - t.inicio;
  }
  return resultado;
}

/** Dois aparelhos nunca marcam a mesma hora: diferença pequena não é erro. */
const FOLGA_DO_RELOGIO_MS = 5 * 60_000;

export interface TempoDoBloco {
  /** Com horário: o que foi medido, mais o que dá pra reconstruir. */
  trechos: Trecho[];
  /** Quanto de `trechos` é reconstrução, e não medição. */
  estimadoMs: number;
  /** Tempo informado sem nenhum horário confiável. Entra à parte, nunca inventado. */
  semHorarioMs: number;
}

/**
 * Onde, no relógio, está o tempo de um bloco.
 *
 * `accumulatedMs` é quem manda no quanto; as sessões dizem quando. Se falta
 * sessão (bloco antigo), o pedaço que falta é encostado antes do primeiro
 * horário conhecido, e contado como estimado. "Já fiz" não tem horário: a hora
 * do registro não é a hora do trabalho, e usá-la inventaria simultaneidade ou
 * jogaria o que foi feito ontem pra hoje.
 */
export function tempoDoBloco(block: ScheduleBlock, agoraMs: number): TempoDoBloco {
  const medidos = unir(
    (block.sessions ?? []).flatMap((s) => {
      const [inicio, fim] = [instante(s.start), instante(s.end)];
      // Hora que ainda não chegou é relógio errado de algum aparelho.
      return inicio === null || fim === null ? [] : [{ inicio, fim: Math.min(fim, agoraMs + FOLGA_DO_RELOGIO_MS) }];
    })
  );
  const inicioAtual = isRunning(block) ? instante(block.startedAt) : null;
  const correndo: Trecho[] = inicioAtual !== null ? [{ inicio: inicioAtual, fim: agoraMs }] : [];

  const falta = block.accumulatedMs - duracao(medidos);
  if (falta <= 0) {
    return { trechos: unir([...cortarNoFim(medidos, block.accumulatedMs), ...correndo]), estimadoMs: 0, semHorarioMs: 0 };
  }
  const ancora = medidos[0]?.inicio ?? inicioAtual ?? encerramentoConfiavel(block);
  if (ancora === null) return { trechos: unir([...medidos, ...correndo]), estimadoMs: 0, semHorarioMs: falta };
  return {
    trechos: unir([{ inicio: ancora - falta, fim: ancora }, ...medidos, ...correndo]),
    estimadoMs: falta,
    semHorarioMs: 0,
  };
}

/**
 * O instante do encerramento serve de âncora só quando o cronômetro parou nele:
 * mesmo dia do bloco, e não um "Já fiz" (que acumula exatamente o planejado).
 */
function encerramentoConfiavel(block: ScheduleBlock): number | null {
  const carimbo = block.completedAt ?? block.skippedAt ?? block.parkedAt;
  if (!carimbo || localDayOf(carimbo) !== block.date) return null;
  // Expediente programado também fecha com o tempo cheio, mas tem hora certa.
  if (!block.programacaoId && block.completedAt && block.accumulatedMs === block.plannedMinutes * 60_000) return null;
  return instante(carimbo);
}

/** Quanto tempo de relógio houve com exatamente N cronômetros ligados. */
export interface FatiaDeConcorrencia {
  /** Quantos blocos estavam rodando ao mesmo tempo: 1 = sozinho, 2 = dupla… */
  nivel: number;
  ms: number;
}

export interface Tempo {
  /** Tempo de relógio: cada minuto uma vez. */
  relogioMs: number;
  /** Parte de `relogioMs` reconstruída de registro antigo. */
  estimadoMs: number;
  /** Informado sem horário. FORA de `relogioMs`. */
  semHorarioMs: number;
  /** `relogioMs` repartido por quantos cronômetros corriam. */
  concorrencia: FatiaDeConcorrencia[];
}

/** Um pedaço de relógio em que o conjunto de blocos ligados não muda. */
interface Fatia {
  ms: number;
  ativos: ScheduleBlock[];
  /** A quem o pedaço pertence: quem estava ligado há mais tempo. */
  dono: ScheduleBlock;
}

function fatiar(blocos: ScheduleBlock[], agoraMs: number): Fatia[] {
  const marcas = blocos.flatMap((bloco) =>
    tempoDoBloco(bloco, agoraMs).trechos.flatMap((t) => [
      { ms: t.inicio, entra: true, bloco, inicio: t.inicio },
      { ms: t.fim, entra: false, bloco, inicio: t.inicio },
    ])
  );
  marcas.sort((a, b) => a.ms - b.ms);

  const ligados = new Map<string, { bloco: ScheduleBlock; inicio: number }>();
  const fatias: Fatia[] = [];
  let antes = 0;
  for (let i = 0; i < marcas.length; ) {
    const ms = marcas[i].ms;
    if (ligados.size > 0 && ms > antes) {
      const ordem = [...ligados.values()].sort((a, b) => a.inicio - b.inicio || (a.bloco.id < b.bloco.id ? -1 : 1));
      fatias.push({ ms: ms - antes, ativos: ordem.map((x) => x.bloco), dono: ordem[0].bloco });
    }
    // Saídas antes das entradas do mesmo instante: o fim não pertence ao trecho.
    let fim = i;
    while (fim < marcas.length && marcas[fim].ms === ms) fim++;
    const juntas = marcas.slice(i, fim);
    for (const m of juntas) if (!m.entra) ligados.delete(m.bloco.id);
    for (const m of juntas) if (m.entra) ligados.set(m.bloco.id, { bloco: m.bloco, inicio: m.inicio });
    i = fim;
    antes = ms;
  }
  return fatias;
}

const vazio = (): Tempo => ({ relogioMs: 0, estimadoMs: 0, semHorarioMs: 0, concorrencia: [] });

function somarFatia(t: Tempo, nivel: number, ms: number) {
  t.relogioMs += ms;
  const existente = t.concorrencia.find((f) => f.nivel === nivel);
  if (existente) existente.ms += ms;
  else t.concorrencia = [...t.concorrencia, { nivel, ms }].sort((a, b) => a.nivel - b.nivel);
}

const trabalho = (blocos: ScheduleBlock[]) => blocos.filter((b) => !b.isBreak);

/**
 * Os blocos que importam pra medir um período: os dele e os vizinhos que
 * correram ao mesmo tempo (23h40–00h20 de ontem com 00h00–00h30 de hoje).
 *
 * Só depende do quadro, não do relógio: calcule uma vez por mudança e redesenhe
 * os segundos em cima do resultado, que é pequeno.
 */
export function blocosDoPeriodo(schedule: ScheduleBlock[], de: string, ate: string): ScheduleBlock[] {
  const AGORA = Number.MAX_SAFE_INTEGER;
  const dentro = trabalho(schedule).filter((b) => b.date >= de && b.date <= ate);
  const trechos = dentro.flatMap((b) => tempoDoBloco(b, AGORA).trechos);
  if (trechos.length === 0) return dentro;
  const inicio = trechos.reduce((m, t) => Math.min(m, t.inicio), Infinity);
  const fim = trechos.reduce((m, t) => Math.max(m, t.fim), 0);
  const vizinhos = trabalho(schedule).filter(
    (b) => (b.date < de || b.date > ate) && tempoDoBloco(b, AGORA).trechos.some((t) => t.inicio < fim && t.fim > inicio)
  );
  return [...dentro, ...vizinhos];
}

/**
 * Tempo de um período, dia a dia, sem contar minuto repetido nem entre dias.
 *
 * O bloco pertence ao dia em que foi planejado. Um trecho que dois blocos de
 * dias diferentes dividem vai inteiro pro que começou antes: assim dia, semana
 * e mês fecham, e dois períodos vizinhos somados dão o período maior.
 */
export function tempoDoPeriodo(
  schedule: ScheduleBlock[],
  de: string,
  ate: string,
  agoraMs: number
): Tempo & { porDia: Map<string, Tempo> } {
  const blocos = blocosDoPeriodo(schedule, de, ate);
  const total = vazio();
  const porDia = new Map<string, Tempo>();
  const dia = (data: string) => porDia.get(data) ?? porDia.set(data, vazio()).get(data)!;
  const doPeriodo = (b: ScheduleBlock) => b.date >= de && b.date <= ate;

  for (const f of fatiar(blocos, agoraMs)) {
    if (!doPeriodo(f.dono)) continue;
    somarFatia(total, f.ativos.length, f.ms);
    somarFatia(dia(f.dono.date), f.ativos.length, f.ms);
  }
  for (const b of blocos.filter(doPeriodo)) {
    const t = tempoDoBloco(b, agoraMs);
    for (const alvo of [total, dia(b.date)]) {
      alvo.semHorarioMs += t.semHorarioMs;
      alvo.estimadoMs += t.estimadoMs;
    }
  }
  return { ...total, porDia };
}

/** Tempo de relógio de um conjunto fechado de blocos. Intervalo fica de fora. */
export function tempoDosBlocos(blocos: ScheduleBlock[], agoraMs: number): Tempo {
  const total = vazio();
  for (const f of fatiar(trabalho(blocos), agoraMs)) somarFatia(total, f.ativos.length, f.ms);
  for (const b of trabalho(blocos)) {
    const t = tempoDoBloco(b, agoraMs);
    total.semHorarioMs += t.semHorarioMs;
    total.estimadoMs += t.estimadoMs;
  }
  return total;
}

export interface ResumoDoDia extends Tempo {
  planejadoMs: number;
  intervaloMs: number;
  feitos: number;
  total: number;
}

/**
 * O dia em números, igual em toda tela que o mostra. `medir` são os blocos de
 * `blocosDoPeriodo`, separados pra não varrer o quadro inteiro a cada segundo.
 */
export function resumoDoDia(
  doDia: ScheduleBlock[],
  medir: ScheduleBlock[],
  date: string,
  agoraMs: number
): ResumoDoDia {
  const tempo = tempoDoPeriodo(medir, date, date, agoraMs);
  const totais = scheduleTotals(trabalho(doDia), agoraMs);
  return {
    relogioMs: tempo.relogioMs,
    estimadoMs: tempo.estimadoMs,
    semHorarioMs: tempo.semHorarioMs,
    concorrencia: tempo.concorrencia,
    planejadoMs: totais.plannedMs,
    intervaloMs: doDia.filter((b) => b.isBreak).reduce((soma, b) => soma + elapsedMs(b, agoraMs), 0),
    feitos: totais.doneCount,
    total: totais.total,
  };
}

export const wallClockMs = (blocos: ScheduleBlock[], agoraMs: number = Date.now()): number =>
  tempoDosBlocos(blocos, agoraMs).relogioMs;

export const tempoPorConcorrencia = (blocos: ScheduleBlock[], agoraMs: number = Date.now()): FatiaDeConcorrencia[] =>
  tempoDosBlocos(blocos, agoraMs).concorrencia;

/** Como falar de cada nível na tela. */
export function rotuloDeConcorrencia(nivel: number): string {
  if (nivel === 1) return "uma tarefa por vez";
  if (nivel === 2) return "duas ao mesmo tempo";
  if (nivel === 3) return "três ao mesmo tempo";
  return `${nivel} ao mesmo tempo`;
}

export interface TempoDeProjeto {
  topicId: string | null;
  /** Tempo de relógio DENTRO do projeto. Entre projetos, não some estas linhas. */
  relogioMs: number;
  semHorarioMs: number;
  /** Parte em que outro projeto corria junto. */
  compartilhadoMs: number;
}

export interface TempoDosProjetos {
  projetos: TempoDeProjeto[];
  /** Faixas que não se cruzam e somam o relógio do período: um projeto só, ou vários juntos. */
  exclusivoMs: Map<string | null, number>;
  compartilhadoMs: number;
}

/**
 * Onde o tempo do período foi parar, do projeto maior pro menor.
 *
 * Tarefa que aparece em projetos extras conta no principal, uma vez. Bloco sem
 * projeto entra como `null` em vez de sumir.
 */
export function tempoDosProjetos(schedule: ScheduleBlock[], de: string, ate: string, agoraMs: number): TempoDosProjetos {
  const blocos = blocosDoPeriodo(schedule, de, ate);
  const doPeriodo = (b: ScheduleBlock) => b.date >= de && b.date <= ate;
  const projetoDe = (b: ScheduleBlock) => b.topicId ?? null;

  const exclusivoMs = new Map<string | null, number>();
  const junto = new Map<string | null, number>();
  let compartilhadoMs = 0;
  for (const f of fatiar(blocos, agoraMs)) {
    const projetos = new Set(f.ativos.map(projetoDe));
    if (projetos.size > 1) {
      for (const p of new Set(f.ativos.filter(doPeriodo).map(projetoDe))) junto.set(p, (junto.get(p) ?? 0) + f.ms);
    }
    if (!doPeriodo(f.dono)) continue;
    if (projetos.size > 1) compartilhadoMs += f.ms;
    else exclusivoMs.set(projetoDe(f.dono), (exclusivoMs.get(projetoDe(f.dono)) ?? 0) + f.ms);
  }

  const projetos = [...new Set(blocos.filter(doPeriodo).map(projetoDe))].map((topicId): TempoDeProjeto => {
    const t = tempoDoPeriodo(blocos.filter((b) => projetoDe(b) === topicId), de, ate, agoraMs);
    return {
      topicId,
      relogioMs: t.relogioMs,
      semHorarioMs: t.semHorarioMs,
      compartilhadoMs: Math.min(t.relogioMs, junto.get(topicId) ?? 0),
    };
  });
  return {
    projetos: projetos
      .filter((p) => p.relogioMs + p.semHorarioMs > 0)
      .sort((a, b) => b.relogioMs + b.semHorarioMs - a.relogioMs - a.semHorarioMs),
    exclusivoMs,
    compartilhadoMs,
  };
}

/** Corrige o tempo gasto à mão, mantendo as sessões coerentes com o número novo. */
export function corrigirTempo(block: ScheduleBlock, ms: number): ScheduleBlock {
  const total = Math.max(0, Math.round(ms));
  const sessoes = normalizarSessoes(block.sessions ?? []).map((s) => ({
    inicio: Date.parse(s.start),
    fim: Date.parse(s.end),
  }));
  const cortadas = cortarNoFim(sessoes, total).map((t) => ({
    start: new Date(t.inicio).toISOString(),
    end: new Date(t.fim).toISOString(),
  }));
  return { ...block, accumulatedMs: total, sessions: cortadas.length > 0 ? cortadas : undefined };
}
