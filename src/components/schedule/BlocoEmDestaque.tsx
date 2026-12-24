"use client";

import { Ref } from "react";
import { relogioDoBloco } from "@/lib/cronograma";
import { EXTEND_MINUTES, isRunning } from "@/lib/schedule";
import { ScheduleBlock } from "@/lib/types";
import { Icone } from "../ui/Icone";
import { ItemDeMenu, Menu } from "../ui/Menu";
import { AcoesDoBloco, verboDoBloco } from "./acoes";
import { BarraDoBloco, COR_DO_TOM, Vinculos } from "./PecasDoBloco";

/** O que está valendo agora, com as ações de um toque. */
export function BlocoEmDestaque({
  ref,
  block,
  agora,
  projeto,
  detalhe,
  acoes,
  opcoes,
  correndoAoTodo,
  onFoco,
}: {
  ref?: Ref<HTMLElement>;
  block: ScheduleBlock;
  agora: number;
  projeto?: string;
  /** De que dia veio, ou quanto do tempo é de outro dia. */
  detalhe?: string;
  acoes: AcoesDoBloco;
  opcoes: ItemDeMenu[];
  /** Quantos blocos de trabalho correm neste dia, contando este. */
  correndoAoTodo: number;
  onFoco: () => void;
}) {
  const correndo = isRunning(block);
  const relogio = relogioDoBloco(block, agora);
  const situacao = correndo
    ? correndoAoTodo > 1
      ? `Rodando agora · 1 de ${correndoAoTodo} cronômetros`
      : "Rodando agora"
    : block.accumulatedMs > 0
      ? "Pausado"
      : "Próximo bloco";
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={`${situacao}: ${block.title}`}
      className={`painel p-4 outline-none @min-[620px]:p-6 ${correndo ? "border-[var(--borda-forte)]" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 pt-1">
          <p className={`flex items-center gap-2 text-xs font-medium ${correndo ? "text-[var(--gelo)]" : "text-[var(--muted)]"}`}>
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${correndo ? "bg-[var(--gelo)]" : "border border-[var(--borda-forte)]"}`}
            />
            {situacao}
          </p>
          <h2 className="mt-1 break-words font-[family-name:var(--font-display)] text-xl font-semibold leading-snug text-[var(--foreground)]">
            {block.title}
          </h2>
          <Vinculos block={block} projeto={projeto} className="mt-1 text-sm" />
        </div>
        <div className="flex shrink-0">
          <button
            type="button"
            onClick={onFoco}
            aria-label="Modo foco"
            title="Modo foco"
            className="botao botao-icone bg-transparent text-[var(--muted)] @min-[620px]:w-auto @min-[620px]:px-3"
          >
            <Icone nome="foco" />
            <span className="hidden @min-[620px]:inline">Modo foco</span>
          </button>
          <Menu
            rotulo={`Opções de ${block.title}`}
            itens={opcoes}
            className="botao botao-icone bg-transparent text-[var(--muted)]"
          />
        </div>
      </div>

      <p role="timer" className="mt-3 flex flex-wrap items-baseline gap-x-3">
        <span
          className="relogio text-[2.75rem] leading-none @min-[620px]:text-[3.5rem]"
          style={{ color: COR_DO_TOM[relogio.tom] }}
        >
          {relogio.texto}
        </span>
        <span className="text-sm text-[var(--muted)]">
          {relogio.legenda}
          {detalhe && ` · ${detalhe}`}
        </span>
      </p>
      <BarraDoBloco block={block} agora={agora} className="mt-3 h-2" />

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={correndo ? acoes.pausar : acoes.iniciar}
          className="botao botao-primario min-h-[48px] flex-1 basis-[104px] px-3"
        >
          <Icone nome={correndo ? "pausar" : "iniciar"} tamanho={18} />
          {correndo ? "Pausar" : verboDoBloco(block)}
        </button>
        <button type="button" onClick={acoes.concluir} className="botao min-h-[48px] flex-1 basis-[104px] px-3">
          <Icone nome="concluir" tamanho={18} />
          Concluir
        </button>
        {!block.openEnded && (
          <button
            type="button"
            onClick={acoes.esticar}
            aria-label={`Somar ${EXTEND_MINUTES} minutos ao tempo combinado`}
            className="botao min-h-[48px] px-3"
          >
            +{EXTEND_MINUTES} min
          </button>
        )}
      </div>
    </section>
  );
}
