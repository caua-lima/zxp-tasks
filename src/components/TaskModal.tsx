"use client";

import { useEffect, useMemo, useState } from "react";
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
import { Modal } from "./shared/Modal";
import { ConfirmDialog } from "./shared/ConfirmDialog";
import { useToast } from "./shared/Toast";

interface TaskModalProps {
  task: Task | null;
  defaultTopicId: string | null;
  defaultStatus: TaskStatus;
  onClose: () => void;
}

const field =
  "w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm text-[var(--foreground)] outline-none focus:border-[var(--focus)] [color-scheme:dark]";
const label = "mb-1 block text-xs font-medium text-[var(--muted)]";

export function TaskModal({ task, defaultTopicId, defaultStatus, onClose }: TaskModalProps) {
  const {
    topics,
    metas,
    addTask,
    updateTask,
    trashTask,
    archiveTask,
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
  const [topicId, setTopicId] = useState(task?.topicId ?? defaultTopicId ?? topics[0]?.id ?? "");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? defaultStatus);
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "medium");
  const [energy, setEnergy] = useState<TaskEnergy | "">(task?.energy ?? "");
  const [estimate, setEstimate] = useState<number | "">(task?.estimatedMinutes ?? "");
  /**
   * Tags e recorrência saíram do formulário — quase nenhuma tarefa usava, e
   * o campo em toda tarefa custava mais atenção do que devolvia. Os valores
   * continuam sendo lidos da tarefa e regravados como estão: tirar o campo
   * da tela não pode apagar o que já estava salvo em quem usa.
   */
  const tags = task?.tags ?? [];
  const recurrence = task?.recurrence ?? null;
  const [checklist, setChecklist] = useState<ChecklistItem[]>(task?.checklist ?? []);
  const [newItem, setNewItem] = useState("");
  // Campos que a maioria das tarefas não usa nascem fechados. Se a tarefa
  // já tem conteúdo neles, abrem sozinhos — senão sumiriam da edição.
  const [mostrarDescricao, setMostrarDescricao] = useState((task?.description ?? "") !== "");
  const [mostrarPassos, setMostrarPassos] = useState((task?.checklist ?? []).length > 0);
  const [extras, setExtras] = useState<string[]>(task?.extraTopicIds ?? []);
  // Ao CRIAR, a lista de outros projetos já vem aberta: escondida atrás de um
  // link pequeno, quem cria a tarefa de dentro de um projeto nem ficava
  // sabendo que dava pra colocá-la em mais de um. Ao editar, só abre sozinha
  // se a tarefa já está em outros — senão é ruído em toda edição.
  const [mostrarExtras, setMostrarExtras] = useState(
    !task || (task.extraTopicIds ?? []).length > 0
  );
  const [metasLigadas, setMetasLigadas] = useState<string[]>(task?.metaIds ?? []);
  const [mostrarMetas, setMostrarMetas] = useState((task?.metaIds ?? []).length > 0);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [priceText, setPriceText] = useState(
    task?.priceParts ?? (task?.priceCents !== undefined ? centsToInput(task.priceCents) : "")
  );
  const [url, setUrl] = useState(task?.url ?? "");
  const [store, setStore] = useState(task?.store ?? "");
  const [confirmDescartar, setConfirmDescartar] = useState(false);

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

  const sujo = useMemo(() => {
    const atuais = {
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
    return JSON.stringify(atuais) !== JSON.stringify(valoresIniciais);
  }, [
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
    valoresIniciais,
  ]);

  /**
   * Fechar sem salvar é fácil demais de fazer sem querer — Esc, tocar fora
   * do modal, ou trocar de aba. Só interrompe quando há algo pra perder;
   * uma tarefa aberta e fechada sem mexer não precisa de confirmação nenhuma.
   */
  function tentarFechar() {
    if (sujo) setConfirmDescartar(true);
    else onClose();
  }

  useEffect(() => {
    if (!sujo) return;
    function avisar(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sujo]);

  const done = checklist.filter((c) => c.completed).length;

  // O tipo da pasta escolhida no formulário decide os rótulos e os campos —
  // trocar o tópico no meio da edição troca a cara do modal na hora.
  const selectedTopic = topics.find((t) => t.id === topicId);
  // Só projetos ativos e diferentes do principal entram como extra.
  const outrosProjetos = topics.filter((t) => !t.archivedAt && !t.deletedAt && t.id !== topicId);
  const metasAtivas = metas.filter((m) => !m.archivedAt);
  const kind = topicKind(selectedTopic);
  const wishlist = kind === "wishlist";
  const preco = priceText.trim() === "" ? null : parseValorComposto(priceText);
  const priceInvalid = priceText.trim() !== "" && preco === null;
  // Só vale mostrar a conta quando ela realmente foi uma conta.
  const precoTemPartes = (preco?.parts.length ?? 0) > 1;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setTitleError(true);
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
      tags,
      checklist,
      recurrence: recurrence ?? undefined,
    };
    if (task) {
      updateTask(task.id, patch);
      if (status !== task.status) mudarColuna(task.id, status);
    } else {
      const created = addTask({ ...patch, status, dueDate: dueDate || null });
      updateTask(created.id, { checklist, recurrence: recurrence ?? undefined });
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

  return (
    <>
      <Modal
        title={task ? "Editar tarefa" : "Nova tarefa"}
        onClose={tentarFechar}
        wide
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {task && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      duplicateTask(task.id);
                      showToast("Tarefa duplicada.");
                      onClose();
                    }}
                    className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface)]"
                  >
                    Duplicar
                  </button>
                  {task.recurrence && task.status !== "done" && (
                    <button
                      type="button"
                      onClick={() => {
                        if (skipRecurrence(task.id)) {
                          showToast("Ocorrência pulada. O prazo foi para a próxima data.");
                          onClose();
                        }
                      }}
                      className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface)]"
                    >
                      Pular ocorrência
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      archiveTask(task.id);
                      showToast("Tarefa arquivada.");
                      onClose();
                    }}
                    className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface)]"
                  >
                    Arquivar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmTrash(true)}
                    className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--surface)]"
                  >
                    Mover para lixeira
                  </button>
                </>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={tentarFechar}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-[var(--muted)] hover:bg-[var(--surface)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="task-form"
                disabled={!topicId}
                className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-dark)] disabled:opacity-40"
              >
                Salvar
              </button>
            </div>
          </div>
        }
      >
        <form id="task-form" onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="task-title" className={label}>
              Título
            </label>
            <input
              id="task-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleError(false);
              }}
              aria-invalid={titleError}
              className={field}
            />
            {titleError && (
              <p className="mt-1 text-xs text-[var(--danger)]">
                A tarefa precisa de um título.
              </p>
            )}
          </div>

          {mostrarDescricao ? (
            <div>
              <label htmlFor="task-desc" className={label}>
                Descrição
              </label>
              <textarea
                id="task-desc"
                autoFocus
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className={`${field} resize-none`}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setMostrarDescricao(true)}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              + Adicionar descrição
            </button>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-topic" className={label}>
                Tópico
              </label>
              <select
                id="task-topic"
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                className={field}
              >
                {topics.length === 0 && <option value="">Crie um tópico primeiro</option>}
                {topics
                  // Um tópico excluído não é oferecido pra ninguém escolher —
                  // só continua aparecendo se for JUSTAMENTE o desta tarefa,
                  // pra o campo não ficar em branco quando o tópico dela sumiu.
                  .filter((t) => !t.deletedAt || t.id === topicId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.deletedAt ? " (excluído)" : ""}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-priority" className={label}>
                {wishlist ? "Quanto quero" : "Prioridade"}
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={field}
              >
                {PRIORITY_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {priorityLabel(p, kind)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-due" className={label}>
                {wishlist ? "Comprar até (opcional)" : "Prazo"}
              </label>
              <input
                id="task-due"
                type="date"
                value={dueDate ?? ""}
                onChange={(e) => setDueDate(e.target.value)}
                className={field}
              />
            </div>
            <div>
              <label htmlFor="task-status" className={label}>
                Status
              </label>
              <select
                id="task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className={field}
              >
                <option value="todo">{statusLabels(kind).todo}</option>
                <option value="doing">{statusLabels(kind).doing}</option>
                <option value="done">{statusLabels(kind).done}</option>
              </select>
            </div>
          </div>

          {outrosProjetos.length > 0 &&
            (mostrarExtras ? (
              <ListaDeMarcar
                titulo="Também aparece em"
                ajuda="A tarefa fica visível nesses projetos também. O de cima continua sendo o principal."
                itens={outrosProjetos.map((t) => ({
                  id: t.id,
                  nome: t.name,
                  cor: t.color,
                }))}
                marcados={extras}
                onAlternar={(id) =>
                  setExtras((atuais) =>
                    atuais.includes(id)
                      ? atuais.filter((x) => x !== id)
                      : [...atuais, id]
                  )
                }
              />
            ) : (
              <button
                type="button"
                onClick={() => setMostrarExtras(true)}
                className="block text-xs font-medium text-[var(--accent)] hover:underline"
              >
                + Adicionar a outro projeto
              </button>
            ))}

          {metasAtivas.length > 0 &&
            (mostrarMetas ? (
              <ListaDeMarcar
                titulo="Ajuda nas metas"
                ajuda="Concluir esta tarefa marca o dia como batido nas metas escolhidas."
                itens={metasAtivas.map((m) => ({
                  id: m.id,
                  nome: m.title,
                  detalhe: `${m.dailyTarget} ${m.unit}/dia`,
                }))}
                marcados={metasLigadas}
                onAlternar={(id) =>
                  setMetasLigadas((atuais) =>
                    atuais.includes(id)
                      ? atuais.filter((x) => x !== id)
                      : [...atuais, id]
                  )
                }
              />
            ) : (
              <button
                type="button"
                onClick={() => setMostrarMetas(true)}
                className="block text-xs font-medium text-[var(--accent)] hover:underline"
              >
                + Ligar a uma meta
              </button>
            ))}

          {wishlist && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="task-price" className={label}>
                  Preço
                </label>
                <input
                  id="task-price"
                  placeholder="Ex: multimídia 1.2k + mão de obra 300"
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  aria-invalid={priceInvalid}
                  aria-describedby="task-price-ajuda"
                  className={`${field} ${priceInvalid ? "border-[var(--danger)]" : ""}`}
                />
                <p id="task-price-ajuda" className="mt-1 text-[11px] text-[var(--muted)]">
                  {priceInvalid ? (
                    <span className="text-[var(--danger)]">
                      Não consegui entender esse valor — cada parte separada por &ldquo;+&rdquo;
                      precisa ter só um número. Escreva algo como 1.500 ou 1.2k + 300.
                    </span>
                  ) : precoTemPartes ? (
                    <span className="text-[var(--foreground)]">
                      Total: <strong className="tabular-nums">{formatBRL(preco!.cents)}</strong>{" "}
                      ({preco!.parts.map((c) => formatBRL(c)).join(" + ")})
                    </span>
                  ) : (
                    "Pode somar as partes: 1.2k + 300. Escreva o que quiser no meio."
                  )}
                </p>
              </div>
              <div>
                <label htmlFor="task-store" className={label}>
                  Onde comprar
                </label>
                <input
                  id="task-store"
                  placeholder="Ex: Mercado Livre, loja do bairro"
                  value={store}
                  onChange={(e) => setStore(e.target.value)}
                  className={field}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="task-url" className={label}>
                  Link do produto
                </label>
                <input
                  id="task-url"
                  inputMode="url"
                  placeholder="Cole o link aqui"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className={field}
                />
              </div>
            </div>
          )}

          <div className={wishlist ? "hidden" : undefined}>
            <span className={label}>Estimativa</span>
            <div className="flex flex-wrap gap-1.5">
              {ESTIMATE_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setEstimate(estimate === m ? "" : m)}
                  aria-pressed={estimate === m}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                    estimate === m
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--surface)]"
                  }`}
                >
                  {formatEstimate(m)}
                </button>
              ))}
              <input
                type="number"
                min={1}
                placeholder="min"
                value={ESTIMATE_PRESETS.includes(Number(estimate)) ? "" : estimate}
                onChange={(e) => setEstimate(e.target.value === "" ? "" : Number(e.target.value))}
                aria-label="Estimativa personalizada em minutos"
                className={`${field} w-24 tabular-nums`}
              />
            </div>
          </div>

          <div className={wishlist ? "hidden" : undefined}>
            <span className={label}>Energia</span>
            <div className="flex flex-wrap gap-1.5">
              {ENERGY_ORDER.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEnergy(energy === e ? "" : e)}
                  aria-pressed={energy === e}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                    energy === e
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--surface)]"
                  }`}
                >
                  {ENERGY_LABEL[e]}
                </button>
              ))}
            </div>
          </div>

          {!mostrarPassos ? (
            <button
              type="button"
              onClick={() => setMostrarPassos(true)}
              className="block text-xs font-medium text-[var(--accent)] hover:underline"
            >
              + Quebrar em passos
            </button>
          ) : (
          <div>
            <span className={label}>
              Passos{" "}
              {checklist.length > 0 && (
                <span className="tabular-nums text-[var(--muted)]">
                  — {done}/{checklist.length} feitos
                </span>
              )}
            </span>
            <p className="mb-2 text-[11px] text-[var(--muted)]">
              Para tarefas grandes demais pra marcar de uma vez. Ex: &ldquo;Gravar
              aula&rdquo; vira roteiro, gravar, editar — e você vê o quanto já andou
              sem precisar criar três tarefas.
            </p>
            <ul className="mb-2 space-y-1">
              {checklist.map((item) => (
                <li key={item.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => toggleItem(item.id)}
                    id={`chk-${item.id}`}
                    className="accent-[var(--accent)]"
                  />
                  <label
                    htmlFor={`chk-${item.id}`}
                    className={`flex-1 text-sm ${
                      item.completed
                        ? "text-[var(--muted)] line-through"
                        : "text-[var(--foreground)]"
                    }`}
                  >
                    {item.label}
                  </label>
                  <button
                    type="button"
                    onClick={() => setChecklist((c) => c.filter((i) => i.id !== item.id))}
                    aria-label={`Remover item ${item.label}`}
                    className="px-1 text-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex gap-1.5">
              <input
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addChecklistItem();
                  }
                }}
                placeholder="Ex: escrever o roteiro"
                aria-label="Novo passo"
                className={field}
              />
              <button
                type="button"
                onClick={addChecklistItem}
                className="shrink-0 rounded-md border border-[var(--border)] px-3 text-sm text-[var(--muted)] hover:bg-[var(--surface)]"
              >
                +
              </button>
            </div>
          </div>
          )}

          {task && (
            <p className="pt-1 text-[11px] text-[var(--muted)]">
              Criada em {new Date(task.createdAt).toLocaleString("pt-BR")} · Atualizada em{" "}
              {new Date(task.updatedAt).toLocaleString("pt-BR")}
              {task.completedAt &&
                ` · Concluída em ${new Date(task.completedAt).toLocaleString("pt-BR")}`}
            </p>
          )}
        </form>
      </Modal>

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

      {confirmDescartar && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="O que foi digitado aqui ainda não foi salvo."
          confirmLabel="Descartar"
          danger
          onCancel={() => setConfirmDescartar(false)}
          onConfirm={() => {
            setConfirmDescartar(false);
            onClose();
          }}
        />
      )}
    </>
  );
}

/**
 * Lista de marcar com caixa de seleção de verdade.
 *
 * Antes isto era uma fileira de pílulas que ficavam azuis quando marcadas:
 * parecia botão de ação, não escolha múltipla, e com mais de três projetos
 * virava uma sopa onde não dava pra ver o que estava marcado sem ler item por
 * item. A linha inteira é a área de toque — no celular, acertar uma pílula de
 * 24px de altura é uma briga.
 */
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
    <div>
      <span className={label}>
        {titulo}
        {marcados.length > 0 && (
          <span className="ml-1.5 font-normal text-[var(--accent)]">
            {marcados.length} {marcados.length === 1 ? "marcado" : "marcados"}
          </span>
        )}
      </span>
      <p className="mb-2 text-[11px] text-[var(--muted)]">{ajuda}</p>
      <ul className="max-h-48 space-y-0.5 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-1">
        {itens.map((item) => {
          const marcado = marcados.includes(item.id);
          return (
            <li key={item.id}>
              <label
                className={`flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm transition ${
                  marcado
                    ? "bg-[var(--surface2)] text-[var(--foreground)]"
                    : "text-[var(--muted)] hover:bg-[var(--surface2)]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={marcado}
                  onChange={() => onAlternar(item.id)}
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                {item.cor && (
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.cor }}
                  />
                )}
                <span className="min-w-0 flex-1 truncate">{item.nome}</span>
                {item.detalhe && (
                  <span className="shrink-0 text-[11px] text-[var(--muted)]">
                    {item.detalhe}
                  </span>
                )}
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
