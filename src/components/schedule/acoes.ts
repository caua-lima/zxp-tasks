import { EXTEND_MINUTES, elapsedMs, isFinished, jaFoiRetomado } from "@/lib/schedule";
import { ScheduleBlock } from "@/lib/types";
import { ItemDeMenu } from "../ui/Menu";

/** O que dá pra fazer com um bloco. Destaque, fila, histórico e foco usam as mesmas. */
export interface AcoesDoBloco {
  iniciar: () => void;
  pausar: () => void;
  concluir: () => void;
  esticar: () => void;
  naoFiz: () => void;
  guardar: () => void;
  editar: () => void;
  remover: () => void;
  /** Só existe pra bloco ligado a uma tarefa de projeto. */
  verNoQuadro?: () => void;
}

/**
 * Compromisso programado fala de acontecer, não de fazer: antes do horário ele
 * "não vai acontecer"; depois, "não aconteceu".
 */
function rotuloNaoFeito(b: ScheduleBlock, inicioProgramadoMs: number | undefined, agoraMs: number) {
  if (!b.programacaoId) return "Não fiz";
  return inicioProgramadoMs !== undefined && agoraMs < inicioProgramadoMs ? "Não vai acontecer" : "Não aconteceu";
}

export const verboDoBloco = (b: ScheduleBlock) => (b.accumulatedMs > 0 ? "Continuar" : "Começar");

export function opcoesDoBloco(
  b: ScheduleBlock,
  a: AcoesDoBloco,
  {
    agoraMs,
    inicioProgramadoMs,
    todos,
    completo,
  }: {
    agoraMs: number;
    inicioProgramadoMs?: number;
    todos: ScheduleBlock[];
    /** Inclui o que na linha vira botão só quando há largura. */
    completo: boolean;
  }
): ItemDeMenu[] {
  const itens: (ItemDeMenu | false | undefined)[] = isFinished(b)
    ? [
        completo &&
          !jaFoiRetomado(todos, b) && {
            rotulo: b.parkedAt && !b.completedAt ? "Retomar" : "Reabrir e iniciar",
            icone: "reabrir",
            aoEscolher: a.iniciar,
          },
      ]
    : [
        completo && { rotulo: "Concluir", icone: "concluir", aoEscolher: a.concluir },
        completo &&
          !b.openEnded && { rotulo: `Somar ${EXTEND_MINUTES} min`, icone: "adicionar", aoEscolher: a.esticar },
        elapsedMs(b, agoraMs) > 0 &&
          !b.isBreak && {
            rotulo: "Pra depois",
            icone: "esperar",
            dica: "O tempo feito fica contado hoje",
            aoEscolher: a.guardar,
          },
        {
          rotulo: rotuloNaoFeito(b, inicioProgramadoMs, agoraMs),
          icone: "pular",
          dica: b.programacaoId ? "Encerra sem contar tempo" : "Encerra o bloco sem ter feito",
          aoEscolher: a.naoFiz,
        },
      ];
  itens.push(
    { rotulo: "Editar", icone: "editar", aoEscolher: a.editar },
    a.verNoQuadro && { rotulo: "Ver no projeto", icone: "projetos", aoEscolher: a.verNoQuadro },
    { rotulo: "Remover", icone: "excluir", perigo: true, aoEscolher: a.remover }
  );
  return itens.filter((i): i is ItemDeMenu => !!i);
}
