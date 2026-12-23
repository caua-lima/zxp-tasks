"use client";

import { FormEvent, useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import {
  DIAS_UTEIS,
  descreverQuando,
  duracaoDaProgramacao,
  problemaDaProgramacao,
} from "@/lib/programacao";
import { ANTECEDENCIA_MIN } from "@/lib/despertador";
import { EstadoNotificacao, pedirPermissao, permissaoAtual } from "@/lib/notifications";
import { registrarAparelho } from "@/lib/push";
import { duracaoPorExtenso } from "@/lib/cronograma";
import { todayISO } from "@/lib/date-utils";
import { MINUTE_MS } from "@/lib/schedule";
import { topicKind } from "@/lib/wishlist";
import { Modal } from "../shared/Modal";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";
import { Menu } from "../ui/Menu";

const DIAS = [
  { d: 0, curto: "D", nome: "Domingo" },
  { d: 1, curto: "S", nome: "Segunda" },
  { d: 2, curto: "T", nome: "Terça" },
  { d: 3, curto: "Q", nome: "Quarta" },
  { d: 4, curto: "Q", nome: "Quinta" },
  { d: 5, curto: "S", nome: "Sexta" },
  { d: 6, curto: "S", nome: "Sábado" },
];

/**
 * Cria e gerencia blocos que se repetem sozinhos, como o expediente do
 * trabalho. A lista das programações existentes fica no mesmo lugar em que
 * se cria uma nova: é aqui que a pessoa vem quando o horário muda.
 */
export function ProgramarModal({ onClose }: { onClose: () => void }) {
  const {
    programacoes,
    topics,
    addProgramacao,
    alternarProgramacao,
    alternarDespertador,
    removerProgramacao,
  } = useApp();
  const { showToast } = useToast();

  const [title, setTitle] = useState("");
  const [topicId, setTopicId] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>(DIAS_UTEIS);
  const [repete, setRepete] = useState(true);
  const [dataUnica, setDataUnica] = useState(() => todayISO());
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("18:00");
  const [autoStart, setAutoStart] = useState(true);
  const [alarme, setAlarme] = useState(false);
  const [permissao, setPermissao] = useState<EstadoNotificacao>(() => permissaoAtual());

  /**
   * Ligar o despertador é o momento de pedir a permissão de notificação e
   * inscrever este aparelho no push: o pedido só é aceito num gesto da
   * pessoa, e sem a inscrição o servidor não tem pra onde mandar o aviso.
   */
  async function garantirAvisos() {
    const resultado = permissaoAtual() === "default" ? await pedirPermissao() : permissaoAtual();
    setPermissao(resultado);
    if (resultado === "granted") void registrarAparelho();
  }
  const [erro, setErro] = useState("");

  const projetos = useMemo(
    () => topics.filter((t) => !t.archivedAt && !t.deletedAt && topicKind(t) !== "wishlist"),
    [topics]
  );
  const nomeDoProjeto = (id?: string) => topics.find((t) => t.id === id)?.name;
  const duracao = duracaoDaProgramacao({ startTime, endTime });

  function salvar(e: FormEvent) {
    e.preventDefault();
    const input = {
      title,
      topicId: topicId || undefined,
      weekdays,
      startTime,
      endTime,
      autoStart,
      alarme,
      dataUnica: repete ? undefined : dataUnica,
      fuso: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    const problema = problemaDaProgramacao(input);
    if (problema) {
      setErro(problema);
      return;
    }
    addProgramacao(input);
    setTitle("");
    setErro("");
  }

  return (
    <Modal
      title="Programar tarefa"
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="botao"
          >
            Fechar
          </button>
        </div>
      }
    >
      <form onSubmit={salvar} className="space-y-4">
        <div>
          <label htmlFor="prog-nome" className="rotulo">
            Nome
          </label>
          <input
            id="prog-nome"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setErro("");
            }}
            placeholder="Ex: SDR Pronix"
            className="campo"
          />
        </div>

        <div>
          <p className="rotulo">Repetição</p>
          <div className="flex gap-1.5" role="group" aria-label="Repetição">
            {[
              { valor: true, texto: "Repetir toda semana" },
              { valor: false, texto: "Só uma vez" },
            ].map((o) => (
              <button
                key={o.texto}
                type="button"
                aria-pressed={repete === o.valor}
                onClick={() => {
                  setRepete(o.valor);
                  setErro("");
                }}
                className="botao flex-1 px-0"
              >
                {o.texto}
              </button>
            ))}
          </div>
        </div>

        {repete ? (
        <div>
          <p className="rotulo">Dias</p>
          <div className="flex gap-1.5">
            {DIAS.map(({ d, curto, nome }) => {
              const marcado = weekdays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={marcado}
                  aria-label={nome}
                  title={nome}
                  onClick={() =>
                    setWeekdays((atuais) =>
                      marcado ? atuais.filter((x) => x !== d) : [...atuais, d]
                    )
                  }
                  className="botao flex-1 px-0"
                >
                  {curto}
                </button>
              );
            })}
          </div>
        </div>
        ) : (
          <div>
            <label htmlFor="prog-data" className="rotulo">
              Dia
            </label>
            <input
              id="prog-data"
              type="date"
              value={dataUnica}
              min={todayISO()}
              onChange={(e) => {
                setDataUnica(e.target.value);
                setErro("");
              }}
              className="campo tabular-nums"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="prog-inicio" className="rotulo">
              Das
            </label>
            <input
              id="prog-inicio"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="campo tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="prog-fim" className="rotulo">
              Até
            </label>
            <input
              id="prog-fim"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="campo tabular-nums"
            />
          </div>
        </div>

        {projetos.length > 0 && (
          <div>
            <label htmlFor="prog-projeto" className="rotulo">
              Projeto
            </label>
            <select
              id="prog-projeto"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="campo"
            >
              <option value="">Sem projeto</option>
              {projetos.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-3 text-sm text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={autoStart}
            onChange={(e) => setAutoStart(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]"
          />
          <span>
            Ligar o cronômetro sozinho no horário.
            <span className="mt-0.5 block text-xs text-[var(--muted)]">
              Não precisa abrir o app às {startTime}: quando abrir, ele já estará rodando desde
              essa hora. E fecha sozinho às {endTime}.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 text-sm text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={alarme}
            onChange={(e) => {
              setAlarme(e.target.checked);
              if (e.target.checked) void garantirAvisos();
            }}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]"
          />
          <span>
            Ativar despertador.
            <span className="mt-0.5 block text-xs text-[var(--muted)]">
              Avisa {ANTECEDENCIA_MIN} minutos antes (&ldquo;em {ANTECEDENCIA_MIN} minutos:{" "}
              {title.trim() || "sua tarefa"}&rdquo;) e de novo às {startTime}, mesmo com o app
              fechado.
            </span>
          </span>
        </label>

        {alarme && permissao !== "granted" && (
          <p role="alert" className="rounded-xl border border-[var(--warning)] p-3 text-xs text-[var(--foreground)]">
            {permissao === "denied"
              ? "As notificações estão bloqueadas neste aparelho. O despertador só toca aqui depois que você liberar nos ajustes."
              : permissao === "indisponivel"
                ? "Este navegador não mostra notificações. No iPhone, abra o app pelo ícone da tela de início."
                : "Permita as notificações pra o despertador conseguir avisar."}
          </p>
        )}

        {erro && (
          <p role="alert" className="text-xs text-[var(--danger)]">
            {erro}
          </p>
        )}

        <button
          type="submit"
          className="botao botao-primario min-h-[48px] w-full"
        >
          Programar
          {duracao > 0 ? ` · ${duracaoPorExtenso(duracao * MINUTE_MS)}${repete ? " por dia" : ""}` : ""}
        </button>
      </form>

      {programacoes.length > 0 && (
        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <h3 className="titulo-secao mb-2 text-[var(--foreground)]">Programadas</h3>
          <ul className="space-y-2">
            {programacoes.map((p) => (
              <li key={p.id} className="flex items-center gap-1 rounded-2xl border border-[var(--border)] py-2 pl-3.5 pr-1">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[15px] text-[var(--foreground)]">{p.title}</p>
                  <p className="text-xs tabular-nums text-[var(--muted)]">
                    {[
                      p.pausedAt && "Pausada",
                      descreverQuando(p),
                      `${p.startTime} às ${p.endTime}`,
                      p.dataUnica && p.dataUnica < todayISO() && "já passou",
                      nomeDoProjeto(p.topicId),
                      p.alarme && "com despertador",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  aria-pressed={!!p.alarme}
                  aria-label={`Despertador de ${p.title}`}
                  title={p.alarme ? "Despertador ligado" : "Ligar despertador"}
                  onClick={() => {
                    if (!p.alarme) void garantirAvisos();
                    alternarDespertador(p.id);
                  }}
                  className="botao botao-icone bg-transparent"
                >
                  <Icone nome="aviso" />
                </button>
                <Menu
                  rotulo={`Opções da programação ${p.title}`}
                  className="botao botao-icone bg-transparent text-[var(--muted)]"
                  itens={[
                    {
                      rotulo: p.pausedAt ? "Retomar" : "Pausar",
                      icone: p.pausedAt ? "iniciar" : "pausar",
                      aoEscolher: () => alternarProgramacao(p.id),
                    },
                    {
                      rotulo: "Excluir",
                      icone: "excluir",
                      perigo: true,
                      dica: "Os dias que já aconteceram ficam",
                      aoEscolher: () => {
                        removerProgramacao(p.id);
                        showToast(`Programação “${p.title}” excluída.`);
                      },
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
