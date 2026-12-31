"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { useExecucao } from "@/context/ExecucaoContext";
import { useDia } from "@/context/useDia";
import { dividirFila, escolherDestaque, origemDoBloco } from "@/lib/cronograma";
import { addDaysISO } from "@/lib/date-utils";
import { instanteLocal } from "@/lib/programacao";
import {
  BREAK_MINUTES,
  comTempoAnterior,
  EXTEND_MINUTES,
  isFinished,
  isRunning,
  listarBlocosEmEspera,
} from "@/lib/schedule";
import { ResultadoDoInicio } from "@/lib/task-execution";
import { ScheduleBlock } from "@/lib/types";
import { topicKind } from "@/lib/wishlist";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";
import { AcoesDoBloco, opcoesDoBloco } from "./acoes";
import { BlocoEmDestaque } from "./BlocoEmDestaque";
import { BotaoNotificacoes } from "./BotaoNotificacoes";
import { EditarBloco } from "./EditarBloco";
import { FaixaDoDia } from "./FaixaDoDia";
import { LinhaDoBloco } from "./LinhaDoBloco";
import { ModoFoco, useModoFoco } from "./ModoFoco";
import { NovoBloco } from "./NovoBloco";
import { ParaConcluir } from "./ParaConcluir";
import { ProgramarModal } from "./ProgramarModal";

const diaCurto = (dia: string) =>
  new Date(`${dia}T00:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });

/** Quantos do histórico aparecem antes de "Ver todos". */
const HISTORICO_A_VISTA = 4;

export function ScheduleView({ onVerNoQuadro }: { onVerNoQuadro: (topicId: string, taskId: string) => void }) {
  const {
    schedule,
    topics,
    tasks,
    programacoes,
    addBreak,
    extendPlanned,
    settings,
    today,
    removeBlock,
    skipBlockToday,
    parkBlockLater,
    fotografarExecucao,
    desfazerExecucao,
    copyDay,
  } = useApp();
  const { iniciar, pausar, concluir, mudarSimultaneo } = useExecucao();
  const { showToast } = useToast();

  // `null` = acompanha o dia de hoje, inclusive ao virar meia-noite. Um dia
  // escolhido pela pessoa fica onde ela pôs.
  const [diaEscolhido, setDate] = useState<string | null>(null);
  const date = diaEscolhido ?? today;
  const [mostrarId, setMostrarId] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<ScheduleBlock | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [programando, setProgramando] = useState(false);
  const [historicoInteiro, setHistoricoInteiro] = useState(false);
  const foco = useModoFoco();
  const secaoDoDestaque = useRef<HTMLElement>(null);
  const topo = useRef<HTMLDivElement>(null);

  // `blocos` é o dia em si; `naTela` traz junto o que começou antes e segue aberto.
  const { blocos, naTela, abertosDeAntes, agora, resumo } = useDia(date);
  const destaque = useMemo(() => escolherDestaque(naTela, mostrarId), [naTela, mostrarId]);
  const fila = useMemo(() => dividirFila(naTela, destaque?.id ?? null, schedule), [naTela, destaque, schedule]);
  // Guardados de QUALQUER outro dia: sem isto, ficariam presos na data em que
  // foram deixados e ninguém os acharia.
  const deOutrosDias = useMemo(() => listarBlocosEmEspera(schedule, date), [schedule, date]);
  const foraDoDia = useMemo(() => schedule.filter((b) => isRunning(b) && !naTela.includes(b)), [schedule, naTela]);
  const correndoAoTodo = naTela.filter((b) => isRunning(b) && !b.isBreak).length;
  const editando = editandoId ? schedule.find((b) => b.id === editandoId) : undefined;

  const projetosDisponiveis = useMemo(
    () => topics.filter((t) => !t.archivedAt && !t.deletedAt && topicKind(t) !== "wishlist"),
    [topics]
  );
  const nomeDoProjeto = useMemo(() => {
    const mapa = new Map(topics.map((t) => [t.id, t.name]));
    return (id: string | undefined) => (id ? mapa.get(id) : undefined);
  }, [topics]);

  // O bloco em foco saiu de cena (concluído aqui, em outro aparelho, removido):
  // a camada fecha e o foco do teclado vai pro que ficou no lugar.
  const [focoId, setFocoId] = useState<string | null>(null);
  const emFoco = foco.aberto ? naTela.find((b) => b.id === focoId && !isFinished(b)) : undefined;
  const { aberto: focoAberto, fechar: fecharFoco } = foco;
  useEffect(() => {
    if (!focoAberto || emFoco) return;
    fecharFoco();
  }, [focoAberto, emFoco, fecharFoco]);
  const estavaAberto = useRef(false);
  useEffect(() => {
    if (estavaAberto.current && !focoAberto && document.activeElement === document.body) {
      (secaoDoDestaque.current ?? topo.current)?.focus({ preventScroll: true });
    }
    estavaAberto.current = focoAberto;
  }, [focoAberto]);

  /** Reabrir um bloco de outro dia continua HOJE: a tela vai pra onde o relógio está. */
  function acompanhar(r: ResultadoDoInicio) {
    const bloco = r.board.schedule.find((b) => b.id === r.blocoId);
    if (!bloco) return;
    setMostrarId(bloco.id);
    if (bloco.date !== date) setDate(bloco.date === today ? null : bloco.date);
  }

  function acoesDe(b: ScheduleBlock): AcoesDoBloco {
    const comDesfazer = (fazer: (id: string) => void, mensagem: string) => () => {
      const foto = fotografarExecucao({ blocoId: b.id });
      fazer(b.id);
      showToast(mensagem, () => desfazerExecucao(foto));
    };
    const tarefa = b.taskId ? tasks.find((t) => t.id === b.taskId && !t.deletedAt && !t.archivedAt) : undefined;
    return {
      iniciar: () => iniciar({ blocoId: b.id }, acompanhar),
      pausar: () => {
        // Pausar o que está em evidência não pode trocar o cartão debaixo do dedo.
        if (b.id === destaque?.id) setMostrarId(b.id);
        pausar(b.id);
      },
      concluir: () => concluir({ blocoId: b.id }, acompanhar),
      esticar: () => {
        extendPlanned(b.id, EXTEND_MINUTES);
        showToast(`Mais ${EXTEND_MINUTES} min em “${b.title}”.`);
      },
      naoFiz: comDesfazer(
        skipBlockToday,
        b.programacaoId ? "Marcado como não aconteceu. Nenhum tempo contado." : "Marcado como não feito."
      ),
      guardar: comDesfazer(
        parkBlockLater,
        `Guardado pra depois. O tempo feito fica contado ${b.date === today ? "hoje" : "no dia em que começou"}.`
      ),
      editar: () => setEditandoId(b.id),
      remover: () => setRemovendo(b),
      verNoQuadro: tarefa && (() => onVerNoQuadro(tarefa.topicId, tarefa.id)),
    };
  }

  function propsDe(b: ScheduleBlock, completo: boolean) {
    const p = b.programacaoId ? programacoes.find((x) => x.id === b.programacaoId) : undefined;
    const acoes = acoesDe(b);
    return {
      // O relógio na tela segue de onde a pessoa parou; as ações usam o bloco puro.
      block: comTempoAnterior(schedule, b),
      detalhe: origemDoBloco(schedule, b, date),
      agora,
      projeto: nomeDoProjeto(b.topicId),
      acoes,
      opcoes: opcoesDoBloco(b, acoes, {
        agoraMs: agora,
        inicioProgramadoMs: p ? instanteLocal(b.date, p.startTime) : undefined,
        todos: schedule,
        completo,
      }),
    };
  }
  const linha = (b: ScheduleBlock, extra?: { detalhe?: string; onMostrar?: () => void }) => (
    <LinhaDoBloco key={b.id} {...propsDe(b, true)} todos={schedule} {...extra} />
  );

  const ontem = addDaysISO(date, -1);
  const podeCopiar = blocos.length === 0 && schedule.some((b) => b.date === ontem);
  const esperas = [...fila.emEspera, ...deOutrosDias];
  const historico = historicoInteiro ? fila.historico : fila.historico.slice(0, HISTORICO_A_VISTA);
  // No alto, menos quando há cronômetro correndo: o relógio não pode sair da vista.
  const relogioNoAlto = (!!destaque && isRunning(destaque)) || fila.tambemCorrendo.length > 0;
  const paraConcluir = (
    <ParaConcluir
      // Chave fixa: mudar de lugar, ou o dia virar, não pode fechar a tarefa
      // que está sendo editada.
      key="para-concluir"
      date={date}
      blocosNaTela={[...naTela, ...deOutrosDias]}
      aoIniciar={acompanhar}
      onVerNoQuadro={onVerNoQuadro}
    />
  );
  const temFila = fila.proximos.length + esperas.length + fila.historico.length > 0;

  return (
    <div ref={topo} tabIndex={-1} className="@container mx-auto max-w-[1200px] p-4 outline-none">
      <FaixaDoDia
        date={date}
        today={today}
        blocos={blocos}
        resumo={resumo}
        abertosDeAntes={abertosDeAntes}
        onMudarDia={(dia) => {
          setDate(dia);
          setMostrarId(null);
          setHistoricoInteiro(false);
        }}
      />

      {/* A ordem do código é a do celular e do teclado: o que está rodando, criar,
          e o resto. Com largura, criar vai pra coluna do lado. */}
      <div className="mt-4 grid items-start gap-4 @min-[760px]:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] @min-[760px]:grid-rows-[auto_1fr]">
        <div className="space-y-2 empty:hidden @min-[760px]:col-start-1 @min-[760px]:row-start-1">
          {foraDoDia.length > 0 && (
            <div className="painel flex flex-wrap items-center justify-between gap-2 py-2 pl-4 pr-2 text-sm text-[var(--foreground)]">
              <span className="min-w-0 break-words">
                “{foraDoDia[0].title}” está contando em {diaCurto(foraDoDia[0].date)}
                {foraDoDia.length > 1 && ` e mais ${foraDoDia.length - 1}`}.
              </span>
              <button
                type="button"
                onClick={() => setDate(foraDoDia[0].date === today ? null : foraDoDia[0].date)}
                className="botao botao-menor"
              >
                Ir pra {foraDoDia[0].date === today ? "hoje" : diaCurto(foraDoDia[0].date)}
              </button>
            </div>
          )}
          {!relogioNoAlto && paraConcluir}
          {destaque && (
            <BlocoEmDestaque
              ref={secaoDoDestaque}
              {...propsDe(destaque, false)}
              correndoAoTodo={correndoAoTodo}
              onFoco={() => {
                setFocoId(destaque.id);
                foco.abrir();
              }}
            />
          )}
          {fila.tambemCorrendo.length > 0 && (
            <section aria-label="Também contando agora">
              <h2 className="px-1 pb-1.5 pt-1 text-xs font-medium text-[var(--muted)]">
                {destaque && isRunning(destaque) ? "Também contando. O tempo simultâneo entra uma vez no total." : "Contando agora"}
              </h2>
              <ul className="space-y-2">
                {fila.tambemCorrendo.map((b) => linha(b, b.isBreak ? undefined : { onMostrar: () => setMostrarId(b.id) }))}
              </ul>
            </section>
          )}
          {relogioNoAlto && paraConcluir}
          {blocos.length === 0 && (naTela.length === 0 || podeCopiar) && (
            <div className="painel p-5">
              <h2 className="titulo-secao text-[var(--foreground)]">
                {naTela.length === 0 ? "Nenhum bloco neste dia" : "Nada planejado pra hoje ainda"}
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">Escreva o que vai fazer e quanto tempo vai dar.</p>
              {podeCopiar && (
                <button
                  type="button"
                  onClick={() => {
                    const n = copyDay(ontem, date);
                    showToast(`${n} ${n === 1 ? "bloco copiado" : "blocos copiados"} do dia anterior.`);
                  }}
                  className="botao mt-3"
                >
                  <Icone nome="copiar" tamanho={18} />
                  Copiar do dia anterior
                </button>
              )}
            </div>
          )}
        </div>

        <aside
          aria-label="Criar e ajustar"
          className="space-y-3 @min-[760px]:col-start-2 @min-[760px]:row-span-2 @min-[760px]:row-start-1"
        >
          <NovoBloco date={date} />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                addBreak(date, BREAK_MINUTES);
                showToast(
                  date === today
                    ? `Intervalo de ${BREAK_MINUTES} min começou.`
                    : `Intervalo de ${BREAK_MINUTES} min planejado pra este dia.`
                );
              }}
              aria-label={`Adicionar intervalo de ${BREAK_MINUTES} minutos`}
              className="botao px-2"
            >
              <Icone nome="intervalo" tamanho={18} />
              Intervalo {BREAK_MINUTES} min
            </button>
            <button type="button" onClick={() => setProgramando(true)} className="botao px-2">
              <Icone nome="agenda" tamanho={18} />
              Programar
            </button>
          </div>
          <label className="item cursor-pointer text-sm">
            <input
              type="checkbox"
              checked={settings.parallelTimers}
              onChange={(e) => mudarSimultaneo(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-[var(--accent)]"
            />
            Deixar mais de um cronômetro rodando
          </label>
          <BotaoNotificacoes />
        </aside>

        {temFila && (
          <div className="space-y-5 @min-[760px]:col-start-1 @min-[760px]:row-start-2">
            {fila.proximos.length > 0 && (
              <section aria-labelledby="fila-proximos">
                <h2 id="fila-proximos" className="titulo-secao mb-2 px-1 text-[var(--foreground)]">
                  Próximos
                </h2>
                <ul className="space-y-2">{fila.proximos.map((b) => linha(b))}</ul>
              </section>
            )}
            {esperas.length > 0 && (
              <section aria-labelledby="fila-espera">
                <h2 id="fila-espera" className="titulo-secao px-1 text-[var(--foreground)]">
                  Em espera
                </h2>
                <p className="mb-2 px-1 text-xs text-[var(--muted)]">
                  Retomar traz pra hoje. O tempo já feito continua no dia em que foi feito.
                </p>
                <ul className="space-y-2">
                  {esperas.map((b) => linha(b, b.date === date ? undefined : { detalhe: diaCurto(b.date) }))}
                </ul>
              </section>
            )}
            {fila.historico.length > 0 && (
              <section aria-labelledby="fila-historico">
                <h2 id="fila-historico" className="titulo-secao mb-2 px-1 text-[var(--foreground)]">
                  Histórico do dia
                </h2>
                <ul className="space-y-2">{historico.map((b) => linha(b))}</ul>
                {fila.historico.length > HISTORICO_A_VISTA && (
                  <button
                    type="button"
                    onClick={() => setHistoricoInteiro((v) => !v)}
                    aria-expanded={historicoInteiro}
                    className="botao botao-menor mt-2"
                  >
                    {historicoInteiro ? "Ver menos" : `Ver todos os ${fila.historico.length}`}
                  </button>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {emFoco && (
        <ModoFoco
          {...propsDe(emFoco, false)}
          outros={schedule.filter((b) => isRunning(b) && b.id !== emFoco.id).map((b) => b.title)}
          onSair={foco.fechar}
        />
      )}

      {programando && <ProgramarModal onClose={() => setProgramando(false)} />}

      {editando && (
        <EditarBloco
          key={editando.id}
          block={editando}
          projetos={projetosDisponiveis}
          onClose={() => setEditandoId(null)}
        />
      )}

      {removendo && (
        <ConfirmDialog
          title="Remover bloco"
          message={`“${removendo.title}” sai do cronograma deste dia. O tempo já contado nele é perdido.`}
          confirmLabel="Remover"
          danger
          onCancel={() => setRemovendo(null)}
          onConfirm={() => {
            removeBlock(removendo.id);
            setRemovendo(null);
            showToast("Bloco removido.");
          }}
        />
      )}
    </div>
  );
}
