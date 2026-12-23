"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/Toast";
import { AvisoDeExecucao, avisosDeExecucao, chaveDaExecucao, mudancasDeAviso } from "@/lib/avisos";
import {
  agendarFim,
  avisarInicio,
  cancelarFim,
  EstadoNotificacao,
  etiquetaDoBloco,
  limparAvisoDoBloco,
  limparAvisosParados,
  pedirPermissao,
  permissaoAtual,
  textoDoInicio,
} from "@/lib/notifications";
import { avisarOutrosAparelhos } from "@/lib/push";
import { isRunning } from "@/lib/schedule";
import { Alvo, emCursoAlemDe, execucaoDaTarefa, MotivoDaRecusa, ResultadoDoInicio } from "@/lib/task-execution";
import { ScheduleBlock, TaskStatus } from "@/lib/types";
import { topicKind } from "@/lib/wishlist";
import { useApp } from "./AppContext";

/**
 * Os gestos de cronômetro que qualquer tela usa, com o que os cerca: perguntar
 * antes de pausar outra tarefa, dizer o que aconteceu, oferecer desfazer e
 * cuidar dos avisos. As regras em si são de `task-execution.ts`.
 */
interface ExecucaoContextValue {
  /** Começa, continua, retoma ou reabre. `depois` só roda se começou mesmo. */
  iniciar: (alvo: Alvo, depois?: (r: ResultadoDoInicio) => void) => void;
  pausar: (blocoId: string) => void;
  /**
   * Conclui tarefa e bloco juntos. O aviso oferece "Desfazer" (volta ao que era
   * antes, contando ou não) e "Reabrir e iniciar" (sempre volta a contar agora).
   */
  concluir: (alvo: Alvo, aoReabrir?: (r: ResultadoDoInicio) => void) => void;
  /** Troca de coluna. Sair de Feito pra Fazendo volta a contar. */
  mudarColuna: (taskId: string, status: TaskStatus, depois?: () => void) => void;
  mudarSimultaneo: (ligado: boolean) => void;
}

const ExecucaoContext = createContext<ExecucaoContextValue | null>(null);

const RECUSA: Record<MotivoDaRecusa, string> = {
  "nao-encontrado": "Não achei mais essa tarefa. Ela pode ter sido apagada em outro aparelho.",
  "tarefa-indisponivel": "Essa tarefa está arquivada ou na lixeira. Restaure antes de iniciar.",
  "lista-de-desejos": "Item de compra não usa cronômetro.",
};

type Pergunta =
  | { tipo: "simultaneo"; alvo: Alvo; titulo: string; correndo: ScheduleBlock[]; depois?: (r: ResultadoDoInicio) => void }
  | { tipo: "qual-continua"; correndo: ScheduleBlock[] };

export function ExecucaoProvider({ children }: { children: React.ReactNode }) {
  const {
    board,
    ready,
    iniciar: iniciarNoQuadro,
    pauseTimer,
    finishBlock,
    setTaskStatus,
    setParallelTimers,
    fotografarExecucao,
    desfazerExecucao,
  } = useApp();
  const { showToast } = useToast();
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);
  const { anunciar } = useAvisosDoCronometro(board.schedule, ready);

  const comecar = useCallback(
    (alvo: Alvo, rodarJunto: boolean, depois?: (r: ResultadoDoInicio) => void) => {
      const r = iniciarNoQuadro(alvo, { rodarJunto });
      if (r.motivo) return showToast(RECUSA[r.motivo]);
      const bloco = r.board.schedule.find((b) => b.id === r.blocoId);
      if (bloco?.startedAt && !r.jaCorria) anunciar(chaveDaExecucao(bloco.id, bloco.startedAt));
      depois?.(r);
    },
    [anunciar, iniciarNoQuadro, showToast]
  );

  const iniciar = useCallback(
    (alvo: Alvo, depois?: (r: ResultadoDoInicio) => void) => {
      const bloco = board.schedule.find((b) => b.id === alvo.blocoId);
      const taskId = alvo.taskId ?? bloco?.taskId;
      const jaCorre = taskId ? execucaoDaTarefa(board.schedule, taskId) : bloco && isRunning(bloco);
      // Voltar do intervalo encerra o intervalo; não há o que perguntar.
      const correndo = emCursoAlemDe(board, { blocoId: alvo.blocoId, taskId }).filter((b) => !b.isBreak);
      if (jaCorre || board.settings.parallelTimers || correndo.length === 0) {
        return comecar(alvo, false, depois);
      }
      const titulo = board.tasks.find((t) => t.id === taskId)?.title ?? bloco?.title ?? "esta tarefa";
      setPergunta({ tipo: "simultaneo", alvo, titulo, correndo, depois });
    },
    [board, comecar]
  );

  // O aviso fica na tela por segundos: reabrir tem que olhar o quadro da hora do
  // toque, e não o de quando a tarefa foi concluída.
  const iniciarAgora = useRef(iniciar);
  useEffect(() => {
    iniciarAgora.current = iniciar;
  });

  const concluir = useCallback(
    (alvo: Alvo, aoReabrir?: (r: ResultadoDoInicio) => void) => {
      const taskId = alvo.taskId ?? board.schedule.find((b) => b.id === alvo.blocoId)?.taskId;
      const task = board.tasks.find((t) => t.id === taskId);
      const foto = fotografarExecucao(alvo);
      if (alvo.taskId !== undefined) setTaskStatus(alvo.taskId, "done");
      else finishBlock(alvo.blocoId);
      const compra = !!task && topicKind(board.topics.find((t) => t.id === task.topicId)) === "wishlist";
      const intervalo = !task && board.schedule.some((b) => b.id === alvo.blocoId && b.isBreak);
      showToast(
        compra ? "Comprado!" : task ? "Tarefa concluída." : intervalo ? "Intervalo encerrado." : "Bloco concluído.",
        () => desfazerExecucao(foto),
        compra || intervalo
          ? undefined
          : { rotulo: "Reabrir e iniciar", fazer: () => iniciarAgora.current(alvo, aoReabrir) }
      );
    },
    [board, desfazerExecucao, finishBlock, fotografarExecucao, setTaskStatus, showToast]
  );

  const mudarColuna = useCallback(
    (taskId: string, status: TaskStatus, depois?: () => void) => {
      const task = board.tasks.find((t) => t.id === taskId);
      if (!task || task.status === status) return;
      const compra = topicKind(board.topics.find((t) => t.id === task.topicId)) === "wishlist";
      if (status === "done") concluir({ taskId });
      else if (status === "doing" && task.status === "done" && !compra) return iniciar({ taskId }, depois);
      else setTaskStatus(taskId, status);
      depois?.();
    },
    [board, concluir, iniciar, setTaskStatus]
  );

  const mudarSimultaneo = useCallback(
    (ligado: boolean) => {
      const correndo = board.schedule.filter(isRunning);
      if (!ligado && correndo.length > 1) setPergunta({ tipo: "qual-continua", correndo });
      else setParallelTimers(ligado);
    },
    [board.schedule, setParallelTimers]
  );

  const value = useMemo(
    () => ({ iniciar, pausar: pauseTimer, concluir, mudarColuna, mudarSimultaneo }),
    [iniciar, pauseTimer, concluir, mudarColuna, mudarSimultaneo]
  );

  const fechar = () => setPergunta(null);
  return (
    <ExecucaoContext.Provider value={value}>
      {children}
      {pergunta?.tipo === "simultaneo" && (
        <Modal title="Já tem uma tarefa contando" onClose={fechar}>
          <p className="text-sm leading-relaxed text-[var(--foreground)]">
            {pergunta.correndo.map((b) => `“${b.title}”`).join(", ")}{" "}
            {pergunta.correndo.length > 1 ? "estão" : "está"} com o cronômetro ligado. Como você quer começar “
            {pergunta.titulo}”?
          </p>
          <div className="mt-4 grid gap-2">
            <BotaoDeEscolha
              principal
              titulo="Rodar as duas"
              detalhe="Nada é pausado. No total do dia, o tempo simultâneo conta uma vez."
              onClick={() => {
                fechar();
                comecar(pergunta.alvo, true, pergunta.depois);
              }}
            />
            <BotaoDeEscolha
              titulo="Trocar de tarefa"
              detalhe={`Pausa ${pergunta.correndo.map((b) => `“${b.title}”`).join(", ")} e guarda o tempo feito.`}
              onClick={() => {
                fechar();
                comecar(pergunta.alvo, false, pergunta.depois);
              }}
            />
          </div>
        </Modal>
      )}
      {pergunta?.tipo === "qual-continua" && (
        <Modal title="Qual delas continua?" onClose={fechar}>
          <p className="text-sm leading-relaxed text-[var(--foreground)]">
            Um cronômetro por vez: a escolhida segue contando e as outras ficam pausadas, com o tempo guardado.
          </p>
          <div className="mt-4 grid gap-2">
            {pergunta.correndo.map((b) => (
              <BotaoDeEscolha
                key={b.id}
                titulo={b.title}
                onClick={() => {
                  fechar();
                  setParallelTimers(false, b.id);
                }}
              />
            ))}
          </div>
        </Modal>
      )}
    </ExecucaoContext.Provider>
  );
}

function BotaoDeEscolha({
  titulo,
  detalhe,
  principal,
  onClick,
}: {
  titulo: string;
  detalhe?: string;
  principal?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[52px] rounded-lg px-4 py-2.5 text-left ${
        principal
          ? "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-dark)]"
          : "border border-[var(--border)] bg-[var(--surface2)] text-[var(--foreground)] hover:border-[var(--accent)]"
      }`}
    >
      <span className="block text-sm font-semibold">{titulo}</span>
      {detalhe && <span className="mt-0.5 block text-xs leading-snug opacity-80">{detalhe}</span>}
    </button>
  );
}

/**
 * Alarmes e avisos como consequência do quadro.
 *
 * Todo caminho que muda um bloco (Kanban, +5, edição, outro aparelho, recarga)
 * passa por aqui, então nenhum deixa alarme velho. O aviso de INÍCIO é o único
 * que depende do gesto: só anuncia quem tocou, e uma vez por execução.
 */
function useAvisosDoCronometro(schedule: ScheduleBlock[], pronto: boolean) {
  const [permissao, setPermissao] = useState<EstadoNotificacao | null>(null);
  const anteriores = useRef<AvisoDeExecucao[] | null>(null);
  const aAnunciar = useRef(new Set<string>());

  useEffect(() => {
    if (!pronto) return;
    const atuais = avisosDeExecucao(schedule);
    if (anteriores.current === null) limparAvisosParados(new Set(atuais.map((a) => a.blocoId)));
    const { encerrados, agendar } = mudancasDeAviso(anteriores.current ?? [], atuais);
    anteriores.current = atuais;
    for (const id of encerrados) {
      cancelarFim(id);
      limparAvisoDoBloco(id);
    }
    agendar.forEach(agendarFim);

    const estado = permissao ?? permissaoAtual();
    for (const chave of [...aAnunciar.current]) {
      const aviso = atuais.find((a) => a.execucao === chave);
      // Permissão ainda na tela: espera a resposta. Se até lá a tarefa parar,
      // o anúncio morre junto, em vez de avisar algo que não corre mais.
      if (aviso && estado === "default") continue;
      aAnunciar.current.delete(chave);
      if (!aviso || aviso.intervalo) continue;
      avisarInicio(aviso, estado);
      void avisarOutrosAparelhos(
        `▶ ${aviso.titulo}`,
        textoDoInicio(aviso.minutos, aviso.fimMs, Date.now()),
        etiquetaDoBloco(aviso.blocoId)
      );
    }
  }, [schedule, pronto, permissao]);

  // Sair da tela não pode deixar alarme de pé; voltar agenda tudo de novo.
  useEffect(
    () => () => {
      anteriores.current?.forEach((a) => cancelarFim(a.blocoId));
      anteriores.current = null;
    },
    []
  );

  /** Chamado dentro do toque: é o único momento em que o navegador aceita o pedido. */
  const anunciar = useCallback((execucao: string) => {
    aAnunciar.current.add(execucao);
    if (permissaoAtual() === "default") void pedirPermissao().then(setPermissao);
  }, []);

  return { anunciar };
}

export function useExecucao() {
  const ctx = useContext(ExecucaoContext);
  if (!ctx) throw new Error("useExecucao must be used within ExecucaoProvider");
  return ctx;
}
