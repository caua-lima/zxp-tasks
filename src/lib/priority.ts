import { TaskEnergy, TaskPriority } from "./types";

export const PRIORITY_ORDER: TaskPriority[] = ["critical", "high", "medium", "low"];

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  critical: "Crítica",
  high: "Alta",
  medium: "Média",
  low: "Baixa",
};

/**
 * Só o que pede atenção tem cor: vermelho = risco, âmbar = atenção. Média e
 * baixa são neutras, porque a cor de ação na prioridade comum fazia toda tarefa
 * parecer selecionada. O ícone acompanha: cor sozinha não pode ser o único sinal.
 *
 * Espelham os tokens de `globals.css` em hexadecimal porque são usadas em
 * `style` inline e como base das versões translúcidas — `var(--x)` não
 * serve de origem pra calcular uma transparência.
 */
export const PRIORITY_COLOR: Record<TaskPriority, string> = {
  critical: "#FF8995",
  high: "#FFC27A",
  medium: "#ABBED7",
  low: "#8BA2C0",
};

/**
 * Fundo suave de cada prioridade.
 *
 * Existe como mapa próprio porque antes o código concatenava alfa no hex
 * (`${cor}1f`) — um truque que quebra em silêncio no dia em que a cor virar
 * `rgb()`, `var()` ou um hex de 4 dígitos.
 */
export const PRIORITY_TINT: Record<TaskPriority, string> = {
  critical: "rgba(255, 137, 149, 0.14)",
  high: "rgba(255, 194, 122, 0.14)",
  medium: "rgba(171, 190, 215, 0.12)",
  low: "rgba(139, 162, 192, 0.10)",
};

export const PRIORITY_ICON: Record<TaskPriority, string> = {
  critical: "▲▲",
  high: "▲",
  medium: "■",
  low: "▽",
};

export const ENERGY_LABEL: Record<TaskEnergy, string> = {
  deep: "Profunda",
  normal: "Normal",
  quick: "Rápida",
};

export const ENERGY_ORDER: TaskEnergy[] = ["deep", "normal", "quick"];

export const ESTIMATE_PRESETS = [5, 15, 30, 60, 120];

export function formatEstimate(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = minutes / 60;
  return Number.isInteger(h) ? `${h} h` : `${h.toFixed(1)} h`;
}
