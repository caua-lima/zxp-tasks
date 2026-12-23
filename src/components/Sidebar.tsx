"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { ehDono } from "@/lib/acessos";
import { formatBRL } from "@/lib/money";
import { ACESSOS, ANALISE, Destino, PESSOAL, PRINCIPAIS, telaDoMenu, ViewKey } from "@/lib/navegacao";
import { calculateTopicProgress, contarEmAberto } from "@/lib/task-utils";
import { Task, Topic } from "@/lib/types";
import { isWishlist, wishlistTotals } from "@/lib/wishlist";
import { Serra } from "./altitude/Serra";
import { NovoProjeto } from "./NovoProjeto";
import { ConfirmDialog } from "./shared/ConfirmDialog";
import { useToast } from "./shared/Toast";
import { useCamada } from "./shared/useCamada";
import { Icone } from "./ui/Icone";
import { ItemDeMenu, Menu } from "./ui/Menu";
import { ZxpMark } from "./ZxpMark";

const SINCRONIA: Record<string, { cor: string; texto: string }> = {
  offline: { cor: "var(--muted)", texto: "Sem conexão, salvo aqui" },
  syncing: { cor: "var(--warning)", texto: "Sincronizando" },
  synced: { cor: "var(--success)", texto: "Sincronizado" },
  error: { cor: "var(--danger)", texto: "Não sincronizou" },
};

/**
 * Chave dos grupos que a pessoa FECHOU — por navegador, não sincroniza. Guardar
 * os fechados (e não os abertos) faz grupo novo, ou aparelho novo, nascer aberto:
 * nascendo fechado, os projetos pareciam ter sumido.
 */
const CHAVE_GRUPOS_FECHADOS = "zxp-tasks:sidebar-grupos-fechados";
/** Seção fixa pra tópico sem grupo (de antes deste recurso, ou grupo apagado). */
const SEM_GRUPO_ID = "sem-grupo";
const ARQUIVADOS_ID = "arquivados";

function lerGruposFechados(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const bruto = window.localStorage.getItem(CHAVE_GRUPOS_FECHADOS);
    return bruto ? new Set(JSON.parse(bruto)) : new Set();
  } catch {
    return new Set();
  }
}

function salvarGruposFechados(ids: Set<string>) {
  try {
    window.localStorage.setItem(CHAVE_GRUPOS_FECHADOS, JSON.stringify([...ids]));
  } catch {
    // Sem localStorage (aba privada, cota cheia): o grupo simplesmente volta
    // a nascer aberto da próxima vez — não é motivo pra quebrar nada.
  }
}

interface SidebarProps {
  selectedTopicId: string | null;
  onSelectTopic: (id: string | null) => void;
  /** `null` nas telas de marcos, que têm endereço próprio. */
  view: ViewKey | null;
  onChangeView: (view: ViewKey) => void;
  /** Só no celular, onde o menu é uma gaveta. */
  open: boolean;
  onClose: () => void;
  onOpenAccount: () => void;
}

/** O nome vira campo no lugar: Enter ou sair confirma, Esc desiste. */
function Renomear({
  valor,
  rotulo,
  aoConfirmar,
  aoSair,
}: {
  valor: string;
  rotulo: string;
  aoConfirmar: (nome: string) => void;
  aoSair: () => void;
}) {
  const [nome, setNome] = useState(valor);
  const desistiu = useRef(false);
  return (
    <input
      autoFocus
      value={nome}
      onChange={(e) => setNome(e.target.value)}
      onBlur={() => {
        if (!desistiu.current && nome.trim() && nome.trim() !== valor) aoConfirmar(nome.trim());
        aoSair();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          // O Esc aqui é do campo; sem isto, fecharia a gaveta junto.
          e.nativeEvent.stopImmediatePropagation();
          desistiu.current = true;
          e.currentTarget.blur();
        }
      }}
      aria-label={rotulo}
      className="campo min-w-0 flex-1"
    />
  );
}

function LinhaDeProjeto({
  topic,
  tasks,
  selecionado,
  aoAbrir,
  aoRenomear,
  aoExcluir,
}: {
  topic: Topic;
  tasks: Task[];
  selecionado: boolean;
  aoAbrir: () => void;
  aoRenomear: (nome: string) => void;
  aoExcluir: () => void;
}) {
  const [renomeando, setRenomeando] = useState(false);
  const ponto = (
    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: topic.color }} aria-hidden="true" />
  );
  if (renomeando) {
    return (
      <div className="flex items-center gap-3 py-1 pl-3 pr-1">
        {ponto}
        <Renomear
          valor={topic.name}
          rotulo={`Novo nome de ${topic.name}`}
          aoConfirmar={aoRenomear}
          aoSair={() => setRenomeando(false)}
        />
      </div>
    );
  }
  return (
    <div className="flex items-center">
      <button
        onClick={aoAbrir}
        onDoubleClick={() => setRenomeando(true)}
        aria-current={selecionado ? "page" : undefined}
        title={topic.name}
        className="item min-w-0 flex-1 py-1.5"
      >
        {ponto}
        <span className="min-w-0 flex-1">
          <span className="block truncate leading-tight">{topic.name}</span>
          <Andamento topic={topic} tasks={tasks} />
        </span>
      </button>
      <Menu
        rotulo={`Opções de ${topic.name}`}
        className="botao botao-icone bg-transparent text-[var(--muted)]"
        itens={[
          { rotulo: "Renomear", icone: "editar", aoEscolher: () => setRenomeando(true) },
          { rotulo: "Excluir", icone: "excluir", perigo: true, aoEscolher: aoExcluir },
        ]}
      />
    </div>
  );
}

function Andamento({ topic, tasks }: { topic: Topic; tasks: Task[] }) {
  const linha = "mt-0.5 block truncate text-xs font-normal tabular-nums text-[var(--muted)]";
  if (isWishlist(topic)) {
    const t = wishlistTotals(tasks, topic.id);
    if (t.itemsWanted + t.itemsBought === 0) return null;
    return (
      <span className={linha}>
        {formatBRL(t.wantedCents)} · {t.itemsWanted} {t.itemsWanted === 1 ? "item" : "itens"}
      </span>
    );
  }
  const p = calculateTopicProgress(tasks, topic.id);
  if (p.total === 0) return null;
  return (
    <span className={linha}>
      {p.done === p.total ? "Tudo feito" : `${p.total - p.done} em aberto`}
      {p.overdue > 0 && (
        <span className="ml-2 inline-flex items-center gap-1 align-bottom text-[var(--danger)]">
          <Icone nome="alerta" tamanho={14} />
          {p.overdue}
          <span className="sr-only">{p.overdue === 1 ? "atrasada" : "atrasadas"}</span>
        </span>
      )}
    </span>
  );
}

/** Título que abre e fecha uma parte do menu. */
function Secao({
  titulo,
  quantidade,
  aberta,
  aoAlternar,
  opcoes,
  children,
}: {
  titulo: string;
  quantidade?: number;
  aberta: boolean;
  aoAlternar: () => void;
  opcoes?: ItemDeMenu[];
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center">
        <button onClick={aoAlternar} aria-expanded={aberta} className="item min-w-0 flex-1 gap-2 text-[13px] font-semibold">
          <Icone nome={aberta ? "abrir" : "proximo"} tamanho={16} />
          <span className="min-w-0 truncate">{titulo}</span>
          {quantidade !== undefined && <span className="font-normal tabular-nums">{quantidade}</span>}
        </button>
        {opcoes && (
          <Menu
            rotulo={`Opções do grupo ${titulo}`}
            className="botao botao-icone bg-transparent text-[var(--muted)]"
            itens={opcoes}
          />
        )}
      </div>
      {aberta && children}
    </div>
  );
}

export function Sidebar({
  selectedTopicId,
  onSelectTopic,
  view,
  onChangeView,
  open,
  onClose,
  onOpenAccount,
}: SidebarProps) {
  const { topics, tasks, updateTopic, deleteTopic, groups, renameGroup, deleteGroup, syncStatus } = useApp();
  const { user, syncAvailable } = useAuth();
  const caminho = usePathname();
  const { showToast } = useToast();
  const gaveta = useRef<HTMLElement>(null);
  useCamada(gaveta, open, onClose);

  // Girou o aparelho ou alargou a janela: o menu passa a ser fixo, e a gaveta
  // aberta deixaria o foco preso nele.
  useEffect(() => {
    if (!open) return;
    const largo = window.matchMedia("(min-width: 768px)");
    largo.addEventListener("change", onClose);
    return () => largo.removeEventListener("change", onClose);
  }, [open, onClose]);

  const [fechados, setFechados] = useState<Set<string>>(lerGruposFechados);
  const [renomeandoGrupo, setRenomeandoGrupo] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<Topic | null>(null);
  const [criando, setCriando] = useState(false);
  const [analiseAberta, setAnaliseAberta] = useState(false);

  const ativos = topics.filter((t) => !t.archivedAt && !t.deletedAt);
  const arquivados = topics.filter((t) => t.archivedAt && !t.deletedAt);
  const ordenados = [...groups].sort((a, b) => a.order - b.order);
  const idsDeGrupo = new Set(ordenados.map((g) => g.id));

  // Uma seção por grupo, na ordem escolhida, mais "Outros" pro que ficou sem
  // grupo válido — nunca some um projeto por causa disso.
  const secoes = [
    ...ordenados.map((g) => ({ id: g.id, titulo: g.name, grupo: true, lista: ativos.filter((t) => t.groupId === g.id) })),
    {
      id: SEM_GRUPO_ID,
      // Sem nenhum grupo criado, "Outros" não diz nada: são todos os projetos.
      titulo: ordenados.length === 0 ? "Meus projetos" : "Outros",
      grupo: false,
      lista: ativos.filter((t) => !t.groupId || !idsDeGrupo.has(t.groupId)),
    },
  ].filter((s) => s.lista.length > 0);

  function alternarGrupo(id: string) {
    setFechados((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(id)) novo.add(id);
      salvarGruposFechados(novo);
      return novo;
    });
  }

  function abrirProjeto(id: string | null) {
    onSelectTopic(id);
    onClose();
  }

  const atual = telaDoMenu(view);
  const naAnalise = ANALISE.some((d) => d.view === atual);
  const emAberto = contarEmAberto(tasks, topics);
  const pendentes = excluindo ? contarEmAberto(tasks.filter((t) => t.topicId === excluindo.id), topics) : 0;

  const botaoDe = (d: Destino) => (
    <button
      key={d.view}
      onClick={() => {
        onChangeView(d.view);
        onClose();
      }}
      aria-current={atual === d.view ? "page" : undefined}
      className="item"
    >
      <Icone nome={d.icone} />
      {d.rotulo}
    </button>
  );

  return (
    <>
      {open && <div onClick={onClose} className="fixed inset-0 z-30 bg-[#050a14]/75 md:hidden" />}
      <aside
        ref={gaveta}
        tabIndex={-1}
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-label="Menu"
        className={`${open ? "flex" : "hidden"} fixed inset-y-0 left-0 z-40 h-full w-[min(320px,88vw)] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--sidebar)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)] outline-none md:static md:flex md:w-60`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <ZxpMark size={34} />
            <div className="min-w-0">
              <p className="titulo-secao text-[var(--foreground)]">ZXP Tasks</p>
              <p className="text-xs tabular-nums text-[var(--muted)]">
                {emAberto === 0 ? "Nada em aberto" : `${emAberto} em aberto`}
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Fechar menu" className="botao botao-icone bg-transparent md:hidden">
            <Icone nome="fechar" />
          </button>
        </div>

        {/* Menu e projetos rolam juntos: cada um com a sua rolagem deixava, em tela de
            notebook, uma fresta de uma linha pros projetos. */}
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
          <nav aria-label="Telas" className="space-y-0.5">
            {PRINCIPAIS.map(botaoDe)}
            {ehDono(user) && botaoDe(ACESSOS)}
            <Secao
              titulo="Análise"
              aberta={analiseAberta || naAnalise}
              aoAlternar={() => setAnaliseAberta((v) => !(v || naAnalise))}
            >
              <div className="space-y-0.5">{ANALISE.map(botaoDe)}</div>
            </Secao>
            <p className="px-3 pb-1 pt-2 text-[13px] font-semibold text-[var(--muted)]">Pessoal</p>
            <div className="grid grid-cols-[auto_1fr] gap-1">
              {PESSOAL.map((r) => (
                <Link
                  key={r.href}
                  href={r.href}
                  onClick={onClose}
                  aria-current={caminho === r.href || caminho.startsWith(`${r.href}/`) ? "page" : undefined}
                  className="item gap-1.5 px-2 text-sm"
                >
                  <Icone nome={r.icone} tamanho={18} />
                  {r.rotulo}
                </Link>
              ))}
            </div>
          </nav>

          <section aria-label="Projetos" className="mt-3 border-t border-[var(--border)] pt-2">
            {secoes.map(({ id, titulo, grupo, lista }) =>
              renomeandoGrupo === id ? (
                <div key={id} className="px-1 py-1">
                  <Renomear
                    valor={titulo}
                    rotulo={`Novo nome do grupo ${titulo}`}
                    aoConfirmar={(nome) => renameGroup(id, nome)}
                    aoSair={() => setRenomeandoGrupo(null)}
                  />
                </div>
              ) : (
                <Secao
                  key={id}
                  titulo={titulo}
                  quantidade={lista.length}
                  aberta={!fechados.has(id)}
                  aoAlternar={() => alternarGrupo(id)}
                  opcoes={
                    grupo
                      ? [
                          { rotulo: "Renomear grupo", icone: "editar", aoEscolher: () => setRenomeandoGrupo(id) },
                          {
                            rotulo: "Excluir grupo",
                            icone: "excluir",
                            perigo: true,
                            dica: "Os projetos continuam existindo",
                            aoEscolher: () => {
                              deleteGroup(id);
                              showToast(`Grupo "${titulo}" excluído. Os projetos continuam existindo.`);
                            },
                          },
                        ]
                      : undefined
                  }
                >
                  {lista.map((topic) => (
                    <LinhaDeProjeto
                      key={topic.id}
                      topic={topic}
                      tasks={tasks}
                      selecionado={selectedTopicId === topic.id}
                      aoAbrir={() => abrirProjeto(topic.id)}
                      aoRenomear={(name) => updateTopic(topic.id, { name })}
                      aoExcluir={() => setExcluindo(topic)}
                    />
                  ))}
                </Secao>
              )
            )}

            {arquivados.length > 0 && (
              <Secao
                titulo="Arquivados"
                quantidade={arquivados.length}
                aberta={!fechados.has(ARQUIVADOS_ID)}
                aoAlternar={() => alternarGrupo(ARQUIVADOS_ID)}
              >
                {arquivados.map((topic) => (
                  <button
                    key={topic.id}
                    onClick={() => abrirProjeto(topic.id)}
                    aria-current={selectedTopicId === topic.id ? "page" : undefined}
                    className="item"
                  >
                    <Icone nome="arquivar" tamanho={18} />
                    <span className="min-w-0 truncate">{topic.name}</span>
                  </button>
                ))}
              </Secao>
            )}
          </section>
        </div>

        <div className="relative border-t border-[var(--border)] pb-[env(safe-area-inset-bottom)]">
          {criando ? (
            <div className="max-h-[60dvh] overflow-y-auto p-3">
              <NovoProjeto
                aoCancelar={() => setCriando(false)}
                aoCriar={(topic) => {
                  setCriando(false);
                  // Criado dentro de um grupo fechado, nasceria escondido.
                  const grupo = topic.groupId ?? SEM_GRUPO_ID;
                  if (fechados.has(grupo)) alternarGrupo(grupo);
                  abrirProjeto(topic.id);
                }}
              />
            </div>
          ) : (
            <>
              <div className="relative h-16 [@media(max-height:860px)]:hidden">
                <Serra versao="ampla" className="[mask-image:linear-gradient(to_bottom,transparent,black_60%)]" />
              </div>
              <div className="space-y-1 p-2">
                <button onClick={() => setCriando(true)} className="botao w-full">
                  <Icone nome="adicionar" tamanho={18} />
                  Novo projeto
                </button>
                {syncAvailable && (
                  <button onClick={onOpenAccount} className="item py-1.5">
                    <Icone nome="conta" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm leading-tight">{user ? user.email : "Entrar"}</span>
                      {user && (
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs font-normal text-[var(--muted)]">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: SINCRONIA[syncStatus].cor }}
                            aria-hidden="true"
                          />
                          {SINCRONIA[syncStatus].texto}
                        </span>
                      )}
                    </span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </aside>

      {excluindo && (
        <ConfirmDialog
          title="Excluir projeto"
          message={
            pendentes > 0
              ? `"${excluindo.name}" ainda tem ${pendentes} ${pendentes === 1 ? "tarefa em aberto" : "tarefas em aberto"}. Elas vão pra lixeira e podem ser restauradas.`
              : `As tarefas de "${excluindo.name}" vão pra lixeira e podem ser restauradas.`
          }
          confirmLabel="Excluir projeto"
          danger
          onCancel={() => setExcluindo(null)}
          onConfirm={() => {
            deleteTopic(excluindo.id);
            if (selectedTopicId === excluindo.id) onSelectTopic(null);
            setExcluindo(null);
            showToast("Projeto excluído. As tarefas estão na lixeira.");
          }}
        />
      )}
    </>
  );
}
