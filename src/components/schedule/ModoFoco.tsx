"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { relogioDoBloco } from "@/lib/cronograma";
import { EXTEND_MINUTES, isRunning } from "@/lib/schedule";
import { ScheduleBlock } from "@/lib/types";
import { Serra } from "../altitude/Serra";
import { useCamada } from "../shared/useCamada";
import { Icone } from "../ui/Icone";
import { AcoesDoBloco, verboDoBloco } from "./acoes";
import { BarraDoBloco, COR_DO_TOM, Vinculos } from "./PecasDoBloco";

const MARCA = "zxpFoco";
const naEntradaDoFoco = () => (window.history.state as Record<string, unknown> | null)?.[MARCA] === true;

/**
 * Abrir empilha uma entrada no histórico, e fechar volta uma: assim o gesto de
 * voltar do celular sai do foco em vez de sair do app.
 */
export function useModoFoco() {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const voltou = () => {
      if (!naEntradaDoFoco()) setAberto(false);
    };
    window.addEventListener("popstate", voltou);
    return () => window.removeEventListener("popstate", voltou);
  }, []);
  const abrir = useCallback(() => {
    window.history.pushState({ [MARCA]: true }, "");
    setAberto(true);
  }, []);
  const fechar = useCallback(() => {
    setAberto(false);
    if (naEntradaDoFoco()) window.history.back();
  }, []);
  return { aberto, abrir, fechar };
}

/**
 * Só o bloco e o relógio dele. É apresentação: usa o mesmo estado e as mesmas
 * ações da tela, não grava nada e sair não para o cronômetro.
 */
export function ModoFoco({
  block,
  agora,
  projeto,
  detalhe,
  acoes,
  outros,
  onSair,
}: {
  block: ScheduleBlock;
  agora: number;
  projeto?: string;
  /** De que dia veio, ou quanto do tempo é de outro dia. */
  detalhe?: string;
  acoes: AcoesDoBloco;
  /** Nomes do que mais está contando, em qualquer dia. */
  outros: string[];
  onSair: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useCamada(ref, true, onSair);
  const correndo = isRunning(block);
  const relogio = relogioDoBloco(block, agora);
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={`Modo foco: ${block.title}`}
      tabIndex={-1}
      className="fixed inset-0 isolate z-50 flex flex-col overflow-y-auto bg-[var(--background)] pb-[max(24px,env(safe-area-inset-bottom))] pl-[max(20px,env(safe-area-inset-left))] pr-[max(20px,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top)+12px)] outline-none"
    >
      <div className="pointer-events-none fixed inset-x-0 bottom-0 -z-10 h-[38dvh] opacity-60 [mask-image:linear-gradient(to_bottom,transparent,black_70%)]">
        <Serra versao="recortada" />
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={onSair} className="botao">
          <Icone nome="fechar" tamanho={18} />
          Sair do foco
        </button>
      </div>
      <div className="m-auto flex w-full max-w-2xl flex-col items-center py-8 text-center">
        <h1 className="titulo-tela max-w-full break-words text-[var(--foreground)]">{block.title}</h1>
        <Vinculos block={block} projeto={projeto} className="mt-2 justify-center text-sm" />
        <p role="timer" className="mt-8">
          <span
            className="relogio block text-[clamp(3.5rem,19vw,8rem)] leading-none"
            style={{ color: COR_DO_TOM[relogio.tom] }}
          >
            {relogio.texto}
          </span>
          <span className="mt-3 block text-[15px] text-[var(--muted)]">
            {relogio.legenda}
            {detalhe && ` · ${detalhe}`}
          </span>
        </p>
        <BarraDoBloco block={block} agora={agora} className="mt-6 h-2.5 w-full max-w-md" />
        <div className="mt-8 flex w-full max-w-md flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={correndo ? acoes.pausar : acoes.iniciar}
            className="botao botao-primario min-h-[52px] flex-1 basis-[130px]"
          >
            <Icone nome={correndo ? "pausar" : "iniciar"} />
            {correndo ? "Pausar" : verboDoBloco(block)}
          </button>
          <button type="button" onClick={acoes.concluir} className="botao min-h-[52px] flex-1 basis-[130px]">
            <Icone nome="concluir" />
            Concluir
          </button>
          {!block.openEnded && (
            <button
              type="button"
              onClick={acoes.esticar}
              aria-label={`Somar ${EXTEND_MINUTES} minutos ao tempo combinado`}
              className="botao min-h-[52px]"
            >
              +{EXTEND_MINUTES} min
            </button>
          )}
        </div>
        {outros.length > 0 && (
          <p className="mt-6 text-sm text-[var(--muted)]">
            Também contando: {outros.join(", ")}
          </p>
        )}
      </div>
    </div>,
    document.body
  );
}
