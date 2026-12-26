"use client";

import { useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { diaParaAbrir, quadroDoProjeto, SEM_PROJETO } from "@/lib/desempenho";
import { feitoNoDia, montarRelatorio, Relatorio, tarefasConcluidasNoPeriodo } from "@/lib/report";
import { useMinuto } from "@/lib/agora";
import { duracaoPorExtenso } from "@/lib/cronograma";
import { formatDuration, isRunning } from "@/lib/schedule";
import { rotuloDeConcorrencia, tempoDosProjetos } from "@/lib/tempo";
import { addDaysISO } from "@/lib/date-utils";
import { Board } from "@/lib/types";
import { Icone } from "../ui/Icone";
import { Secao, Vazio } from "../ui/Secao";
import { Barra } from "./Barra";
import { DesempenhoDoDia } from "./DesempenhoDoDia";
import { MelhoresHorarios } from "./MelhoresHorarios";

/** Tarefas concluídas mostradas antes de "Ver todas". */
const A_VISTA = 12;

const PERIODOS = [
  { dias: 1, rotulo: "Dia" },
  { dias: 7, rotulo: "7 dias" },
  { dias: 30, rotulo: "30 dias" },
  { dias: 90, rotulo: "90 dias" },
];

function diaLegivel(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
}

/** "2h a mais", "3 a menos". Sem julgar pela cor: menos horas pode ser descanso. */
function diferenca(atual: number, antes: number, escrever: (v: number) => string): string {
  const d = atual - antes;
  const texto = escrever(Math.abs(d));
  if (texto === escrever(0)) return "igual ao anterior";
  return `${texto} ${d > 0 ? "a mais" : "a menos"}`;
}

function Cartao({ valor, rotulo, cor, antes }: { valor: string; rotulo: string; cor?: string; antes?: string | false }) {
  return (
    <div className="painel p-4">
      <p className="font-[family-name:var(--font-display)] text-2xl font-semibold tabular-nums" style={{ color: cor ?? "var(--foreground)" }}>
        {valor}
      </p>
      <p className="mt-0.5 text-sm text-[var(--muted)]">{rotulo}</p>
      {antes && <p className="mt-1.5 text-sm tabular-nums text-[var(--foreground)]">{antes}</p>}
    </div>
  );
}

/** O que não veio do cronômetro, dito com todas as letras. */
function NotaDoTempo({ semHorarioMs, estimadoMs }: { semHorarioMs: number; estimadoMs: number }) {
  if (semHorarioMs === 0 && estimadoMs === 0) return null;
  return (
    <p className="px-1 text-sm text-[var(--muted)]">
      {semHorarioMs > 0 &&
        `Mais ${duracaoPorExtenso(semHorarioMs)} registrados sem horário (“Já fiz”), fora do tempo de relógio e somados nas barras por dia. `}
      {estimadoMs > 0 &&
        `${duracaoPorExtenso(estimadoMs)} do relógio vêm de registros antigos, com horário aproximado.`}
    </p>
  );
}

/**
 * Relatório do que foi feito: um dia por dentro, ou um período com a
 * comparação com o anterior. O filtro de projeto vale pros dois.
 */
export function RelatorioView() {
  const { board, topics, today: hoje } = useApp();
  const [dias, setDias] = useState(1);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<string | null>(null);

  const agora = useMinuto(board.schedule.some(isRunning));
  const projetos = useMemo(
    () => topics.filter((t) => t.kind !== "wishlist" && !t.archivedAt && !t.deletedAt).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [topics]
  );
  // Projeto arquivado com o filtro aberto não pode deixar a tela presa nele.
  const projeto = filtro === SEM_PROJETO || projetos.some((t) => t.id === filtro) ? filtro : null;
  const visto = useMemo(() => quadroDoProjeto(board, projeto), [board, projeto]);

  // Abre no último dia com movimento do quadro inteiro: trocar de projeto não troca o dia.
  const dia = escolhido ?? diaParaAbrir(board, hoje);
  const de = addDaysISO(hoje, -(dias - 1));
  const nomes = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);
  const nomeDoProjeto = (id: string | undefined) => (id ? nomes.get(id) : undefined);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 p-4">
      <header className="px-1 pt-1">
        <h1 className="titulo-tela text-[var(--foreground)]">Relatório</h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div role="group" aria-label="Período" className="flex gap-1.5">
            {PERIODOS.map((p) => (
              <button key={p.dias} type="button" onClick={() => setDias(p.dias)} aria-pressed={dias === p.dias} className="botao">
                {p.rotulo}
              </button>
            ))}
          </div>
          {dias === 1 ? (
            <div role="group" aria-label="Qual dia" className="flex items-center gap-1.5">
              <button type="button" onClick={() => setEscolhido(addDaysISO(dia, -1))} aria-label="Dia anterior" className="botao botao-icone">
                <Icone nome="anterior" tamanho={18} />
              </button>
              <input
                type="date"
                value={dia}
                max={hoje}
                onChange={(e) => e.target.value && e.target.value <= hoje && setEscolhido(e.target.value)}
                aria-label="Dia"
                className="campo campo-menor tabular-nums"
              />
              <button
                type="button"
                onClick={() => setEscolhido(addDaysISO(dia, 1))}
                disabled={dia >= hoje}
                aria-label="Próximo dia"
                className="botao botao-icone"
              >
                <Icone nome="proximo" tamanho={18} />
              </button>
              {dia !== hoje && (
                <button type="button" onClick={() => setEscolhido(hoje)} className="botao">
                  Hoje
                </button>
              )}
            </div>
          ) : null}
          <select
            value={projeto ?? ""}
            onChange={(e) => setFiltro(e.target.value || null)}
            aria-label="Filtrar por projeto"
            className="campo campo-menor max-w-full"
          >
            <option value="">Todos os projetos</option>
            {projetos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value={SEM_PROJETO}>Sem projeto</option>
          </select>
        </div>
      </header>

      {dias === 1 ? (
        <>
          <h2 className="px-1 text-lg font-semibold text-[var(--foreground)] first-letter:uppercase">
            {new Date(dia + "T00:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
          </h2>
          <DesempenhoDoDia board={visto} dia={dia} hoje={hoje} agora={agora} comMetas={!projeto} nomeDoProjeto={nomeDoProjeto} />
        </>
      ) : (
        <Periodo
          key={dias}
          board={visto}
          de={de}
          ate={hoje}
          agora={agora}
          porProjeto={!projeto}
          nomeDoProjeto={nomeDoProjeto}
          aoAbrirDia={(d) => {
            setEscolhido(d);
            setDias(1);
            window.scrollTo({ top: 0 });
          }}
          aoFiltrar={(id) => setFiltro(id)}
        />
      )}
    </div>
  );
}

function Periodo({
  board,
  de,
  ate,
  agora,
  porProjeto,
  nomeDoProjeto,
  aoAbrirDia,
  aoFiltrar,
}: {
  /** Já filtrado pelo projeto, se houver um. */
  board: Board;
  de: string;
  ate: string;
  agora: number;
  porProjeto: boolean;
  nomeDoProjeto: (id: string | undefined) => string | undefined;
  aoAbrirDia: (dia: string) => void;
  aoFiltrar: (projeto: string) => void;
}) {
  const [todas, setTodas] = useState(false);
  const relatorio = useMemo(() => montarRelatorio(board, de, ate, agora), [board, de, ate, agora]);
  const quantos = relatorio.dias.length;
  const [deAntes, ateAntes] = [addDaysISO(de, -quantos), addDaysISO(de, -1)];
  const anterior = useMemo(() => montarRelatorio(board, deAntes, ateAntes, agora), [board, deAntes, ateAntes, agora]);
  // Sem nada antes, "10h a mais" só diria que o app era novo.
  const compara = anterior.totalRelogioMs + anterior.totalSemHorarioMs > 0 || anterior.tarefasConcluidas > 0;
  const mudou = (pegar: (r: Relatorio) => number, escrever: (v: number) => string = String) =>
    compara && diferenca(pegar(relatorio), pegar(anterior), escrever);
  const concluidas = useMemo(() => tarefasConcluidasNoPeriodo(board, de, ate), [board, de, ate]);

  // Relógio, igual ao cartão do topo: a barra do dia com dois cronômetros
  // juntos ficaria o dobro do tamanho pra um dia que não foi maior.
  const maiorDoPeriodo = Math.max(1, ...relatorio.dias.map(feitoNoDia));

  return (
    <>
      <p className="px-1 text-[15px] tabular-nums text-[var(--muted)]">
        {diaLegivel(de)} até {diaLegivel(ate)}
        {compara && `, comparado com ${diaLegivel(deAntes)} até ${diaLegivel(ateAntes)}`}
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cartao valor={duracaoPorExtenso(relatorio.totalRelogioMs)} rotulo="Tempo de relógio" antes={mudou((r) => r.totalRelogioMs, duracaoPorExtenso)} />
        <Cartao valor={`${relatorio.blocosFeitos} de ${relatorio.blocosTotal}`} rotulo="Blocos concluídos" antes={mudou((r) => r.blocosFeitos)} />
        <Cartao valor={String(relatorio.tarefasConcluidas)} rotulo="Tarefas feitas" cor="var(--success)" antes={mudou((r) => r.tarefasConcluidas)} />
        <Cartao
          valor={String(relatorio.blocosNaoFeitos)}
          rotulo="Não fiz"
          cor={relatorio.blocosNaoFeitos > 0 ? "var(--warning)" : undefined}
          antes={mudou((r) => r.blocosNaoFeitos)}
        />
      </div>

      <NotaDoTempo semHorarioMs={relatorio.totalSemHorarioMs} estimadoMs={relatorio.totalEstimadoMs} />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="space-y-4">
          <Secao
            titulo="Por dia"
            dica={[
              "Toque num dia para ver por dentro.",
              relatorio.melhorDia &&
                `Melhor dia: ${diaLegivel(relatorio.melhorDia.date)}, com ${duracaoPorExtenso(feitoNoDia(relatorio.melhorDia))}.`,
              relatorio.totalIntervaloMs > 0 && `${duracaoPorExtenso(relatorio.totalIntervaloMs)} em intervalo no período.`,
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <ul className="space-y-1">
              {[...relatorio.dias].reverse().map((d) => {
                const feito = feitoNoDia(d);
                return (
                  <li key={d.date}>
                    <button
                      type="button"
                      onClick={() => aoAbrirDia(d.date)}
                      className="-mx-2 grid min-h-9 w-[calc(100%+1rem)] cursor-pointer grid-cols-[5.5rem_1fr_5.5rem] items-center gap-x-3 rounded-lg px-2 text-left text-sm hover:bg-[var(--surface2)] pointer-coarse:min-h-11"
                    >
                      <span className="tabular-nums text-[var(--muted)]">{diaLegivel(d.date)}</span>
                      <Barra fracao={feito / maiorDoPeriodo} />
                      <span className="text-right tabular-nums text-[var(--foreground)]">
                        {feito > 0 ? duracaoPorExtenso(feito) : "Sem tempo"}
                      </span>
                      {(d.tarefasConcluidas > 0 || d.blocosNaoFeitos > 0) && (
                        <span className="col-start-2 col-end-4 flex flex-wrap gap-x-3 pb-1.5 text-xs tabular-nums">
                          {d.tarefasConcluidas > 0 && (
                            <span className="text-[var(--success)]">
                              {d.tarefasConcluidas} {d.tarefasConcluidas === 1 ? "tarefa feita" : "tarefas feitas"}
                            </span>
                          )}
                          {d.blocosNaoFeitos > 0 && (
                            <span className="text-[var(--warning)]">
                              {d.blocosNaoFeitos} {d.blocosNaoFeitos === 1 ? "bloco não feito" : "blocos não feitos"}
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Secao>
          <MelhoresHorarios schedule={board.schedule} relatorio={relatorio} agora={agora} />
        </div>

        <div className="space-y-4">
          {porProjeto && <PorProjeto board={board} de={de} ate={ate} agora={agora} nomeDoProjeto={nomeDoProjeto} aoFiltrar={aoFiltrar} />}
          {/* Só aparece quando houve mesmo cronômetro em paralelo: pra quem nunca
              usa dois de uma vez, explicar a diferença seria ruído. */}
          {relatorio.concorrencia.some((f) => f.nivel > 1) && (
            <Secao
              titulo="Tempo dividido entre tarefas"
              dica={`Cada minuto entra uma vez só. Estas faixas somadas dão o tempo de relógio, ${formatDuration(relatorio.totalRelogioMs)}.`}
            >
              <ul className="space-y-1.5">
                {relatorio.concorrencia.map((f) => (
                  <li key={f.nivel} className="flex items-baseline justify-between gap-3 rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-sm">
                    <span className="inline-block text-[var(--muted)] first-letter:uppercase">{rotuloDeConcorrencia(f.nivel)}</span>
                    <span className="shrink-0 font-medium tabular-nums text-[var(--foreground)]">{formatDuration(f.ms)}</span>
                  </li>
                ))}
              </ul>
            </Secao>
          )}

          {relatorio.viradas.length > 0 && (
            <Secao
              titulo="Começou num dia, terminou no outro"
              dica="O tempo fica no dia em que o bloco foi planejado, porque é a mesma sessão. A tarefa conta como concluída no dia em que você a fechou."
            >
              <ul className="space-y-1.5">
                {relatorio.viradas.map((v) => (
                  <li key={v.id} className="rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-sm">
                    <span className="block break-words text-[15px] text-[var(--foreground)]">{v.title}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 tabular-nums text-[var(--muted)]">
                      <span>
                        {duracaoPorExtenso(v.elapsedMs)} em {diaLegivel(v.diaDoBloco)}
                      </span>
                      <span className="text-[var(--warning)]">Concluído em {diaLegivel(v.diaDaConclusao)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Secao>
          )}

          <Secao titulo="Tarefas concluídas" quantidade={concluidas.length}>
            {concluidas.length === 0 ? (
              <Vazio>Nada concluído neste período ainda.</Vazio>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {(todas ? concluidas : concluidas.slice(0, A_VISTA)).map(({ task, dia }) => (
                  <li key={task.id} className="py-2.5 text-sm">
                    <span className="block break-words text-[15px] text-[var(--foreground)]">{task.title}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 tabular-nums text-[var(--muted)]">
                      <span>{nomeDoProjeto(task.topicId) ?? "Sem projeto"}</span>
                      <span>{diaLegivel(dia)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!todas && concluidas.length > A_VISTA && (
              <button type="button" onClick={() => setTodas(true)} className="botao mt-2 w-full">
                Ver todas as {concluidas.length}
              </button>
            )}
          </Secao>
        </div>
      </div>
    </>
  );
}

function PorProjeto({
  board,
  de,
  ate,
  agora,
  nomeDoProjeto,
  aoFiltrar,
}: {
  board: Board;
  de: string;
  ate: string;
  agora: number;
  nomeDoProjeto: (id: string | undefined) => string | undefined;
  aoFiltrar: (projeto: string) => void;
}) {
  const { projetos, compartilhadoMs } = useMemo(() => tempoDosProjetos(board.schedule, de, ate, agora), [board.schedule, de, ate, agora]);
  if (projetos.length === 0) return null;
  const maior = Math.max(...projetos.map(feitoNoDia));
  return (
    <Secao
      titulo="Por projeto"
      dica={`Toque num projeto para ver só ele.${compartilhadoMs > 0 ? " O tempo com dois projetos ligados juntos conta nos dois." : ""}`}
    >
      <ul className="space-y-1">
        {projetos.map((p) => (
          <li key={p.topicId ?? SEM_PROJETO}>
            <button
              type="button"
              onClick={() => aoFiltrar(p.topicId ?? SEM_PROJETO)}
              className="-mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-2 text-left text-sm hover:bg-[var(--surface2)]"
            >
              <span className="mb-1.5 flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words text-[var(--foreground)]">{nomeDoProjeto(p.topicId ?? undefined) ?? "Sem projeto"}</span>
                <span className="shrink-0 tabular-nums text-[var(--muted)]">{duracaoPorExtenso(feitoNoDia(p))}</span>
              </span>
              <Barra fracao={feitoNoDia(p) / maior} />
            </button>
          </li>
        ))}
      </ul>
    </Secao>
  );
}
