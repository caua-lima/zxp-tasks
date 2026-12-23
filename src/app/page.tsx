"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppProvider, useApp } from "@/context/AppContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ExecucaoProvider, useExecucao } from "@/context/ExecucaoContext";
import { NavegacaoInferior } from "@/components/NavegacaoInferior";
import { Sidebar } from "@/components/Sidebar";
import { MindMap } from "@/components/MindMap";
import { TopBar } from "@/components/TopBar";
import { Icone } from "@/components/ui/Icone";
import { TodayView } from "@/components/today/TodayView";
import { ResumoDosProjetos } from "@/components/schedule/ResumoDosProjetos";
import { ScheduleView } from "@/components/schedule/ScheduleView";
import { GoalsView } from "@/components/goals/GoalsView";
import { WeeklyReview } from "@/components/review/WeeklyReview";
import { RelatorioView } from "@/components/report/RelatorioView";
import { MetasView } from "@/components/metas/MetasView";
import { AcessosView } from "@/components/acessos/AcessosView";
import { ConexaoMarcos } from "@/components/marcos/ConexaoMarcos";
import { ProjectView } from "@/components/projects/ProjectView";
import { TaskModal } from "@/components/TaskModal";
import { DataPanel } from "@/components/shared/DataPanel";
import { AccountPanel } from "@/components/shared/AccountPanel";
import { CommandPalette, Command } from "@/components/shared/CommandPalette";
import { ShortcutsHelp } from "@/components/shared/ShortcutsHelp";
import { ToastProvider } from "@/components/shared/Toast";
import { PuxarParaRecarregar } from "@/components/shared/PuxarParaRecarregar";
import { PortaDeEntrada } from "@/components/shared/PortaDeEntrada";
import { temCamadaAberta } from "@/components/shared/modal-stack";
import { ehDono } from "@/lib/acessos";
import { Acao, ACESSOS, DESTINOS, lerTecla, nomeDaTela, PESSOAL, teclaDoDestino, ViewKey } from "@/lib/navegacao";
import { SortKey, TaskFilters } from "@/lib/task-filters";
import { Task } from "@/lib/types";

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/**
 * O quadro na tela continua funcionando (fica em memória), mas algo no
 * armazenamento deste navegador não está bem — silenciar isso é o que fazia
 * um board corrompido virar vazio sem ninguém notar.
 */
function AvisoDeArmazenamento({
  tipo,
}: {
  tipo: "corrompido" | "cota-excedida" | "indisponivel" | "desconhecido";
}) {
  const texto: Record<typeof tipo, string> = {
    corrompido:
      "O que estava salvo neste navegador ficou ilegível. O app abriu vazio, mas uma cópia do conteúdo original foi guardada — exporte os dados (Dados > Exportar) assim que puder pra não depender só dela.",
    "cota-excedida":
      "O armazenamento deste navegador está cheio. As últimas alterações podem não ter sido salvas aqui — exporte um backup e considere apagar backups antigos em Dados.",
    indisponivel:
      "Não consegui salvar neste navegador agora (aba anônima, armazenamento bloqueado). O que você fizer nesta sessão pode se perder ao fechar a aba.",
    desconhecido:
      "Não consegui salvar as últimas alterações neste navegador. Exporte um backup em Dados pra não correr risco.",
  };
  return (
    <div
      role="alert"
      className="flex items-start gap-2 border-b border-[var(--warning)] bg-[var(--surface2)] px-4 py-2.5 text-sm text-[var(--foreground)]"
    >
      <Icone nome="alerta" className="text-[var(--warning)]" />
      {texto[tipo]}
    </div>
  );
}

/** Sem isto, a conta que ainda está chegando da nuvem parece uma conta vazia. */
function AvisoDeCarga({ falhou }: { falhou: boolean }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 border-b border-[var(--border)] bg-[var(--surface2)] px-4 py-2.5 text-sm text-[var(--foreground)]"
    >
      {falhou && <Icone nome="alerta" className="text-[var(--warning)]" />}
      {falhou
        ? "Suas tarefas ainda não chegaram da nuvem. Elas não foram apagadas, e o app continua tentando."
        : "Carregando suas tarefas…"}
    </div>
  );
}

/**
 * As telas de marcos têm endereço próprio e voltam pra cá dizendo o que abrir
 * (`/?tela=metas`, `/?projeto=<id>`). Só roda no navegador: quem renderiza isto
 * é a porta de entrada, depois do login.
 */
function destinoDaUrl(): { tela: ViewKey; projeto: string | null } {
  const q = new URLSearchParams(window.location.search);
  const projeto = q.get("projeto");
  if (projeto) return { tela: "project", projeto };
  return { tela: DESTINOS.find((d) => d.view === q.get("tela"))?.view ?? "schedule", projeto: null };
}

function HomeInner() {
  const router = useRouter();
  const { topics, tasks, ready, getLastOpenedTaskId, storageError, primeiraCarga } = useApp();
  const { concluir } = useExecucao();
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(() => destinoDaUrl().projeto);
  const { user } = useAuth();
  const [telaPedida, setView] = useState<ViewKey>(() => destinoDaUrl().tela);
  // O menu já não oferece Acessos a quem não é dono; pelo endereço também não abre.
  const view = telaPedida === "acessos" && !ehDono(user) ? "schedule" : telaPedida;

  // Lido o destino, a URL volta a ser "/": recarregar não pode prender na tela antiga.
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, "", "/");
  }, []);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const fecharMenu = useCallback(() => setSidebarOpen(false), []);
  const [filters, setFilters] = useState<TaskFilters>({});
  const [sortKey, setSortKey] = useState<SortKey>("priority");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [quickTask, setQuickTask] = useState<Task | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);

  /** Cartão que o quadro do projeto deve mostrar ao abrir. */
  const [tarefaNoQuadro, setTarefaNoQuadro] = useState<string | undefined>();
  const abrirProjeto = useCallback((id: string, tarefa?: string) => {
    setSelectedTopicId(id);
    setTarefaNoQuadro(tarefa);
    setView("project");
  }, []);

  const selectedTopic = topics.find((t) => t.id === selectedTopicId);

  const title = view === "project" ? (selectedTopic?.name ?? "Projeto") : nomeDaTela(view);

  const openNewTask = useCallback(() => {
    setQuickTask(null);
    setQuickOpen(true);
  }, []);

  const openTask = useCallback((task: Task) => {
    setQuickTask(task);
    setQuickOpen(true);
  }, []);

  // O listener é preso uma vez; o que cada ação faz agora vem por aqui.
  const executar = useRef<(acao: Acao) => boolean>(() => false);
  useEffect(() => {
    /** `false` = não havia o que fazer, e a tecla continua sendo do navegador. */
    executar.current = (acao) => {
      if (typeof acao === "object") setView(acao.ir);
      else if (acao === "buscar") setPaletteOpen(true);
      else if (acao === "nova") openNewTask();
      else if (acao === "ajuda") setHelpOpen(true);
      else {
        const lastId = getLastOpenedTaskId();
        const task = lastId ? tasks.find((t) => t.id === lastId && !t.deletedAt) : undefined;
        if (!task) return false;
        if (acao === "editar") openTask(task);
        else if (task.status !== "done") concluir({ taskId: task.id });
      }
      return true;
    };
  });

  useEffect(() => {
    let prefixoMs: number | null = null;
    function onKey(e: KeyboardEvent) {
      const r = lerTecla(e, {
        digitando: isTyping(e.target),
        camadaAberta: temCamadaAberta(),
        prefixoMs,
        agoraMs: e.timeStamp,
      });
      prefixoMs = r.prefixoMs;
      if (r.acao && executar.current(r.acao)) e.preventDefault();
    }
    const esquecer = () => {
      prefixoMs = null;
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("blur", esquecer);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", esquecer);
    };
  }, []);

  const commands: Command[] = useMemo(
    () => [
      { id: "new", label: "Nova tarefa", hint: "N", run: openNewTask },
      ...DESTINOS.filter((d) => d !== ACESSOS || ehDono(user)).map((d) => ({
        id: d.view,
        label: `Ir para ${d.rotulo}`,
        hint: teclaDoDestino(d),
        run: () => setView(d.view),
      })),
      ...PESSOAL.map((r) => ({ id: r.href, label: `Ir para ${r.rotulo}`, run: () => router.push(r.href) })),
      { id: "sos", label: "Estou com vontade agora", run: () => router.push("/ajuda?sos=1") },
      { id: "data", label: "Abrir dados e backup", run: () => setDataOpen(true) },
      {
        id: "account",
        label: user ? "Abrir conta" : "Entrar",
        run: () => setAccountOpen(true),
      },
      { id: "help", label: "Mostrar atalhos", hint: "?", run: () => setHelpOpen(true) },
      ...topics
        .filter((t) => !t.archivedAt && !t.deletedAt)
        .map((t) => ({
          id: `topic-${t.id}`,
          label: `Abrir projeto: ${t.name}`,
          hint: "Projeto",
          run: () => abrirProjeto(t.id),
        })),
    ],
    [abrirProjeto, openNewTask, router, topics, user]
  );

  if (!ready) return null;

  const filterMode: "full" | "priority" | "none" =
    view === "mindmap"
      ? "full"
      : view === "today"
        ? "priority"
        : "none";

  return (
    <div className="flex h-dvh w-full">
      <ConexaoMarcos />
      <Sidebar
        selectedTopicId={selectedTopicId}
        onSelectTopic={(id) => {
          if (id) return abrirProjeto(id);
          setSelectedTopicId(null);
          setView("goals");
        }}
        view={view}
        onChangeView={setView}
        open={sidebarOpen}
        onClose={fecharMenu}
        onOpenAccount={() => setAccountOpen(true)}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={title}
          filters={filters}
          onChangeFilters={setFilters}
          sortKey={sortKey}
          onChangeSort={setSortKey}
          filterMode={filterMode}
          onOpenData={() => setDataOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        {storageError && <AvisoDeArmazenamento tipo={storageError} />}
        {primeiraCarga && <AvisoDeCarga falhou={primeiraCarga === "falhou"} />}
        {/* A chave recomeça a tela: rolagem no topo, e nada digitado num projeto
            vaza pro outro. */}
        <PuxarParaRecarregar
          key={view === "project" ? `project-${selectedTopicId}` : view}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          {view === "schedule" && (
            <>
              <ScheduleView onVerNoQuadro={abrirProjeto} />
              <ResumoDosProjetos onAbrir={(id) => abrirProjeto(id)} />
            </>
          )}
          {view === "goals" && (
            <GoalsView onOpenTopic={(id) => abrirProjeto(id)} />
          )}
          {view === "today" && (
            <TodayView
              onOpenProjects={() => setView("goals")}
              onAbrirCronograma={() => setView("schedule")}
              priorityFilter={filters.priority ?? null}
              searchTerm={filters.search ?? ""}
            />
          )}
          {/* Sempre a vida inteira, nunca só o projeto selecionado — o mapa
              de UM projeto já existe dentro dele mesmo (aba "Mapa mental"
              do projeto). Repetir o recorte aqui seria a mesma tela duas
              vezes, só que com menos contexto em volta. */}
          {view === "mindmap" && (
            // O mapa se mede pela área livre, e quem rola não dá altura aos filhos.
            <div className="absolute inset-0">
              <MindMap topicId={null} filters={filters} sortKey={sortKey} />
            </div>
          )}
          {view === "review" && <WeeklyReview />}
          {view === "report" && <RelatorioView />}
          {view === "metas" && <MetasView />}
          {view === "acessos" && <AcessosView />}
          {view === "project" &&
            (selectedTopicId ? (
              <ProjectView topicId={selectedTopicId} mostrarTarefa={tarefaNoQuadro} />
            ) : (
              <div className="p-6 text-center text-sm text-[var(--muted)]">
                Escolha um projeto no menu.
              </div>
            ))}
        </PuxarParaRecarregar>
        <NavegacaoInferior
          view={view}
          onChangeView={setView}
          menuAberto={sidebarOpen}
          onMais={() => setSidebarOpen(true)}
        />
      </main>

      {paletteOpen && (
        <CommandPalette
          commands={commands}
          onOpenTask={openTask}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {dataOpen && <DataPanel onClose={() => setDataOpen(false)} />}
      {accountOpen && <AccountPanel onClose={() => setAccountOpen(false)} />}
      {helpOpen && <ShortcutsHelp onClose={() => setHelpOpen(false)} />}

      {quickOpen && (
        <TaskModal
          task={quickTask}
          defaultTopicId={selectedTopicId}
          defaultStatus="todo"
          onClose={() => setQuickOpen(false)}
        />
      )}
    </div>
  );
}

export default function Home() {
  return (
    <AuthProvider>
      <AppProvider>
        <ToastProvider>
          {/* A porta fica DENTRO dos provedores: o quadro local continua
              sendo carregado, e é ele que se une ao da nuvem no primeiro
              login em vez de ficar órfão neste navegador. */}
          <PortaDeEntrada>
            <ExecucaoProvider>
              <HomeInner />
            </ExecucaoProvider>
          </PortaDeEntrada>
        </ToastProvider>
      </AppProvider>
    </AuthProvider>
  );
}
