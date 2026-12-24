"use client";

import { relogioDoBloco } from "@/lib/cronograma";
import { isFinished, isRunning, jaFoiRetomado } from "@/lib/schedule";
import { ScheduleBlock } from "@/lib/types";
import { Icone } from "../ui/Icone";
import { ItemDeMenu, Menu } from "../ui/Menu";
import { AcoesDoBloco, verboDoBloco } from "./acoes";
import { COR_DO_TOM, Vinculos } from "./PecasDoBloco";

/**
 * Um bloco fora do destaque: iniciar ou pausar à esquerda, o resto no menu. O
 * nome quebra linha em vez de ser cortado, porque aqui é onde se lê ele inteiro.
 */
export function LinhaDoBloco({
  block,
  agora,
  projeto,
  acoes,
  opcoes,
  todos,
  detalhe,
  onMostrar,
}: {
  block: ScheduleBlock;
  agora: number;
  projeto?: string;
  acoes: AcoesDoBloco;
  opcoes: ItemDeMenu[];
  todos: ScheduleBlock[];
  /** De que dia veio, ou quanto do tempo é de outro dia. */
  detalhe?: string;
  /** Leva este bloco pro destaque. Só pra quem está correndo. */
  onMostrar?: () => void;
}) {
  const correndo = isRunning(block);
  const encerrado = isFinished(block);
  const guardado = !!block.parkedAt && !block.completedAt && !block.skippedAt;
  const podeVoltar = encerrado && !jaFoiRetomado(todos, block);
  const relogio = relogioDoBloco(block, agora);
  const verbo = correndo ? "Pausar" : guardado ? "Retomar" : verboDoBloco(block);
  const nome = (
    <span className="block">
      {block.isBreak && <Icone nome="intervalo" tamanho={18} className="mr-1.5 inline align-[-3px] text-[var(--muted)]" />}
      {block.title}
    </span>
  );

  return (
    <li
      className={`flex items-center gap-2 rounded-2xl border bg-[var(--surface)] p-2 ${
        correndo ? "border-[var(--borda-forte)]" : "border-[var(--border)]"
      }`}
    >
      {encerrado && !guardado ? (
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center ${
            block.completedAt ? "feito text-[var(--success)]" : "text-[var(--muted)]"
          }`}
        >
          <Icone nome={block.completedAt ? "concluir" : "pular"} />
          <span className="sr-only">{block.completedAt ? "Concluído" : "Não feito"}</span>
        </span>
      ) : guardado && !podeVoltar ? (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center text-[var(--muted)]">
          <Icone nome="esperar" />
        </span>
      ) : (
        <button
          type="button"
          onClick={correndo ? acoes.pausar : acoes.iniciar}
          aria-label={`${verbo}: ${block.title}`}
          title={verbo}
          className="botao botao-icone"
        >
          <Icone nome={correndo ? "pausar" : "iniciar"} />
        </button>
      )}

      <div className="min-w-0 flex-1 py-1">
        {onMostrar ? (
          <button
            type="button"
            onClick={onMostrar}
            aria-label={`Mostrar em destaque: ${block.title}`}
            className="block w-full break-words text-left text-[15px] font-medium leading-snug text-[var(--foreground)] underline-offset-4 hover:underline"
          >
            {nome}
          </button>
        ) : (
          <p
            className={`break-words text-[15px] font-medium leading-snug ${
              encerrado && !guardado ? "text-[var(--muted)]" : "text-[var(--foreground)]"
            }`}
          >
            {nome}
          </p>
        )}
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-[var(--muted)]">
          <span className="tabular-nums">
            {relogio.texto && (
              <strong className="font-semibold" style={{ color: COR_DO_TOM[relogio.tom] }}>
                {relogio.texto}
              </strong>
            )}{" "}
            {relogio.legenda}
            {detalhe && ` · ${detalhe}`}
          </span>
          <Vinculos block={block} projeto={projeto} />
        </p>
      </div>

      {!encerrado && (
        <button
          type="button"
          onClick={acoes.concluir}
          aria-label={`${block.isBreak ? "Encerrar" : "Concluir"}: ${block.title}`}
          title={block.isBreak ? "Encerrar" : "Concluir"}
          className="botao botao-icone hidden bg-transparent text-[var(--muted)] @min-[400px]:inline-flex"
        >
          <Icone nome="concluir" />
        </button>
      )}
      {encerrado && !guardado && podeVoltar && (
        <button
          type="button"
          onClick={acoes.iniciar}
          aria-label={`Reabrir e iniciar: ${block.title}`}
          title="Reabrir e iniciar"
          className="botao botao-icone hidden bg-transparent text-[var(--muted)] @min-[400px]:inline-flex"
        >
          <Icone nome="reabrir" />
        </button>
      )}
      <Menu
        rotulo={`Opções de ${block.title}`}
        itens={opcoes}
        className="botao botao-icone bg-transparent text-[var(--muted)]"
      />
    </li>
  );
}
