"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import { v4 as uuid } from "uuid";
import { useApp } from "@/context/AppContext";
import { useExecucao } from "@/context/ExecucaoContext";
import {
  ChecklistItem,
  Task,
  TaskEnergy,
  TaskPriority,
  TaskStatus,
} from "@/lib/types";
import { normalizeUrl, priorityLabel, statusLabels, topicKind } from "@/lib/wishlist";
import { centsToInput, formatBRL, parseValorComposto } from "@/lib/money";
import {
  ENERGY_LABEL,
  ENERGY_ORDER,
  ESTIMATE_PRESETS,
  PRIORITY_ORDER,
  formatEstimate,
} from "@/lib/priority";
import { execucoesPorTarefa } from "@/lib/task-execution";
import { CampoDePrazo } from "./shared/CampoDePrazo";
import { Modal } from "./shared/Modal";
import { ConfirmDialog } from "./shared/ConfirmDialog";
import { useToast } from "./shared/Toast";
import { TempoDaTarefa } from "./shared/TempoDaTarefa";
import { Icone, NomeDoIcone } from "./ui/Icone";
import { ItemDeMenu, Menu } from "./ui/Menu";
import { NovoProjeto } from "./NovoProjeto";

interface TaskModalProps {
  task: Task | null;
  defaultTopicId: string | null;
  defaultStatus: TaskStatus;
  onClose: () => void;
}

/** De quais campos da tela sai cada campo gravado. */
const ORIGEM = {
  title: ["title"],
  description: ["description"],
  dueDate: ["dueDate"],
  topicId: ["topicId"],
  extraTopicIds: ["extras", "topicId"],
  metaIds: ["metasLigadas"],
  priority: ["priority"],
  energy: ["energy"],
  estimatedMinutes: ["estimate"],
  priceCents: ["priceText"],
  priceParts: ["priceText"],
  url: ["url"],
  store: ["store"],
  checklist: ["checklist"],
} as const satisfies Record<string, readonly string[]>;

/** Parte opcional do formulário: fechada quando vazia, com um botão que a abre. */
function Parte({
  aberta,
  chamada,
  icone,
  onAbrir,
  children,
}: {
  aberta: boolean;
  chamada: string;
  icone: NomeDoIcone;
  onAbrir: () => void;
  children: ReactNode;
}) {
  if (aberta) return <div className="basis-full">{children}</div>;
  return (
    <button type="button" onClick={onAbrir} className="botao botao-menor">
      <Icone nome={icone} tamanho={16} />
      {chamada}
    </button>
  );
}

export function TaskModal({ task, defaultTopicId, defaultStatus, onClose }: TaskModalProps) {
  const {
    topics,
    metas,
    schedule,
    today,
    addTask,
    updateTask,
    trashTask,
    archiveTask,
    restoreTask,
    duplicateTask,
    skipRecurrence,
    rememberOpenedTask,
  } = useApp();
  const { mudarColuna } = useExecucao();
  const { showToast } = useToast();

  // Registra aqui (e não em cada tela) pra que os atalhos E/D funcionem
  // independente de onde a tarefa foi aberta: Kanban, Hoje, mapa ou projeto.
  useEffect(() => {
    if (task) rememberOpenedTask(task.id);
  }, [task, rememberOpenedTask]);

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "");
  const usaveis = topics.filter((t) => !t.archivedAt && !t.deletedAt);
  const [topicId, setTopicId] = useState(task?.topicId ?? defaultTopicId ?? usaveis[0]?.id ?? "");
  const [criandoProjeto, setCriandoProjeto] = useState(false);
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? defaultStatus);
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "medium");
  const [energy, setEnergy] = useState<TaskEnergy | "">(task?.energy ?? "");
  const [estimate, setEstimate] = useState<number | "">(task?.estimatedMinutes ?? "");
  // Tags e recorrência não têm campo aqui: quase nenhuma tarefa usa. Quem já
  // tem continua com elas, porque o salvar não toca no que não está na tela.
  const [checklist, setChecklist] = useState<ChecklistItem[]>(task?.checklist ?? []);
  const [newItem, setNewItem] = useState("");
  // Campos que a maioria das tarefas não usa nascem fechados. Se a tarefa
  // já tem conteúdo neles, abrem sozinhos — senão sumiriam da edição.
  const [mostrarDescricao, setMostrarDescricao] = useState((task?.description ?? "") !== "");
  const [mostrarPassos, setMostrarPassos] = useState((task?.checklist ?? []).length > 0);
  const [extras, setExtras] = useState<string[]>(task?.extraTopicIds ?? []);
  const [mostrarExtras, setMostrarExtras] = useState((task?.extraTopicIds ?? []).length > 0);
  const [mostrarRitmo, setMostrarRitmo] = useState(!!task?.energy || task?.estimatedMinutes !== undefined);
  const [metasLigadas, setMetasLigadas] = useState<string[]>(task?.metaIds ?? []);
  const [mostrarMetas, setMostrarMetas] = useState((task?.metaIds ?? []).length > 0);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [prazoError, setPrazoError] = useState(false);
  const [priceText, setPriceText] = useState(
    task?.priceParts ?? (task?.priceCents !== undefined ? centsToInput(task.priceCents) : "")
  );
  const [url, setUrl] = useState(task?.url ?? "");
  const [store, setStore] = useState(task?.store ?? "");
  /** O que fazer depois de aceitar perder o que foi digitado. */
  const [aoDescartar, setAoDescartar] = useState<(() => void) | null>(null);

  // Fotografia dos campos como abriram — nunca muda depois, mesmo que a
  // tarefa mude por sincronização enquanto o modal está aberto. `useState`
  // com inicializador preguiçoso (em vez de `useRef`) porque o lint novo
  // proíbe ler `ref.current` durante a renderização.
  const [valoresIniciais] = useState(() => ({
    title,
    description,
    dueDate,
    topicId,
    status,
    priority,
    energy,
    estimate,
    checklist,
    extras,
    metasLigadas,
    priceText,
    url,
    store,
  }));

  const atuais: typeof valoresIniciais = {
    title,
    description,
    dueDate,
    topicId,
    status,
    priority,
    energy,
    estimate,
    checklist,
    extras,
    metasLigadas,
    priceText,
    url,
    store,
  };
  const sujo = JSON.stringify(atuais) !== JSON.stringify(valoresIniciais);

  /**
   * Fechar sem salvar é fácil demais de fazer sem querer: Esc, tocar fora, ou
   * uma ação do menu que fecha a janela. Só interrompe quando há algo pra perder.
   */
  function comRascunho(fazer: () => void) {
    if (sujo) setAoDescartar(() => fazer);
    else fazer();
  }
  const tentarFechar = () => comRascunho(onClose);

  useEffect(() => {
    if (!sujo) return;
    function avisar(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sujo]);

  const execucoes = useMemo(() => execucoesPorTarefa(schedule), [schedule]);
  const done = checklist.filter((c) => c.completed).length;

  // O tipo da pasta escolhida no formulário decide os rótulos e os campos —
  // trocar o tópico no meio da edição troca a cara do modal na hora.
  const selectedTopic = topics.find((t) => t.id === topicId);
  const execucao = task ? execucoes.get(task.id) : undefined;
  // Só projetos ativos e diferentes do principal entram como extra.
  const outrosProjetos = topics.filter((t) => !t.archivedAt && !t.deletedAt && t.id !== topicId);
  const metasAtivas = metas.filter((m) => !m.archivedAt);
  const kind = topicKind(selectedTopic);
  const wishlist = kind === "wishlist";
  // Desejo não vence, e tarefa antiga já feita não precisa ganhar um prazo agora.
  const exigePrazo = !wishlist && !(task?.status === "done" && status === "done");
  const preco = priceText.trim() === "" ? null : parseValorComposto(priceText);
  const priceInvalid = priceText.trim() !== "" && preco === null;
  // Só vale mostrar a conta quando ela realmente foi uma conta.
  const precoTemPartes = (preco?.parts.length ?? 0) > 1;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const semTitulo = !title.trim();
    const semPrazo = exigePrazo && !dueDate;
    setTitleError(semTitulo);
    setPrazoError(semPrazo);
    if (semTitulo || semPrazo) {
      // No celular o campo que faltou pode estar fora da vista.
      document.getElementById(semTitulo ? "task-title" : "task-due")?.focus();
      return;
    }
    if (!topicId) return;
    if (priceInvalid) return;
    const patch = {
      title: title.trim(),
      description,
      dueDate: dueDate || undefined,
      topicId,
      // O principal nunca entra nos extras: seria a mesma tarefa contada
      // duas vezes no mesmo projeto.
      extraTopicIds: extras.filter((id) => id !== topicId),
      metaIds: metasLigadas,
      priority,
      energy: energy || undefined,
      estimatedMinutes: estimate === "" ? undefined : Number(estimate),
      priceCents: preco?.cents,
      // Guarda o texto só quando ele é uma soma; um preço simples se
      // reconstrói sozinho a partir dos centavos.
      priceParts: precoTemPartes ? priceText.trim() : undefined,
      url: normalizeUrl(url),
      store: store.trim() || undefined,
      checklist,
    };
    if (task) {
      // Só vai o que foi mexido aqui. A tarefa pode ter mudado em outro aparelho
      // com a janela aberta, e regravar tudo desfaria aquilo em silêncio.
      const mudou = (campos: readonly (keyof typeof valoresIniciais)[]) =>
        campos.some((c) => JSON.stringify(atuais[c]) !== JSON.stringify(valoresIniciais[c]));
      const so = Object.fromEntries(
        (Object.keys(patch) as (keyof typeof patch)[])
          .filter((k) => mudou(ORIGEM[k]))
          .map((k) => [k, patch[k]])
      ) as Partial<typeof patch>;
      if (Object.keys(so).length > 0) updateTask(task.id, so);
      if (status !== valoresIniciais.status) mudarColuna(task.id, status);
    } else {
      const created = addTask({ ...patch, status, tags: [], dueDate: dueDate || null });
      updateTask(created.id, { checklist });
    }
    onClose();
  }

  function addChecklistItem() {
    const text = newItem.trim();
    if (!text) return;
    setChecklist((c) => [...c, { id: uuid(), label: text, completed: false }]);
    setNewItem("");
  }

  function toggleItem(id: string) {
    setChecklist((c) => {
      const next = c.map((i) => (i.id === id ? { ...i, completed: !i.completed } : i));
      if (next.length > 0 && next.every((i) => i.completed) && status !== "done") {
        // Sugere, nunca conclui sozinho.
        showToast("Todos os passos feitos. Marque a tarefa como Feito se ela acabou.");
      }
      return next;
    });
  }

  const opcoes: ItemDeMenu[] = task
    ? [
        {
          rotulo: "Duplicar",
          icone: "copiar",
          aoEscolher: () =>
            comRascunho(() => {
              duplicateTask(task.id);
              showToast("Tarefa duplicada.");
              onClose();
            }),
        },
        ...(task.recurrence && task.status !== "done"
          ? [
              {
                rotulo: "Pular ocorrência",
                icone: "pular" as const,
                aoEscolher: () =>
                  comRascunho(() => {
                    if (!skipRecurrence(task.id)) return;
                    showToast("Ocorrência pulada. O prazo foi para a próxima data.");
                    onClose();
                  }),
              },
            ]
          : []),
        {
          rotulo: "Arquivar",
          icone: "arquivar",
          aoEscolher: () =>
            comRascunho(() => {
              archiveTask(task.id);
              showToast("Tarefa arquivada.", () => restoreTask(task.id));
              onClose();
            }),
        },
        { rotulo: "Mover para lixeira", icone: "excluir", perigo: true, aoEscolher: () => setConfirmTrash(true) },
      ]
    : [];
  const rotulos = statusLabels(kind);

  return (
    <>
      <Modal
        title={task ? "Editar tarefa" : wishlist ? "Novo item" : "Nova tarefa"}
        onClose={tentarFechar}
        wide
        footer={
          <div className="flex items-center gap-2">
            <Menu rotulo="Mais ações da tarefa" itens={opcoes} />
            <button type="button" onClick={tentarFechar} className="botao ml-auto">
              Cancelar
            </button>
            <button type="submit" form="task-form" disabled={!topicId} className="botao botao-primario px-6">
              Salvar
            </button>
          </div>
        }
      >
        <form id="task-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="task-title" className="rotulo">
              Título
            </label>
            <input
              id="task-title"
              autoFocus={!task}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleError(false);
              }}
              aria-invalid={titleError}
              aria-describedby={titleError ? "task-title-erro" : undefined}
              className="campo"
            />
            {titleError && (
              <p id="task-title-erro" role="alert" className="mt-1.5 text-xs text-[var(--danger)]">
                A tarefa precisa de um título.
              </p>
            )}
            {execucao && !wishlist && <TempoDaTarefa execucao={execucao} feita={task?.status === "done"} className="mt-2" />}
          </div>

          {usaveis.length === 0 && !selectedTopic ? (
            <div className="rounded-2xl border border-[var(--borda-forte)] p-4">
              <p className="text-sm text-[var(--foreground)]">Toda tarefa mora em um projeto. Crie o primeiro e volte pra cá.</p>
              <button type="button" onClick={() => setCriandoProjeto(true)} className="botao mt-3">
                <Icone nome="adicionar" tamanho={18} />
                Criar projeto
              </button>
            </div>
          ) : (
            <div>
              <label htmlFor="task-topic" className="rotulo">
                Projeto
              </label>
              <select id="task-topic" value={topicId} onChange={(e) => setTopicId(e.target.value)} className="campo">
                {topics
                  // Excluído não é oferecido pra ninguém escolher. Só continua
                  // aparecendo se for JUSTAMENTE o desta tarefa, pra o campo não
                  // ficar em branco.
                  .filter((t) => !t.deletedAt || t.id === topicId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.deletedAt ? " (excluído)" : t.archivedAt ? " (arquivado)" : ""}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className={`grid grid-cols-2 gap-3 ${wishlist ? "sm:grid-cols-3" : ""}`}>
            <div>
              <label htmlFor="task-status" className="rotulo">
                Situação
              </label>
              <select
                id="task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="campo"
              >
                <option value="todo">{rotulos.todo}</option>
                <option value="doing">{rotulos.doing}</option>
                <option value="done">{rotulos.done}</option>
              </select>
            </div>
            <div>
              <label htmlFor="task-priority" className="rotulo">
                {wishlist ? "Quanto quero" : "Prioridade"}
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="campo"
              >
                {PRIORITY_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {priorityLabel(p, kind)}
                  </option>
                ))}
              </select>
            </div>
            {wishlist && (
              <div className="col-span-2 sm:col-span-1">
                <label htmlFor="task-due" className="rotulo">
                  Comprar até
                </label>
                <input id="task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="campo" />
              </div>
            )}
          </div>
          {!wishlist && (
            <div role="group" aria-label="Prazo">
              <p className="rotulo">Precisa ser concluída em</p>
              <CampoDePrazo
                id="task-due"
                valor={dueDate}
                hoje={today}
                comErro={prazoError}
                aoMudar={(dia) => {
                  setDueDate(dia);
                  setPrazoError(false);
                }}
              />
              {prazoError && (
                <p id="task-due-erro" role="alert" className="mt-1.5 text-xs text-[var(--danger)]">
                  Escolha o dia pra salvar. Toda tarefa precisa de um prazo.
                </p>
              )}
            </div>
          )}
          {task?.status === "done" && status === "doing" && !wishlist && (
            <p className="text-sm text-[var(--gelo)]">Ao salvar, a tarefa reabre e o cronômetro volta a contar.</p>
          )}

          {wishlist && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="task-price" className="rotulo">
                  Preço
                </label>
                <input
                  id="task-price"
                  placeholder="Ex.: multimídia 1.2k + mão de obra 300"
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  aria-invalid={priceInvalid}
                  aria-describedby="task-price-ajuda"
                  className="campo"
                />
                <p id="task-price-ajuda" className="mt-1.5 text-xs text-[var(--muted)]">
                  {priceInvalid ? (
                    <span className="text-[var(--danger)]">
                      Não consegui entender esse valor. Cada parte separada por “+” precisa ter só um número, como 1.500 ou
                      1.2k + 300.
                    </span>
                  ) : precoTemPartes ? (
                    <span className="text-[var(--foreground)]">
                      Total: <strong className="tabular-nums">{formatBRL(preco!.cents)}</strong> (
                      {preco!.parts.map((c) => formatBRL(c)).join(" + ")})
                    </span>
                  ) : (
                    "Pode somar as partes: 1.2k + 300. Escreva o que quiser no meio."
                  )}
                </p>
              </div>
              <div>
                <label htmlFor="task-store" className="rotulo">
                  Onde comprar
                </label>
                <input
                  id="task-store"
                  placeholder="Ex.: Mercado Livre, loja do bairro"
                  value={store}
                  onChange={(e) => setStore(e.target.value)}
                  className="campo"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="task-url" className="rotulo">
                  Link do produto
                </label>
                <input
                  id="task-url"
                  inputMode="url"
                  placeholder="Cole o link aqui"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="campo"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 [&>.basis-full]:mb-2">
            <Parte aberta={mostrarDescricao} chamada="Descrição" icone="editar" onAbrir={() => setMostrarDescricao(true)}>
              <label htmlFor="task-desc" className="rotulo">
                Descrição
              </label>
              <textarea
                id="task-desc"
                autoFocus={!description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="campo resize-y"
              />
            </Parte>

            <Parte aberta={mostrarPassos} chamada="Passos" icone="concluir" onAbrir={() => setMostrarPassos(true)}>
              <p className="rotulo">
                Passos{checklist.length > 0 && <span className="tabular-nums">, {done} de {checklist.length} feitos</span>}
              </p>
              <ul className="space-y-1">
                {checklist.map((item) => (
                  <li key={item.id} className="flex items-center rounded-xl bg-[var(--surface)]">
                    <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 text-[15px]">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => toggleItem(item.id)}
                        className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                      />
                      <span className={`min-w-0 break-words py-1.5 ${item.completed ? "text-[var(--muted)] line-through" : "text-[var(--foreground)]"}`}>
                        {item.label}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setChecklist((c) => c.filter((i) => i.id !== item.id))}
                      aria-label={`Remover passo: ${item.label}`}
                      className="botao botao-icone bg-transparent text-[var(--muted)]"
                    >
                      <Icone nome="fechar" tamanho={18} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <input
                  value={newItem}
                  onChange={(e) => setNewItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addChecklistItem();
                    }
                  }}
                  placeholder="Ex.: escrever o roteiro"
                  aria-label="Novo passo"
                  className="campo min-w-0"
                />
                <button type="button" onClick={addChecklistItem} aria-label="Adicionar passo" className="botao botao-icone">
                  <Icone nome="adicionar" />
                </button>
              </div>
            </Parte>

            {!wishlist && (
              <Parte aberta={mostrarRitmo} chamada="Estimativa e energia" icone="cronograma" onAbrir={() => setMostrarRitmo(true)}>
                <div role="group" aria-label="Estimativa">
                  <p className="rotulo">Estimativa</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ESTIMATE_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setEstimate(estimate === m ? "" : m)}
                        aria-pressed={estimate === m}
                        className="botao botao-menor"
                      >
                        {formatEstimate(m)}
                      </button>
                    ))}
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      placeholder="Outra, min"
                      value={ESTIMATE_PRESETS.includes(Number(estimate)) ? "" : estimate}
                      onChange={(e) => setEstimate(e.target.value === "" ? "" : Number(e.target.value))}
                      aria-label="Outra estimativa, em minutos"
                      className="campo campo-menor w-28 tabular-nums"
                    />
                  </div>
                </div>
                <div role="group" aria-label="Energia" className="mt-3">
                  <p className="rotulo">Energia</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ENERGY_ORDER.map((e) => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => setEnergy(energy === e ? "" : e)}
                        aria-pressed={energy === e}
                        className="botao botao-menor"
                      >
                        {ENERGY_LABEL[e]}
                      </button>
                    ))}
                  </div>
                </div>
              </Parte>
            )}

            {outrosProjetos.length > 0 && (
              <Parte aberta={mostrarExtras} chamada="Outro projeto" icone="link" onAbrir={() => setMostrarExtras(true)}>
                <ListaDeMarcar
                  titulo="Também aparece em"
                  ajuda="O projeto de cima continua sendo o principal."
                  itens={outrosProjetos.map((t) => ({ id: t.id, nome: t.name, cor: t.color }))}
                  marcados={extras}
                  onAlternar={(id) => setExtras((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))}
                />
              </Parte>
            )}

            {metasAtivas.length > 0 && (
              <Parte aberta={mostrarMetas} chamada="Meta" icone="metas" onAbrir={() => setMostrarMetas(true)}>
                <ListaDeMarcar
                  titulo="Conta pra meta"
                  ajuda="Concluir esta tarefa marca o dia como batido nas metas escolhidas."
                  itens={metasAtivas.map((m) => ({ id: m.id, nome: m.title, detalhe: `${m.dailyTarget} ${m.unit}/dia` }))}
                  marcados={metasLigadas}
                  onAlternar={(id) => setMetasLigadas((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))}
                />
              </Parte>
            )}
          </div>

          {task && (
            <p className="text-xs tabular-nums text-[var(--muted)]">
              Criada em {quando(task.createdAt)} · Atualizada em {quando(task.updatedAt)}
              {task.completedAt && ` · Concluída em ${quando(task.completedAt)}`}
            </p>
          )}
        </form>
      </Modal>

      {criandoProjeto && (
        <Modal title="Criar projeto" onClose={() => setCriandoProjeto(false)}>
          <NovoProjeto
            aoCancelar={() => setCriandoProjeto(false)}
            aoCriar={(t) => {
              setTopicId(t.id);
              setCriandoProjeto(false);
            }}
          />
        </Modal>
      )}

      {confirmTrash && task && (
        <ConfirmDialog
          title="Mover para lixeira"
          message={`A tarefa vai para a lixeira e pode ser restaurada depois. Ela não é apagada agora.${
            typeof task.market === "object" ? " No ZXP Market ela é excluída, para todo o time." : ""
          }`}
          confirmLabel="Mover para lixeira"
          danger
          onCancel={() => setConfirmTrash(false)}
          onConfirm={() => {
            trashTask(task.id);
            showToast("Tarefa movida para a lixeira.");
            setConfirmTrash(false);
            onClose();
          }}
        />
      )}

      {aoDescartar && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="O que foi digitado aqui ainda não foi salvo."
          confirmLabel="Descartar"
          danger
          onCancel={() => setAoDescartar(null)}
          onConfirm={() => {
            setAoDescartar(null);
            aoDescartar();
          }}
        />
      )}
    </>
  );
}

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Escolha múltipla com caixa de verdade: a linha inteira é a área de toque. */
function ListaDeMarcar({
  titulo,
  ajuda,
  itens,
  marcados,
  onAlternar,
}: {
  titulo: string;
  ajuda: string;
  itens: { id: string; nome: string; cor?: string; detalhe?: string }[];
  marcados: string[];
  onAlternar: (id: string) => void;
}) {
  return (
    <fieldset>
      <legend className="rotulo">
        {titulo}
        {marcados.length > 0 && `, ${marcados.length} ${marcados.length === 1 ? "marcado" : "marcados"}`}
      </legend>
      <p className="mb-2 text-xs text-[var(--muted)]">{ajuda}</p>
      <ul className="max-h-56 overflow-y-auto rounded-2xl border border-[var(--border)] p-1">
        {itens.map((item) => (
          <li key={item.id}>
            <label className="item cursor-pointer">
              <input
                type="checkbox"
                checked={marcados.includes(item.id)}
                onChange={() => onAlternar(item.id)}
                className="h-5 w-5 shrink-0 accent-[var(--accent)]"
              />
              {item.cor && (
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.cor }} />
              )}
              <span className="min-w-0 flex-1 break-words">{item.nome}</span>
              {item.detalhe && <span className="shrink-0 text-xs text-[var(--muted)]">{item.detalhe}</span>}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
