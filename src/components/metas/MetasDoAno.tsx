"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { anoPadrao, anosDasMetas, metaConcluida, numeroDaMeta, passoQueFalta, percentualDaMeta, ritmoDaMeta } from "@/lib/metas-do-ano";
import { MetaDoAno } from "@/lib/types";
import { Modal } from "../shared/Modal";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";
import { Menu } from "../ui/Menu";
import { BotaoDeLembrete, LembreteModal } from "./LembreteModal";

const EXEMPLO = "Ler 4 livros";

/**
 * Metas do ano: escrever, somar conforme acontece, ver quanto falta.
 *
 * Cada uma é uma linha de texto. O número sai do que a pessoa escreveu, e o
 * campo ao lado existe pra corrigir quando ele não é a quantidade.
 */
export function MetasDoAno() {
  const { metasDoAno, today, addMetaDoAno, updateMetaDoAno, somarMetaDoAno, removeMetaDoAno, restoreMetaDoAno } = useApp();
  const { showToast } = useToast();
  const [anoEscolhido, setAnoEscolhido] = useState<number | null>(null);
  const [titulo, setTitulo] = useState("");
  /** `null` = acompanha o número do texto. */
  const [quantidade, setQuantidade] = useState<string | null>(null);
  const [editando, setEditando] = useState<MetaDoAno | null>(null);
  const [lembrando, setLembrando] = useState<MetaDoAno | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  const ano = anoEscolhido ?? anoPadrao(metasDoAno, today);
  const anos = useMemo(() => anosDasMetas(metasDoAno, today), [metasDoAno, today]);
  const doAno = useMemo(() => metasDoAno.filter((m) => m.ano === ano), [metasDoAno, ano]);
  const feitas = doAno.filter(metaConcluida).length;
  const alvo = quantidade ?? String(numeroDaMeta(titulo, ano) ?? 1);

  function criar(e: FormEvent) {
    e.preventDefault();
    if (!titulo.trim()) {
      showToast(`Escreva a meta. Exemplo: ${EXEMPLO}.`);
      campo.current?.focus();
      return;
    }
    const m = addMetaDoAno({ title: titulo, ano, alvo: Number(alvo) || 1 });
    setTitulo("");
    setQuantidade(null);
    campo.current?.focus();
    showToast(`Meta de ${ano} criada: ${m.title}.`);
  }

  function somar(m: MetaDoAno, delta: number) {
    somarMetaDoAno(m.id, delta);
    if (!metaConcluida(m) && m.feito + delta >= m.alvo) showToast(`Meta concluída: ${m.title}.`);
  }

  function excluir(m: MetaDoAno) {
    const posicao = metasDoAno.indexOf(m);
    removeMetaDoAno(m.id);
    showToast(`“${m.title}” excluída.`, () => restoreMetaDoAno(m, posicao));
  }

  return (
    <div className="max-w-2xl space-y-4">
      {anos.length > 1 && (
        <div role="group" aria-label="Ano" className="flex flex-wrap gap-1.5">
          {anos.map((a) => (
            <button key={a} type="button" onClick={() => setAnoEscolhido(a)} aria-pressed={a === ano} className="botao botao-menor">
              {a}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={criar} aria-label={`Nova meta de ${ano}`} className="painel space-y-3 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem]">
          <div>
            <label htmlFor="meta-ano-titulo" className="rotulo">
              O que você quer em {ano}?
            </label>
            <input
              ref={campo}
              id="meta-ano-titulo"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder={`Ex.: ${EXEMPLO}`}
              autoComplete="off"
              className="campo"
            />
          </div>
          <div>
            <label htmlFor="meta-ano-alvo" className="rotulo">
              Contar até
            </label>
            <input
              id="meta-ano-alvo"
              type="number"
              inputMode="numeric"
              min={1}
              value={alvo}
              onChange={(e) => setQuantidade(e.target.value)}
              className="campo tabular-nums"
            />
          </div>
        </div>
        <button type="submit" className="botao botao-primario">
          <Icone nome="adicionar" tamanho={18} />
          Adicionar meta
        </button>
      </form>

      <section aria-labelledby="metas-do-ano">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 px-1">
          <h2 id="metas-do-ano" className="titulo-secao text-[var(--foreground)]">
            Metas {ano}
          </h2>
          {doAno.length > 0 && (
            <p className="text-sm tabular-nums text-[var(--muted)]">
              {feitas} de {doAno.length} {doAno.length === 1 ? "concluída" : "concluídas"}
            </p>
          )}
        </div>
        {doAno.length === 0 ? (
          <div className="painel p-5">
            <p className="text-[15px] text-[var(--muted)]">Nenhuma meta de {ano} ainda. Quer começar por um exemplo?</p>
            <button
              type="button"
              onClick={() => {
                setTitulo(EXEMPLO);
                setQuantidade(null);
                campo.current?.focus();
              }}
              className="botao mt-3"
            >
              {EXEMPLO}
            </button>
          </div>
        ) : (
          <ul className="space-y-2">
            {doAno.map((m) => (
              <LinhaDaMeta
                key={m.id}
                meta={m}
                hoje={today}
                onLembrar={() => setLembrando(m)}
                onSomar={(delta) => somar(m, delta)}
                onEditar={() => setEditando(m)}
                onExcluir={() => excluir(m)}
              />
            ))}
          </ul>
        )}
      </section>

      {lembrando && (
        <LembreteModal
          nome={lembrando.title}
          lembrete={lembrando.lembrete}
          onSalvar={(l) => updateMetaDoAno(lembrando.id, { lembrete: l })}
          onClose={() => setLembrando(null)}
        />
      )}
      {editando && <EditarMeta key={editando.id} meta={editando} onClose={() => setEditando(null)} />}
    </div>
  );
}

function LinhaDaMeta({
  meta,
  hoje,
  onLembrar,
  onSomar,
  onEditar,
  onExcluir,
}: {
  meta: MetaDoAno;
  hoje: string;
  onLembrar: () => void;
  onSomar: (delta: number) => void;
  onEditar: () => void;
  onExcluir: () => void;
}) {
  const concluida = metaConcluida(meta);
  const deMarcar = meta.alvo === 1;
  const ritmo = ritmoDaMeta(meta, hoje);
  return (
    <li className="painel p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-[17px] font-semibold leading-snug text-[var(--foreground)]">{meta.title}</h3>
          <p aria-live="polite" className="mt-0.5 text-sm tabular-nums text-[var(--muted)]">
            {concluida ? (
              <span className="inline-flex items-center gap-1 font-medium text-[var(--success)]">
                <Icone nome="concluir" tamanho={16} />
                Concluída
              </span>
            ) : deMarcar ? (
              "Ainda não feita"
            ) : (
              `Faltam ${(meta.alvo - meta.feito).toLocaleString("pt-BR")}`.replace(/^Faltam 1$/, "Falta 1")
            )}
            {ritmo?.atrasada && !deMarcar && (
              <span className="text-[var(--warning)]">
                {" "}
                · no ritmo do ano já seriam {ritmo.esperado.toLocaleString("pt-BR")}. Dá pra chegar com {passoQueFalta(meta, ritmo)}.
              </span>
            )}
          </p>
        </div>
        <Menu
          rotulo={`Opções de ${meta.title}`}
          itens={[
            { rotulo: "Editar", icone: "editar", aoEscolher: onEditar },
            { rotulo: "Excluir", icone: "excluir", perigo: true, aoEscolher: onExcluir },
          ]}
          className="botao botao-icone bg-transparent text-[var(--muted)]"
        />
      </div>
      {deMarcar ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSomar(concluida ? -meta.feito : 1)}
            aria-label={`${concluida ? "Desmarcar" : "Marcar como feita"}: ${meta.title}`}
            className="botao"
          >
            <Icone nome={concluida ? "reabrir" : "concluir"} tamanho={18} />
            {concluida ? "Desmarcar" : "Marcar como feita"}
          </button>
          {!concluida && (
            <span className="ml-auto">
              <BotaoDeLembrete nome={meta.title} lembrete={meta.lembrete} onClick={onLembrar} />
            </span>
          )}
        </div>
      ) : (
        <>
          <div
            role="progressbar"
            aria-label={`Andamento de ${meta.title}`}
            aria-valuenow={percentualDaMeta(meta)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface3)]"
          >
            <div
              className={`h-full rounded-full ${concluida ? "bg-[var(--success)]" : "bg-[var(--gelo)]"}`}
              style={{ width: `${percentualDaMeta(meta)}%` }}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSomar(-1)}
              disabled={meta.feito === 0}
              aria-label={`Tirar 1 de ${meta.title}`}
              className="botao botao-icone"
            >
              <Icone nome="menos" tamanho={18} />
            </button>
            <span className="min-w-16 text-center text-[15px] tabular-nums text-[var(--foreground)]">
              {meta.feito.toLocaleString("pt-BR")} de {meta.alvo.toLocaleString("pt-BR")}
            </span>
            <button type="button" onClick={() => onSomar(1)} aria-label={`Somar 1 em ${meta.title}`} className="botao botao-icone">
              <Icone nome="adicionar" tamanho={18} />
            </button>
            {!concluida && (
              <span className="ml-auto">
                <BotaoDeLembrete nome={meta.title} lembrete={meta.lembrete} onClick={onLembrar} />
              </span>
            )}
          </div>
        </>
      )}
    </li>
  );
}

/** Corrigir o texto, o número, ou digitar de uma vez o quanto já foi (dinheiro, quilômetros). */
function EditarMeta({ meta, onClose }: { meta: MetaDoAno; onClose: () => void }) {
  const { updateMetaDoAno } = useApp();
  const [titulo, setTitulo] = useState(meta.title);
  const [alvo, setAlvo] = useState(String(meta.alvo));
  const [feito, setFeito] = useState(String(meta.feito));

  function salvar(e: FormEvent) {
    e.preventDefault();
    // Só o que mudou aqui: outro aparelho pode ter somado com esta janela aberta.
    updateMetaDoAno(meta.id, {
      ...(titulo !== meta.title && { title: titulo }),
      ...(Number(alvo) !== meta.alvo && { alvo: Number(alvo) }),
      ...(Number(feito) !== meta.feito && { feito: Number(feito) }),
    });
    onClose();
  }

  return (
    <Modal
      title="Editar meta"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="botao">
            Cancelar
          </button>
          <button type="submit" form="form-meta-ano" className="botao botao-primario">
            Salvar
          </button>
        </div>
      }
    >
      <form id="form-meta-ano" onSubmit={salvar} className="space-y-4">
        <div>
          <label htmlFor="editar-meta-titulo" className="rotulo">
            Meta
          </label>
          <input id="editar-meta-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} required className="campo" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="editar-meta-feito" className="rotulo">
              Já fiz
            </label>
            <input
              id="editar-meta-feito"
              type="number"
              inputMode="numeric"
              min={0}
              required
              value={feito}
              onChange={(e) => setFeito(e.target.value)}
              className="campo tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="editar-meta-alvo" className="rotulo">
              Contar até
            </label>
            <input
              id="editar-meta-alvo"
              type="number"
              inputMode="numeric"
              min={1}
              required
              value={alvo}
              onChange={(e) => setAlvo(e.target.value)}
              className="campo tabular-nums"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
