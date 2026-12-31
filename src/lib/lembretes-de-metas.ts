import { iconePara } from "@/mark/lib/deteccao";
import { FUSO_PADRAO, relogioNoFuso } from "./despertador";
import { AVISOS_DE_METAS_PADRAO, comUnidade, diaDentroDaMeta, progressoDaMeta } from "./metas";
import { metaConcluida, passoQueFalta, ritmoDaMeta } from "./metas-do-ano";
import { paraConcluir } from "./prazos";
import { minutosDoHorario } from "./programacao";
import { daysBetween } from "./date-utils";
import { Board, LembreteDeMeta, Meta, MetaDoAno, Task } from "./types";

/**
 * Lembretes das metas e das tarefas do dia: o que toca NESTE minuto.
 *
 * Mesmo trato do despertador: o servidor pergunta uma vez por minuto e nada é
 * guardado sobre o que já saiu. Por isso cada aviso tem um minuto exato.
 */
export interface AvisoDeMeta {
  tag: string;
  titulo: string;
  corpo: string;
  /** Tela que abre ao tocar. */
  url: string;
}

const METAS = "/?tela=metas";
const CRONOGRAMA = "/?tela=schedule";

const RESUMO = { diaDaSemana: 0, minutos: 19 * 60 };
const ATRASO = { minutos: 9 * 60 };
/** Mais que isso não cabe no aviso; o resto vira "e mais 2". */
const A_VISTA = 5;

const n = (v: number) => v.toLocaleString("pt-BR");
const diaDaSemana = (dia: string) => new Date(`${dia}T00:00:00`).getDay();

function emLinhas(linhas: string[]): string {
  const resto = linhas.length - A_VISTA;
  return [...linhas.slice(0, A_VISTA), ...(resto > 0 ? [`e mais ${resto}`] : [])].join("\n");
}

const tocaAgora = (l: LembreteDeMeta | undefined, dia: string, minutos: number) =>
  !!l && l.dias.includes(diaDaSemana(dia)) && minutosDoHorario(l.hora) === minutos;

/** Meta diária que ainda pede alguma coisa hoje. */
function pendenteHoje(m: Meta, hoje: string): number {
  if (m.archivedAt || !diaDentroDaMeta(m, hoje)) return 0;
  return Math.max(0, m.dailyTarget - (m.registros[hoje] ?? 0));
}

const oQueFalta = (m: Meta, falta: number) => `${falta === 1 ? "falta" : "faltam"} ${comUnidade(falta, m.unit)}`;

function lembreteDoDia(m: Meta, falta: number, hoje: string): AvisoDeMeta {
  const p = progressoDaMeta(m, hoje);
  return {
    url: METAS,
    tag: `zxp-meta-${m.id}-${hoje}`,
    titulo: `${iconePara(m.title)} ${m.title}: ${oQueFalta(m, falta)} hoje`,
    corpo:
      p.sequencia > 1
        ? `Você vem de ${p.sequencia} dias seguidos. Hoje é mais um.`
        : `Dia ${p.diaAtual} de ${m.days}. Um pouco já conta.`,
  };
}

function lembreteDoAno(m: MetaDoAno, hoje: string): AvisoDeMeta {
  return {
    url: METAS,
    tag: `zxp-meta-${m.id}-${hoje}`,
    titulo: `${iconePara(m.title)} ${m.title}`,
    corpo: m.alvo === 1 ? "Ainda não foi feita. Que tal um passo hoje?" : `Você está em ${n(m.feito)} de ${n(m.alvo)}. Hora de avançar mais um pouco.`,
  };
}

function resumoDaSemana(metas: MetaDoAno[], hoje: string): AvisoDeMeta | null {
  const ano = Number(hoje.slice(0, 4));
  const doAno = metas.filter((m) => m.ano === ano);
  const tag = `zxp-metas-semana-${hoje}`;
  if (doAno.length === 0) {
    // Dezembro de quem já escreveu as do ano que vem.
    const proximas = hoje.slice(5, 7) === "12" ? metas.filter((m) => m.ano === ano + 1) : [];
    if (proximas.length === 0) return null;
    const faltam = daysBetween(hoje, `${ano + 1}-01-01`);
    return {
      url: METAS,
      tag,
      titulo: `🎯 ${faltam === 1 ? "Falta 1 dia" : `Faltam ${faltam} dias`} para ${ano + 1}`,
      corpo: emLinhas(proximas.map((m) => `${iconePara(m.title)} ${m.title}`)),
    };
  }
  const feitas = doAno.filter(metaConcluida).length;
  // O que falta vem primeiro: é o que cabe no aviso e o que pede atenção.
  const ordem = [...doAno].sort((a, b) => Number(metaConcluida(a)) - Number(metaConcluida(b)));
  return {
    url: METAS,
    tag,
    titulo: feitas === doAno.length ? `🏆 Metas ${ano}: todas concluídas` : `🎯 Metas ${ano}: ${feitas} de ${doAno.length} concluídas`,
    corpo: emLinhas(
      ordem.map((m) => {
        const onde = metaConcluida(m) ? "concluída" : m.alvo === 1 ? "ainda não feita" : `${n(m.feito)} de ${n(m.alvo)}`;
        return `${iconePara(m.title)} ${m.title}: ${onde}${ritmoDaMeta(m, hoje)?.atrasada ? ", para trás" : ""}`;
      })
    ),
  };
}

function avisoDeAtraso(metas: MetaDoAno[], hoje: string): AvisoDeMeta | null {
  const atrasadas = metas.flatMap((m) => {
    const r = ritmoDaMeta(m, hoje);
    return r?.atrasada ? [{ m, r }] : [];
  });
  if (atrasadas.length === 0) return null;
  const tag = `zxp-metas-atraso-${hoje}`;
  if (atrasadas.length === 1) {
    const [{ m, r }] = atrasadas;
    const passo = passoQueFalta(m, r);
    return {
      url: METAS,
      tag,
      titulo: `${iconePara(m.title)} ${m.title}: dá tempo de alcançar`,
      corpo: passo
        ? `No ritmo do ano já seriam ${n(r.esperado)}, e você está em ${n(m.feito)}. Com ${passo} você chega.`
        : `Ainda não foi feita, e faltam ${r.diasRestantes} dias para o ano acabar.`,
    };
  }
  return {
    url: METAS,
    tag,
    titulo: `⏳ ${atrasadas.length} metas ficaram para trás`,
    corpo: emLinhas(
      atrasadas.map(({ m, r }) => `${iconePara(m.title)} ${m.title}: ${passoQueFalta(m, r) || "ainda não feita"}`)
    ),
  };
}

const quantas = (v: number, uma: string, varias: string) => `${v} ${v === 1 ? uma : varias}`;

/** De manhã: o que precisa ser concluído hoje, com o que ficou de antes na frente. */
function tarefasDaManha(atrasadas: Task[], doDia: Task[], hoje: string): AvisoDeMeta | null {
  const todas = [...atrasadas, ...doDia];
  if (todas.length === 0) return null;
  const base = { url: CRONOGRAMA, tag: `zxp-tarefas-${hoje}` };
  if (todas.length === 1) {
    return { ...base, titulo: `📋 Para concluir hoje: ${todas[0].title}`, corpo: atrasadas.length ? "Está atrasada. É só ela hoje." : "É a única tarefa com prazo hoje." };
  }
  return {
    ...base,
    titulo: `📋 ${todas.length} tarefas para concluir hoje`,
    corpo: emLinhas([...atrasadas.map((t) => `${t.title} (atrasada)`), ...doDia.map((t) => t.title)]),
  };
}

/** À noite: metas e tarefas de hoje num aviso só. As atrasadas já foram ditas de manhã. */
function faltaDaNoite(pendentes: { m: Meta; falta: number }[], tarefas: Task[], hoje: string): AvisoDeMeta | null {
  const total = pendentes.length + tarefas.length;
  if (total === 0) return null;
  if (tarefas.length === 0 && pendentes.length === 1) return lembreteDoDia(pendentes[0].m, pendentes[0].falta, hoje);
  const base = { url: tarefas.length > 0 ? CRONOGRAMA : METAS, tag: `zxp-metas-faltam-${hoje}` };
  if (total === 1) return { ...base, titulo: `📋 Falta hoje: ${tarefas[0].title}`, corpo: "É a última tarefa do dia. Dá pra concluir ou passar pra amanhã." };
  const oQue = [
    tarefas.length > 0 && quantas(tarefas.length, "tarefa", "tarefas"),
    pendentes.length > 0 && quantas(pendentes.length, "meta", "metas"),
  ].filter(Boolean);
  return {
    ...base,
    titulo: `${tarefas.length > 0 ? "📋" : "🎯"} Faltam ${oQue.join(" e ")} hoje`,
    corpo: emLinhas([
      ...tarefas.map((t) => t.title),
      ...pendentes.map(({ m, falta }) => `${iconePara(m.title)} ${m.title}: ${oQueFalta(m, falta)}`),
    ]),
  };
}

export function avisosDeMetasDoMinuto(board: Board, agora: Date): AvisoDeMeta[] {
  const { tarefas, faltam, semana, atraso, fuso } = { ...AVISOS_DE_METAS_PADRAO, ...board.settings?.avisosDeMetas };
  let relogio: { dia: string; minutos: number };
  try {
    relogio = relogioNoFuso(agora, fuso ?? FUSO_PADRAO);
  } catch {
    relogio = relogioNoFuso(agora, FUSO_PADRAO);
  }
  const { dia, minutos } = relogio;
  const metasDoAno = board.metasDoAno ?? [];
  const avisos: AvisoDeMeta[] = [];

  const pendentes = (board.metas ?? []).map((m) => ({ m, falta: pendenteHoje(m, dia) })).filter((x) => x.falta > 0);
  const prazos = paraConcluir(board, dia, dia);
  const horaDoGeral = faltam !== null && minutosDoHorario(faltam) === minutos;
  // Na hora do aviso geral, a meta já está nele: não toca duas vezes.
  if (!horaDoGeral) {
    for (const { m, falta } of pendentes) {
      if (tocaAgora(m.lembrete, dia, minutos)) avisos.push(lembreteDoDia(m, falta, dia));
    }
  } else {
    const falta = faltaDaNoite(pendentes, prazos.doDia, dia);
    if (falta) avisos.push(falta);
  }
  if (tarefas !== null && minutosDoHorario(tarefas) === minutos) {
    const manha = tarefasDaManha(prazos.atrasadas, prazos.doDia, dia);
    if (manha) avisos.push(manha);
  }

  for (const m of metasDoAno) {
    if (!metaConcluida(m) && m.ano >= Number(dia.slice(0, 4)) && tocaAgora(m.lembrete, dia, minutos)) {
      avisos.push(lembreteDoAno(m, dia));
    }
  }
  if (semana && diaDaSemana(dia) === RESUMO.diaDaSemana && minutos === RESUMO.minutos) {
    const r = resumoDaSemana(metasDoAno, dia);
    if (r) avisos.push(r);
  }
  if (atraso && dia.endsWith("-01") && minutos === ATRASO.minutos) {
    const a = avisoDeAtraso(metasDoAno, dia);
    if (a) avisos.push(a);
  }
  return avisos;
}
