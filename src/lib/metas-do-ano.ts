import { daysBetween, localDayOf } from "./date-utils";
import { comLembrete } from "./metas";
import { LembreteDeMeta, MetaDoAno } from "./types";

/**
 * Metas do ano: "Ler 4 livros em 2027". Um número pra alcançar até dezembro, no
 * ritmo que der. O que se faz todo dia, com sequência, é `metas.ts`.
 *
 * Tudo puro: ano e instante vêm de fora.
 */
export interface NovaMetaDoAnoInput {
  title: string;
  ano: number;
  /** Até quanto contar. 1 = só marcar como feita. */
  alvo: number;
}

const inteiro = (n: number, minimo: number) => (Number.isFinite(n) ? Math.max(minimo, Math.round(n)) : minimo);

/**
 * O número que a pessoa escreveu na própria meta: 4 em "Ler 4 livros", 10000 em
 * "Juntar R$ 10.000". O ano e a hora do relógio não são quantidade ("Viajar em
 * 2027", "Acordar às 6h"). `null` = nenhum, e a meta é de marcar.
 */
export function numeroDaMeta(texto: string, ano: number): number | null {
  for (const [achado] of texto.matchAll(/(?:às\s+)?\d+(?:[.:,]\d+)*/gi)) {
    if (/[:à]/i.test(achado)) continue;
    // Ponto de milhar sai; vírgula é centavo, e meta conta em inteiros.
    const n = parseInt(achado.replace(/\.(?=\d{3}(?:\D|$))/g, ""), 10);
    if (n > 0 && n !== ano) return n;
  }
  return null;
}

export function novaMetaDoAno(input: NovaMetaDoAnoInput, id: string, nowIso: string): MetaDoAno {
  return {
    id,
    title: input.title.trim(),
    ano: input.ano,
    alvo: inteiro(input.alvo, 1),
    feito: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export type MudancaDaMetaDoAno = Partial<Pick<MetaDoAno, "title" | "alvo" | "feito">> & {
  /** null tira o lembrete */
  lembrete?: LembreteDeMeta | null;
};

/** Nome vazio não apaga o que estava; o feito pode passar do alvo, mas nunca é negativo. */
export function mudarMetaDoAno(meta: MetaDoAno, m: MudancaDaMetaDoAno, nowIso: string): MetaDoAno {
  const proxima = {
    ...(m.lembrete === undefined ? meta : comLembrete(meta, m.lembrete)),
    title: m.title?.trim() || meta.title,
    alvo: m.alvo === undefined ? meta.alvo : inteiro(m.alvo, 1),
    feito: m.feito === undefined ? meta.feito : inteiro(m.feito, 0),
  };
  const igual =
    proxima.title === meta.title &&
    proxima.alvo === meta.alvo &&
    proxima.feito === meta.feito &&
    proxima.lembrete === meta.lembrete;
  return igual ? meta : { ...proxima, updatedAt: nowIso };
}

export const metaConcluida = (m: MetaDoAno): boolean => m.feito >= m.alvo;

export const percentualDaMeta = (m: MetaDoAno): number => Math.min(100, Math.floor((m.feito / m.alvo) * 100));

/**
 * O ano que a tela abre. É o corrente, menos no fim do ano de quem ainda não tem
 * meta nele: em novembro e dezembro o assunto já é o próximo.
 */
export function anoPadrao(metas: MetaDoAno[], hoje: string): number {
  const [ano, mes] = hoje.split("-").map(Number);
  return mes >= 11 && !metas.some((m) => m.ano === ano) ? ano + 1 : ano;
}

/** Os anos pra escolher: os que têm meta, o corrente e, no fim do ano, o que vem. */
export function anosDasMetas(metas: MetaDoAno[], hoje: string): number[] {
  const [ano, mes] = hoje.split("-").map(Number);
  const anos = new Set([...metas.map((m) => m.ano), anoPadrao(metas, hoje)]);
  if (mes >= 11) anos.add(ano + 1);
  return [...anos].sort((a, b) => a - b);
}

export interface Ritmo {
  /** Quanto já daria pra ter feito, indo no mesmo passo até dezembro. */
  esperado: number;
  atrasada: boolean;
  /** Dias que ainda restam no ano, contando hoje. */
  diasRestantes: number;
}

/**
 * Como a meta está em relação ao calendário. Conta de quando ela foi criada:
 * "Ler 4 livros" escrita em julho não nasce devendo dois. Meta de só marcar não
 * tem passo; ela pesa a partir de outubro.
 *
 * `null` fora do ano dela, ou se já está concluída: não há ritmo a cobrar.
 */
export function ritmoDaMeta(m: MetaDoAno, hoje: string): Ritmo | null {
  if (metaConcluida(m) || Number(hoje.slice(0, 4)) !== m.ano) return null;
  const criada = localDayOf(m.createdAt);
  const inicio = criada > `${m.ano}-01-01` ? criada : `${m.ano}-01-01`;
  const virada = `${m.ano + 1}-01-01`;
  const passou = Math.max(0, daysBetween(inicio, hoje)) / Math.max(1, daysBetween(inicio, virada));
  const esperado = m.alvo === 1 ? (hoje >= `${m.ano}-10-01` ? 1 : 0) : Math.floor(m.alvo * passou);
  return { esperado, atrasada: m.feito < esperado, diasRestantes: daysBetween(hoje, virada) };
}

/** O passo pra ainda chegar: "2 por mês", "1 a cada 6 semanas". Vazio pra meta de marcar. */
export function passoQueFalta(m: MetaDoAno, r: Ritmo): string {
  const falta = m.alvo - m.feito;
  if (m.alvo === 1 || falta <= 0) return "";
  // No fim do ano, "45 por mês" seria só uma conta: o que resta é menos de um mês.
  if (r.diasRestantes < 30) return `${falta.toLocaleString("pt-BR")} em ${r.diasRestantes} ${r.diasRestantes === 1 ? "dia" : "dias"}`;
  const porMes = falta / (r.diasRestantes / 30);
  if (porMes >= 1) return `${Math.ceil(porMes).toLocaleString("pt-BR")} por mês`;
  const semanas = Math.max(1, Math.floor(r.diasRestantes / 7 / falta));
  return semanas === 1 ? "1 por semana" : `1 a cada ${semanas} semanas`;
}
