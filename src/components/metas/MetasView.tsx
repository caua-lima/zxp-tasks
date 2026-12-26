"use client";

import { FormEvent, useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { Meta } from "@/lib/types";
import { comUnidade, descreverMeta, progressoDaMeta, ultimoDiaDaMeta } from "@/lib/metas";
import { anoPadrao } from "@/lib/metas-do-ano";
import { formatDateShort } from "@/lib/date-utils";
import { useToast } from "../shared/Toast";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import { TrilhaDoDia } from "../altitude/TrilhaDoDia";
import { Icone } from "../ui/Icone";
import { Menu } from "../ui/Menu";
import { AvisosModal } from "./AvisosModal";
import { BotaoDeLembrete, LembreteModal } from "./LembreteModal";
import { MetasDoAno } from "./MetasDoAno";

const DURACOES = [7, 21, 30, 66, 90];

/**
 * Metas diárias com prazo: "ler 2 páginas por dia durante 30 dias".
 *
 * A tela gira em torno de uma pergunta só — "bati hoje?" —, por isso o
 * controle de hoje vem grande e o histórico vem como uma fileira de dias,
 * não como um gráfico: o que motiva numa meta dessas é não quebrar a
 * sequência, e isso se vê de relance numa fileira de pontos.
 */
function MetasDiarias() {
  const { metas, tasks, today: hoje, addMeta, registrarMeta, arquivarMeta, lembrarMeta } = useApp();
  const { showToast } = useToast();
  const [titulo, setTitulo] = useState("");
  const [alvo, setAlvo] = useState("2");
  const [unidade, setUnidade] = useState("páginas");
  const [dias, setDias] = useState(30);
  const [inicio, setInicio] = useState(hoje);
  const [abrirForm, setAbrirForm] = useState(false);
  const [arquivando, setArquivando] = useState<Meta | null>(null);
  const [lembrando, setLembrando] = useState<Meta | null>(null);

  const ativas = useMemo(() => metas.filter((m) => !m.archivedAt), [metas]);
  const criando = abrirForm || ativas.length === 0;

  function criar(e: FormEvent) {
    e.preventDefault();
    if (!titulo.trim() || !unidade.trim()) {
      showToast("Diga o que fazer e em que se mede. Exemplo: Ler, páginas.");
      return;
    }
    const m = addMeta({ title: titulo, unit: unidade, dailyTarget: Number(alvo) || 1, startDate: inicio, days: dias });
    setTitulo("");
    setAbrirForm(false);
    showToast(`Meta criada: ${descreverMeta(m)}, por ${m.days} dias.`);
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="max-w-xl text-[15px] text-[var(--muted)]">
          Um pouco todo dia, por um tempo definido. Concluir uma tarefa ligada à meta marca o dia sozinho.
        </p>
        {!criando && (
          <button type="button" onClick={() => setAbrirForm(true)} className="botao botao-primario">
            <Icone nome="adicionar" tamanho={18} />
            Nova meta
          </button>
        )}
      </header>

      {criando && (
        <form onSubmit={criar} aria-label="Nova meta" className="painel max-w-2xl space-y-4 p-4">
          <div className="grid grid-cols-[6.5rem_1fr] gap-3 sm:grid-cols-[1fr_6.5rem_1fr]">
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="meta-titulo" className="rotulo">
                O que fazer
              </label>
              <input id="meta-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Ler" className="campo" />
            </div>
            <div>
              <label htmlFor="meta-alvo" className="rotulo">
                Por dia
              </label>
              <input
                id="meta-alvo"
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={alvo}
                onChange={(e) => setAlvo(e.target.value)}
                className="campo tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="meta-unidade" className="rotulo">
                Medido em
              </label>
              <input id="meta-unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} placeholder="páginas" className="campo" />
            </div>
          </div>
          <div role="group" aria-label="Duração">
            <p className="rotulo">Por quanto tempo</p>
            <div className="flex flex-wrap gap-1.5">
              {DURACOES.map((d) => (
                <button key={d} type="button" onClick={() => setDias(d)} aria-pressed={dias === d} className="botao botao-menor">
                  {d} dias
                </button>
              ))}
            </div>
          </div>
          <div className="max-w-52">
            <label htmlFor="meta-inicio" className="rotulo">
              Começa em
            </label>
            <input id="meta-inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value || hoje)} className="campo" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="botao botao-primario">
              Criar meta
            </button>
            {ativas.length > 0 && (
              <button type="button" onClick={() => setAbrirForm(false)} className="botao">
                Cancelar
              </button>
            )}
          </div>
        </form>
      )}

      <ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {ativas.map((m) => (
          <CartaoDaMeta
            key={m.id}
            meta={m}
            hoje={hoje}
            tarefasLigadas={tasks.filter((t) => !t.deletedAt && (t.metaIds ?? []).includes(m.id)).length}
            onRegistrar={(delta) => registrarMeta(m.id, hoje, delta)}
            onLembrar={() => setLembrando(m)}
            onArquivar={() => setArquivando(m)}
          />
        ))}
      </ul>

      {lembrando && (
        <LembreteModal
          nome={descreverMeta(lembrando)}
          lembrete={lembrando.lembrete}
          onSalvar={(l) => lembrarMeta(lembrando.id, l)}
          onClose={() => setLembrando(null)}
        />
      )}
      {arquivando && (
        <ConfirmDialog
          title="Arquivar meta"
          message={`“${descreverMeta(arquivando)}” sai da lista. O histórico fica guardado e as tarefas ligadas continuam existindo.`}
          confirmLabel="Arquivar"
          onCancel={() => setArquivando(null)}
          onConfirm={() => {
            arquivarMeta(arquivando.id);
            setArquivando(null);
            showToast("Meta arquivada.");
          }}
        />
      )}
    </>
  );
}

type Aba = "ano" | "dia";
/** Última aba aberta, por navegador: quem marca o dia todo dia volta direto pra ela. */
const CHAVE_DA_ABA = "zxp-tasks:metas-aba";

function lerAba(): Aba {
  try {
    return window.localStorage.getItem(CHAVE_DA_ABA) === "dia" ? "dia" : "ano";
  } catch {
    return "ano";
  }
}

export function MetasView() {
  const { metasDoAno, today } = useApp();
  const [aba, setAba] = useState<Aba>(lerAba);
  function abrir(nova: Aba) {
    setAba(nova);
    try {
      window.localStorage.setItem(CHAVE_DA_ABA, nova);
    } catch {
      // Sem localStorage, só não lembra da próxima vez.
    }
  }
  const abas: [Aba, string][] = [
    ["ano", `Metas ${anoPadrao(metasDoAno, today)}`],
    ["dia", "Todo dia"],
  ];
  const [avisos, setAvisos] = useState(false);
  return (
    <div className="mx-auto max-w-[1200px] space-y-4 p-4">
      <header className="flex items-center justify-between gap-3 px-1 pt-1">
        <h1 className="titulo-tela text-[var(--foreground)]">Metas</h1>
        <button type="button" onClick={() => setAvisos(true)} className="botao">
          <Icone nome="aviso" tamanho={18} />
          Avisos
        </button>
      </header>
      <div role="group" aria-label="Tipo de meta" className="flex gap-2">
        {abas.map(([id, rotulo]) => (
          <button key={id} type="button" onClick={() => abrir(id)} aria-pressed={aba === id} className="botao">
            {rotulo}
          </button>
        ))}
      </div>
      {aba === "ano" ? <MetasDoAno /> : <MetasDiarias />}
      {avisos && <AvisosModal onClose={() => setAvisos(false)} />}
    </div>
  );
}

function CartaoDaMeta({
  meta,
  hoje,
  tarefasLigadas,
  onRegistrar,
  onLembrar,
  onArquivar,
}: {
  meta: Meta;
  hoje: string;
  tarefasLigadas: number;
  onRegistrar: (delta: number) => void;
  onLembrar: () => void;
  onArquivar: () => void;
}) {
  const p = useMemo(() => progressoDaMeta(meta, hoje), [meta, hoje]);
  const faltaHoje = Math.max(0, meta.dailyTarget - p.hojeFeito);
  const hojeNaMeta = !p.naoComecou && !p.terminou;

  return (
    <li className="painel overflow-hidden">
      <div className="p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="titulo-secao break-words text-[var(--foreground)]">{descreverMeta(meta)}</h2>
            <p className="mt-1 flex flex-wrap gap-x-3 text-sm tabular-nums text-[var(--muted)]">
              <span>
                {formatDateShort(meta.startDate)} a {formatDateShort(ultimoDiaDaMeta(meta))}
              </span>
              {tarefasLigadas > 0 && (
                <span>{tarefasLigadas === 1 ? "1 tarefa ligada" : `${tarefasLigadas} tarefas ligadas`}</span>
              )}
            </p>
          </div>
          <Menu
            rotulo={`Opções de ${meta.title}`}
            itens={[{ rotulo: "Arquivar", icone: "arquivar", aoEscolher: onArquivar }]}
            className="botao botao-icone bg-transparent text-[var(--muted)]"
          />
        </div>

        {hojeNaMeta ? (
          <div role="group" aria-label="Hoje" className="mt-3">
            <p className="text-sm text-[var(--muted)]">Hoje</p>
            <p aria-live="polite" className="mt-0.5 font-[family-name:var(--font-display)] text-[28px] font-semibold leading-tight tabular-nums">
              {p.hojeBateu ? (
                <span className="text-[var(--success)]">Dia batido</span>
              ) : (
                <span className="text-[var(--foreground)]">
                  {faltaHoje === 1 ? "Falta" : "Faltam"} {comUnidade(faltaHoje, meta.unit)}
                </span>
              )}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!p.hojeBateu && (
                <button type="button" onClick={() => onRegistrar(faltaHoje)} className="botao botao-primario">
                  <Icone nome="concluir" tamanho={18} />
                  Bati
                </button>
              )}
              <button
                type="button"
                onClick={() => onRegistrar(-1)}
                disabled={p.hojeFeito === 0}
                aria-label={`Tirar 1 de ${meta.unit}`}
                className="botao botao-icone"
              >
                <Icone nome="menos" tamanho={18} />
              </button>
              <span className="min-w-16 text-center text-[15px] tabular-nums text-[var(--foreground)]">
                {p.hojeFeito} de {meta.dailyTarget}
              </span>
              <button type="button" onClick={() => onRegistrar(1)} aria-label={`Somar 1 em ${meta.unit}`} className="botao botao-icone">
                <Icone nome="adicionar" tamanho={18} />
              </button>
              <span className="ml-auto">
                <BotaoDeLembrete nome={meta.title} lembrete={meta.lembrete} onClick={onLembrar} />
              </span>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-[15px] text-[var(--foreground)]">
            {p.naoComecou ? `Começa em ${formatDateShort(meta.startDate)}.` : `Período encerrado: ${p.diasBatidos} de ${meta.days} dias batidos.`}
          </p>
        )}
      </div>

      {/* A crista repete o percentual escrito logo abaixo: é reforço, não outra conta. */}
      <TrilhaDoDia
        formato="compacta"
        fracao={p.naoComecou ? null : p.percentual / 100}
        etapas={0}
        className="relative h-20 border-y border-[var(--border)]"
      />

      <div className="p-4">
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-[var(--muted)]">
          <span>
            <strong className="text-[var(--foreground)]">
              {p.diasBatidos} de {meta.days}
            </strong>{" "}
            dias batidos, {p.percentual}%
          </span>
          {p.diaAtual > 0 && !p.terminou && <span>Dia {p.diaAtual}</span>}
          {p.sequencia > 0 && (
            <span className="text-[var(--warning)]">{p.sequencia === 1 ? "1 dia seguido" : `${p.sequencia} dias seguidos`}</span>
          )}
          <span>
            {p.totalFeito} {meta.unit} no total
          </span>
        </p>
        {/* Fileira em vez de gráfico: numa meta de sequência, o que importa é
            ver o buraco que quebrou a corrente. Batido é cheio, falha é vazado. */}
        <div role="img" aria-label={`${p.diasBatidos} dias batidos de ${p.diasPassados} que já passaram`} className="mt-3 flex flex-wrap gap-1.5">
          {p.dias.map((d) => (
            <span
              key={d.date}
              title={`${formatDateShort(d.date)}: ${d.feito} ${meta.unit}`}
              className={`h-3.5 w-3.5 rounded-full ${
                d.bateu
                  ? "bg-[var(--success)]"
                  : d.futuro
                    ? "bg-[var(--surface3)]"
                    : d.hoje
                      ? ""
                      : "border-2 border-[var(--danger)]/70"
              } ${d.hoje ? "outline-2 outline-offset-1 outline-[var(--gelo)]" : ""}`}
            />
          ))}
        </div>
      </div>
    </li>
  );
}
