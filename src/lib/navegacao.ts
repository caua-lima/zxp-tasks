import type { NomeDoIcone } from "@/components/ui/Icone";

export type ViewKey =
  | "schedule"
  | "goals"
  | "metas"
  | "report"
  | "today"
  | "mindmap"
  | "review"
  | "acessos"
  | "project";

export interface Destino {
  view: Exclude<ViewKey, "project">;
  rotulo: string;
  /** Pra barra do celular, onde o nome inteiro não cabe. */
  curto?: string;
  icone: NomeDoIcone;
  /** Tecla depois do G. A primeira é a anunciada; as outras continuam valendo. */
  teclas?: string[];
}

/**
 * Os destinos do app, num lugar só. Menu, barra do celular, paleta, ajuda e
 * atalhos leem daqui: quando cada um tinha a própria lista, a paleta anunciava
 * G P e o teclado só atendia G O.
 */
export const PRINCIPAIS: Destino[] = [
  { view: "schedule", rotulo: "Cronograma", curto: "Agenda", icone: "cronograma", teclas: ["c"] },
  { view: "today", rotulo: "Hoje", icone: "hoje", teclas: ["h"] },
  { view: "goals", rotulo: "Projetos", icone: "projetos", teclas: ["p", "o"] },
  { view: "metas", rotulo: "Metas", icone: "metas" },
];
export const ANALISE: Destino[] = [
  { view: "report", rotulo: "Relatório", icone: "relatorio", teclas: ["l"] },
  { view: "review", rotulo: "Revisão semanal", icone: "revisao", teclas: ["r"] },
  { view: "mindmap", rotulo: "Mapa mental", icone: "mapa", teclas: ["m"] },
];
export const ACESSOS: Destino = { view: "acessos", rotulo: "Gerenciar acessos", icone: "acessos" };

/** Telas com endereço próprio (vieram do ZXP Mark). */
export const PESSOAL: { href: string; rotulo: string; icone: NomeDoIcone }[] = [
  { href: "/marcos", rotulo: "Marcos", icone: "marcos" },
  { href: "/contagem", rotulo: "Contagem", icone: "contagem" },
  { href: "/sono", rotulo: "Sono", icone: "sono" },
  { href: "/ajuda", rotulo: "Ajuda", icone: "ajuda" },
];

export const DESTINOS: Destino[] = [...PRINCIPAIS, ...ANALISE, ACESSOS];

export const nomeDaTela = (view: ViewKey): string =>
  DESTINOS.find((d) => d.view === view)?.rotulo ?? "Projeto";

/** Projeto aberto continua sendo "Projetos" no menu. */
export const telaDoMenu = (view: ViewKey | null): ViewKey | null => (view === "project" ? "goals" : view);

// ── Atalhos ──────────────────────────────────────────────────────────────

export type Acao = "buscar" | "nova" | "editar" | "concluir" | "ajuda" | { ir: Destino["view"] };

const DIRETOS: { tecla: string; acao: Exclude<Acao, object>; descricao: string }[] = [
  { tecla: "/", acao: "buscar", descricao: "Buscar tarefa ou comando" },
  { tecla: "n", acao: "nova", descricao: "Nova tarefa" },
  { tecla: "e", acao: "editar", descricao: "Editar a última tarefa aberta" },
  { tecla: "d", acao: "concluir", descricao: "Concluir a última tarefa aberta" },
  { tecla: "?", acao: "ajuda", descricao: "Mostrar esta ajuda" },
];

/** "G P", como aparece na paleta e na ajuda. */
export const teclaDoDestino = (d: Destino): string | undefined =>
  d.teclas?.[0] && `G ${d.teclas[0].toUpperCase()}`;

export const LISTA_DE_ATALHOS: { teclas: string; descricao: string }[] = [
  { teclas: "Ctrl/Cmd + K", descricao: "Buscar ou executar, de qualquer lugar" },
  ...DIRETOS.map((a) => ({ teclas: a.tecla.toUpperCase(), descricao: a.descricao })),
  ...DESTINOS.filter((d) => d.teclas).map((d) => ({
    teclas: teclaDoDestino(d)!.replace(" ", " depois "),
    descricao: `Ir para ${d.rotulo}`,
  })),
  { teclas: "Esc", descricao: "Fechar o que está por cima" },
];

/** Quanto o G espera pela segunda tecla. */
export const PREFIXO_VALE_MS = 1500;

export interface Tecla {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** Montando um caractere (acento, IME): a tecla ainda não é a tecla. */
  isComposing?: boolean;
}

/**
 * O que uma tecla faz agora. `prefixoMs` é quando o G foi apertado (`null` se
 * não foi), e volta atualizado pra próxima tecla.
 */
export function lerTecla(
  t: Tecla,
  ctx: { digitando: boolean; camadaAberta: boolean; prefixoMs: number | null; agoraMs: number }
): { acao: Acao | null; prefixoMs: number | null } {
  const nada = { acao: null, prefixoMs: null };
  if (ctx.camadaAberta || t.isComposing) return nada;
  const key = t.key.toLowerCase();
  if ((t.ctrlKey || t.metaKey) && key === "k") return { acao: "buscar", prefixoMs: null };
  if (ctx.digitando || t.ctrlKey || t.metaKey || t.altKey) return nada;
  if (key === "shift") return { acao: null, prefixoMs: ctx.prefixoMs };

  if (ctx.prefixoMs !== null && ctx.agoraMs - ctx.prefixoMs <= PREFIXO_VALE_MS) {
    const destino = DESTINOS.find((d) => d.teclas?.includes(key));
    if (destino) return { acao: { ir: destino.view }, prefixoMs: null };
  }
  if (key === "g") return { acao: null, prefixoMs: ctx.agoraMs };
  return { acao: DIRETOS.find((a) => a.tecla === key)?.acao ?? null, prefixoMs: null };
}
