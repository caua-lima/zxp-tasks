/**
 * O que avisar sobre um marco ou uma contagem "desde", e com que texto. Só
 * decide: banco e envio são do `motor.ts`.
 *
 * Tudo sai de uma pergunta feita a cada poucos minutos, "o que venceu e ainda
 * não foi avisado?". Por isso cada aviso tem uma chave estável por ciclo.
 */
import { simboloDoMarco } from "./deteccao.ts";
import { DIA_MS, HORA_MS, diaLocalDe, diferencaDias, partesNoFuso } from "./datas.ts";
import { etapasDoAcompanhamento } from "./progressao.ts";
import { MarcoDef, preset } from "./habitos.ts";

/** Entre 1h e 7h ninguém é acordado: o que vencer espera as 7h. */
export const emSilencio = (hora: number): boolean => hora >= 1 && hora < 7;

/**
 * Vencido há mais tempo que isto é registrado sem tocar (marco antigo de quem
 * acabou de cadastrar). Cobre a madrugada inteira e ainda sobra a manhã.
 */
export const JANELA_ATRASO_MS = 12 * HORA_MS;

/** A partir daqui o marco é grande, e a véspera dele também merece aviso. */
const MARCO_GRANDE_MS = 7 * DIA_MS;
const VESPERA = { de: 18, ate: 22 };

export type MarcoDoAviso = {
  id: string;
  titulo: string;
  emoji: string;
  preset: string;
  cicloInicio: Date;
  melhorMs: number;
};

export type Aviso = {
  /** única dentro do ciclo: é o que impede avisar duas vezes */
  chave: string;
  titulo: string;
  corpo: string;
  /** registra sem tocar */
  mudo: boolean;
};

/** "firme" não diz de qual hábito se fala; os outros sufixos dizem. */
function nomeDoMarco(m: MarcoDoAviso, x: MarcoDef): string {
  // "7 dias sem roer, conforme seus registros": a ressalva fica na tela, não cabe no aviso.
  const nome = x.titulo.split(",")[0];
  return m.preset === "personalizado" ? `${m.titulo}: ${nome}` : nome;
}

/** "3 dias e 4 horas": curto o bastante para a tela bloqueada. */
export function tempoCurto(ms: number): string {
  const dias = Math.floor(ms / DIA_MS);
  const horas = Math.floor((ms % DIA_MS) / HORA_MS);
  const partes = [
    dias > 0 ? `${dias} ${dias === 1 ? "dia" : "dias"}` : "",
    horas > 0 && dias < 30 ? `${horas} ${horas === 1 ? "hora" : "horas"}` : "",
  ].filter(Boolean);
  return partes.join(" e ") || "menos de uma hora";
}

export function avisosDoMarco(
  m: MarcoDoAviso,
  enviados: ReadonlySet<string>,
  agora: Date,
  tz: string,
  /** números da pessoa ("R$ 40 economizados"), acrescentados ao marco batido */
  extras: string[] = []
): Aviso[] {
  const decorrido = agora.getTime() - m.cicloInicio.getTime();
  const hora = partesNoFuso(agora, tz).hora;
  if (decorrido < 0 || emSilencio(hora)) return [];

  const p = preset(m.preset);
  const simbolo = simboloDoMarco(m);
  const avisos: Aviso[] = [];

  // Só o mais recente toca; os que ficaram para trás são registrados em
  // silêncio, senão quem cadastra um hábito antigo leva uma rajada.
  const pendentes = p.marcos.filter((x) => x.ms <= decorrido && !enviados.has(x.chave));
  pendentes.forEach((x, i) => {
    const mudo = i < pendentes.length - 1 || decorrido - x.ms > JANELA_ATRASO_MS;
    avisos.push({
      chave: x.chave,
      titulo: `${simbolo} ${nomeDoMarco(m, x)}`,
      corpo: extras.length ? `${x.corpo}\n\n${extras.join(" · ")}` : x.corpo,
      mudo,
    });
  });

  // Recorde de menos de um dia não é recorde, é o começo de novo.
  if (m.melhorMs >= DIA_MS && decorrido > m.melhorMs && !enviados.has("recorde")) {
    avisos.push({
      chave: "recorde",
      titulo: `🏆 Recorde: ${m.titulo}`,
      corpo: `Sua melhor sequência era de ${tempoCurto(m.melhorMs)}. Você acabou de passar dela, e daqui pra frente cada hora é recorde novo.`,
      mudo: decorrido - m.melhorMs > JANELA_ATRASO_MS,
    });
  }

  const proximo = p.marcos.find((x) => x.ms > decorrido);
  if (proximo && proximo.ms >= MARCO_GRANDE_MS && hora >= VESPERA.de && hora < VESPERA.ate) {
    const chave = `vespera-${proximo.chave}`;
    const dia = diaLocalDe(m.cicloInicio.getTime() + proximo.ms, tz);
    if (diferencaDias(diaLocalDe(agora, tz), dia) === 1 && !enviados.has(chave)) {
      avisos.push({
        chave,
        titulo: `${simbolo} É amanhã: ${nomeDoMarco(m, proximo)}`,
        corpo: `Você está há ${tempoCurto(decorrido)} ${p.sufixo}. Falta só mais uma noite.`,
        mudo: false,
      });
    }
  }
  return avisos;
}

/* ----------------------------- hora difícil ------------------------------- */

const LARGURA_H = 2;
const MINIMO_DE_VEZES = 3;
const FATIA_MINIMA = 0.4;
const MEMORIA_MS = 120 * DIA_MS;

/**
 * Faixa de duas horas em que a pessoa mais recai, ou null se o histórico não
 * mostra nenhuma. Pouco registro ou recaída espalhada pelo dia não vira padrão:
 * avisar na hora errada é só barulho.
 */
export function horaDificil(recaidas: Date[], agora: Date, tz: string): { de: number; ate: number } | null {
  const horas = recaidas
    .filter((r) => r <= agora && agora.getTime() - r.getTime() <= MEMORIA_MS)
    .map((r) => partesNoFuso(r, tz).hora);
  let melhor = { de: 0, vezes: 0 };
  // Só começa numa hora em que já aconteceu: com tudo às 22h, a faixa é 22h–0h, e não 21h–23h.
  for (const de of [...new Set(horas)].sort((a, b) => a - b)) {
    const vezes = horas.filter((h) => (h - de + 24) % 24 < LARGURA_H).length;
    if (vezes > melhor.vezes) melhor = { de, vezes };
  }
  if (melhor.vezes < MINIMO_DE_VEZES || melhor.vezes / horas.length < FATIA_MINIMA) return null;
  return { de: melhor.de, ate: (melhor.de + LARGURA_H) % 24 };
}

/** Sai na meia hora que antecede a faixa: depois que ela começa, já é tarde. */
export function avisoDaHoraDificil(
  m: MarcoDoAviso,
  recaidas: Date[],
  agora: Date,
  tz: string
): Pick<Aviso, "titulo" | "corpo"> | null {
  const faixa = horaDificil(recaidas, agora, tz);
  if (!faixa) return null;
  const { hora, minuto } = partesNoFuso(agora, tz);
  const falta = (faixa.de * 60 - (hora * 60 + minuto) + 1440) % 1440;
  if (falta === 0 || falta > 30 || emSilencio(hora)) return null;
  const decorrido = agora.getTime() - m.cicloInicio.getTime();
  return {
    titulo: `${simboloDoMarco(m)} Daqui a pouco costuma apertar`,
    corpo: `Entre ${faixa.de}h e ${faixa.ate}h é quando mais acontece com você. São ${tempoCurto(decorrido)} ${preset(m.preset).sufixo}: já deixe as mãos ocupadas antes da vontade chegar.`,
  };
}

/* ---------------------------- contagem "desde" ---------------------------- */

export type DesdeDoAviso = { titulo: string; categoria: string; emoji: string; inicio: Date };

/**
 * Etapa que uma contagem "desde" completa HOJE no calendário da pessoa: uma
 * semana, um mês… e cada aniversário. Tratamento sai com texto neutro, sem
 * nome: aparece na tela bloqueada.
 */
export function avisoDoDesde(
  a: DesdeDoAviso,
  agora: Date,
  tz: string
): (Pick<Aviso, "chave" | "titulo" | "corpo"> & { neutro: boolean }) | null {
  const inicio = diaLocalDe(a.inicio, tz);
  const hoje = diaLocalDe(agora, tz);
  const dias = diferencaDias(inicio, hoje);
  const anos = Number(hoje.slice(0, 4)) - Number(inicio.slice(0, 4));

  let etapa: { chave: string; titulo: string } | undefined;
  if (anos >= 1 && inicio.slice(5) === hoje.slice(5)) {
    etapa = { chave: `${anos}a`, titulo: anos === 1 ? "1 ano" : `${anos} anos` };
  } else {
    etapa = etapasDoAcompanhamento().find((e) => {
      const alvo = e.limiar / DIA_MS;
      return alvo >= 7 && alvo < 365 && alvo === dias;
    });
  }
  if (!etapa) return null;

  if (a.categoria === "tratamento") {
    return { chave: `desde-${etapa.chave}`, titulo: "ZXP Tasks", corpo: `Uma contagem sua completou ${etapa.titulo}. Toque para ver.`, neutro: true };
  }
  return {
    chave: `desde-${etapa.chave}`,
    titulo: `${a.emoji} ${etapa.titulo}: ${a.titulo}`,
    corpo: `Hoje faz ${etapa.titulo} desde ${inicio.split("-").reverse().join("/")}. Olha o quanto já andou.`,
    neutro: false,
  };
}
