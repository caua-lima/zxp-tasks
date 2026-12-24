/**
 * A trilha do dia, em números. O desenho está em `components/altitude`; aqui só
 * se decide ONDE fica cada coisa, pra dar pra testar sem tela.
 *
 * Quem anda na trilha é bloco concluído, nunca o relógio: terminar em 12 minutos
 * um bloco de 40 avança a mesma etapa que gastar os 40.
 */
type Par = readonly [number, number];
export interface Ponto {
  x: number;
  y: number;
}

/** Cada par é uma fração [x, y] do retângulo da arte, com origem no alto à esquerda. */
const ROTA_AMPLA: readonly Par[] = [
  [0.37, 0.9], [0.519, 0.82], [0.639, 0.732], [0.566, 0.61],
  [0.752, 0.525], [0.716, 0.45], [0.821, 0.37], [0.85, 0.249],
];
const ROTA_COMPACTA: readonly Par[] = [
  [0.292, 0.9], [0.44, 0.825], [0.599, 0.749], [0.48, 0.632],
  [0.746, 0.535], [0.66, 0.44], [0.82, 0.35], [0.85, 0.249],
];

export const ARTE = {
  ampla: { largura: 780, altura: 160, rota: ROTA_AMPLA },
  compacta: { largura: 220, altura: 132, rota: ROTA_COMPACTA },
} as const;
export type Formato = keyof typeof ARTE;

/** Acima disto as marcas viram um borrão; a fração exata continua no texto. */
const MAXIMO_DE_MARCAS = 10;

interface Traco {
  pontos: Ponto[];
  /** Distância do início até cada ponto. */
  ate: number[];
  total: number;
}

function tracar(formato: Formato): Traco {
  const { largura, altura, rota } = ARTE[formato];
  const pontos = rota.map(([x, y]) => ({ x: x * largura, y: y * altura }));
  const ate = [0];
  for (let i = 1; i < pontos.length; i++) {
    ate.push(ate[i - 1] + Math.hypot(pontos[i].x - pontos[i - 1].x, pontos[i].y - pontos[i - 1].y));
  }
  return { pontos, ate, total: ate[ate.length - 1] };
}
const TRACOS: Record<Formato, Traco> = { ampla: tracar("ampla"), compacta: tracar("compacta") };

const entre0e1 = (n: number) => (n > 0 ? Math.min(1, n) : 0);

/** O ponto a uma fração do COMPRIMENTO da rota, e o índice do trecho em que ele cai. */
function localizar({ pontos, ate, total }: Traco, fracao: number): { ponto: Ponto; trecho: number } {
  const alvo = entre0e1(fracao) * total;
  let i = 1;
  while (i < pontos.length - 1 && ate[i] < alvo) i++;
  const t = (alvo - ate[i - 1]) / (ate[i] - ate[i - 1]);
  const [a, b] = [pontos[i - 1], pontos[i]];
  return { ponto: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, trecho: i };
}

export interface Percurso {
  vencido: Ponto[];
  restante: Ponto[];
  /** Fim do trecho iluminado e começo do pontilhado: os dois saem daqui. */
  atual: Ponto;
  cume: Ponto;
}

export function percorrer(formato: Formato, fracao: number): Percurso {
  const traco = TRACOS[formato];
  const { ponto, trecho } = localizar(traco, fracao);
  return {
    vencido: [...traco.pontos.slice(0, trecho), ponto],
    restante: [ponto, ...traco.pontos.slice(trecho)],
    atual: ponto,
    cume: traco.pontos[traco.pontos.length - 1],
  };
}

/** Uma marca por etapa entre a largada e o cume. */
export function marcas(formato: Formato, etapas: number): Ponto[] {
  if (!(etapas > 1) || etapas > MAXIMO_DE_MARCAS) return [];
  return Array.from({ length: etapas - 1 }, (_, i) => localizar(TRACOS[formato], (i + 1) / etapas).ponto);
}

/** `null` = nada pra percorrer: dia vazio, ou só com intervalo. Não é 0% nem 100%. */
export function fracaoDoDia({ feitos, total }: { feitos: number; total: number }): number | null {
  return total > 0 ? entre0e1(feitos / total) : null;
}

/** `deAntes`: blocos em aberto que vieram de outro dia e aparecem na mesma lista. */
export function textoDoProgresso({ feitos, total }: { feitos: number; total: number }, deAntes = 0): string {
  if (total <= 0) {
    if (deAntes <= 0) return "Nenhum bloco de trabalho";
    return deAntes === 1 ? "1 bloco de antes em aberto" : `${deAntes} blocos de antes em aberto`;
  }
  if (feitos >= total) return total === 1 ? "Bloco concluído" : "Todos os blocos concluídos";
  return `${feitos} de ${total} ${total === 1 ? "bloco concluído" : "blocos concluídos"}`;
}
