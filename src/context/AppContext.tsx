"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { v4 as uuid } from "uuid";
import {
  AvisosDeMetas,
  Board,
  BoardSettings,
  Grupo,
  LembreteDeMeta,
  ScheduleBlock,
  Task,
  TaskStatus,
  Topic,
  TopicKind,
  Meta,
  MetaDoAno,
  Programacao,
  WeeklyReviewNote,
  emptyBoard,
} from "@/lib/types";
import { alternarFoco } from "@/lib/hoje";
import { pushBackup } from "@/lib/storage";
import { nextTopicColor } from "@/lib/colors";
import { migrateBoard } from "@/lib/task-migrations";
import { mergeImportedData, MergeReport, pararRelogiosImportados, validateBackup } from "@/lib/task-backup";
import { sincronizarQuadros } from "@/lib/sync-merge";
import { agendarEnvio } from "@/lib/agendar-envio";
import { avisosRestantesDoDia } from "@/lib/despertador";
import { avisarDespertador } from "@/lib/notifications";
import { skipOccurrence } from "@/lib/recurrence";
import { todayISO } from "@/lib/date-utils";
import { ehDono } from "@/lib/acessos";
import { apagarDeVez, espelharProjeto, uniaoNoProjetoCerto } from "@/lib/ponte-market";
import { useAuth } from "./AuthContext";
import { EstadoDaPonte, usePonteMarket } from "./usePonteMarket";
import { aba, sincronia, subscribeToCloudBoard } from "@/lib/cloud-sync";
import { VersaoDaNuvem } from "@/lib/sincronia";
import { registrarAparelho } from "@/lib/push";
import { COMECAR_ZERADO, quadroLocalFicaDeFora } from "@/lib/quadro-inicial";
import { createTask, NewTaskInput } from "@/lib/task-factory";
import {
  Alvo,
  concluirBloco,
  concluirTarefa,
  desfazer,
  emCursoAlemDe,
  Foto,
  fotografar,
  iniciarBloco,
  iniciarTarefa,
  manterSoUm,
  Momento,
  mudarStatus,
  OpcoesDeInicio,
  pararIndisponiveis,
  pararTarefas,
  pausarBloco,
  reconciliarExecucoes,
  ResultadoDoInicio,
} from "@/lib/task-execution";
import {
  AVISOS_DE_METAS_PADRAO,
  aplicarMetasDoBloco,
  comLembrete,
  NovaMetaInput,
  novaMeta,
  registrarNaMeta,
} from "@/lib/metas";
import { MudancaDaMetaDoAno, mudarMetaDoAno, novaMetaDoAno, NovaMetaDoAnoInput } from "@/lib/metas-do-ano";
import {
  materializarProgramacoes,
  NovaProgramacaoInput,
  novaProgramacao,
} from "@/lib/programacao";
import {
  autoConcluirBlocos,
  completedBlockData,
  extendBlock,
  marcarNaoAconteceu,
  parkBlock,
  pauseBlock,
  resetBlock,
  skipBlock,
} from "@/lib/schedule";

export type { NewTaskInput };

/** Instante e dia local do gesto, lidos UMA vez, fora do updater. */
const momento = (): Momento => ({ agoraMs: Date.now(), hoje: todayISO() });

export type SyncStatus = "offline" | "syncing" | "synced" | "error";

interface AppContextValue {
  topics: Topic[];
  tasks: Task[];
  board: Board;
  ready: boolean;
  addTopic: (name: string, kind?: TopicKind, groupId?: string) => Topic;
  updateTopic: (id: string, patch: Partial<Omit<Topic, "id" | "createdAt">>) => void;
  archiveTopic: (id: string) => void;
  restoreTopic: (id: string) => void;
  deleteTopic: (id: string) => void;
  /** Liga/desliga o espelho do projeto na aba de Tarefas do ZXP Market. */
  espelharNoMarket: (id: string, ligado: boolean) => void;
  ponteMarket: EstadoDaPonte;
  /** Seções da barra lateral — de "Projetos"/"Trabalho" fixos a qualquer nome. */
  groups: Grupo[];
  addGroup: (name: string) => Grupo;
  renameGroup: (id: string, name: string) => void;
  /** Tópicos do grupo apagado não somem — ficam sem grupo ("Outros"). */
  deleteGroup: (id: string) => void;
  addTask: (input: NewTaskInput) => Task;
  updateTask: (id: string, patch: Partial<Omit<Task, "id" | "createdAt">>) => void;
  /** Muda a coluna E o cronômetro da tarefa. Nas telas, prefira `useExecucao`. */
  setTaskStatus: (id: string, status: TaskStatus, opcoes?: OpcoesDeInicio) => void;
  trashTask: (id: string) => void;
  restoreTask: (id: string) => void;
  purgeTask: (id: string) => void;
  emptyTrash: () => void;
  archiveTask: (id: string) => void;
  duplicateTask: (id: string) => void;
  /** Empurra uma recorrente pro próximo prazo sem marcar como concluída. */
  skipRecurrence: (id: string) => boolean;
  /** Dia local de agora; vira sozinho à meia-noite. */
  today: string;
  focusToday: string[];
  toggleFocus: (id: string) => void;
  saveWeeklyReview: (note: Omit<WeeklyReviewNote, "id" | "createdAt">) => void;
  /** Cronograma do dia — blocos de trabalho com cronômetro. */
  schedule: ScheduleBlock[];
  addBlock: (
    date: string,
    title: string,
    plannedMinutes: number,
    opcoes?: {
      topicId?: string;
      taskId?: string;
      /** Sem tempo combinado: o cronômetro conta pra cima. */
      openEnded?: boolean;
      /** Já foi feito — entra concluído, com `plannedMinutes` como tempo gasto. */
      jaFeito?: boolean;
      /** Outros projetos em que a tarefa criada também aparece. */
      extraTopicIds?: string[];
      /** Metas em que isto conta ao ser concluído. */
      metaIds?: string[];
    }
  ) => void;
  updateBlock: (id: string, patch: Partial<Omit<ScheduleBlock, "id">>) => void;
  removeBlock: (id: string) => void;
  /** Cria e já inicia um bloco de descanso no dia. */
  addBreak: (date: string, minutos: number) => void;
  /** Estica o tempo planejado do bloco (o "+" do intervalo). */
  extendPlanned: (id: string, minutos: number) => void;
  /** Preferências do quadro (sincronizam junto com o resto). */
  settings: BoardSettings;
  setParallelTimers: (valor: boolean, manter?: string) => void;
  /**
   * Começa, continua, retoma ou reabre a tarefa ou o bloco. Nas telas, use
   * `useExecucao().iniciar`, que antes pergunta o que fazer com o que já corre.
   */
  iniciar: (alvo: Alvo, opcoes?: OpcoesDeInicio) => ResultadoDoInicio;
  pauseTimer: (id: string) => void;
  /** Conclui o bloco e, se houver, a tarefa do projeto vinculada a ele. */
  finishBlock: (id: string) => void;
  /** Encerra o bloco como "não fiz" — sem mexer na tarefa do projeto. */
  skipBlockToday: (id: string) => void;
  /** Guarda o bloco pra retomar em outra hora ou outro dia. */
  parkBlockLater: (id: string) => void;
  /** Retrato da tarefa e dos blocos dela, pra um "Desfazer" que devolve tudo. */
  fotografarExecucao: (alvo: Alvo) => Foto;
  desfazerExecucao: (foto: Foto) => void;
  /** Metas diárias com prazo ("ler 2 páginas por dia durante 30 dias"). */
  metas: Meta[];
  addMeta: (input: NovaMetaInput) => Meta;
  /** Soma ou subtrai no registro de um dia da meta. */
  registrarMeta: (metaId: string, dia: string, delta: number) => void;
  arquivarMeta: (metaId: string) => void;
  /** null tira o lembrete */
  lembrarMeta: (metaId: string, lembrete: LembreteDeMeta | null) => void;
  mudarAvisosDeMetas: (mudanca: Partial<AvisosDeMetas>) => void;
  /** Metas do ano ("ler 4 livros em 2027"). */
  metasDoAno: MetaDoAno[];
  addMetaDoAno: (input: NovaMetaDoAnoInput) => MetaDoAno;
  updateMetaDoAno: (id: string, mudanca: MudancaDaMetaDoAno) => void;
  /** Soma (ou tira) do feito, sobre o valor mais recente: dois toques valem dois. */
  somarMetaDoAno: (id: string, delta: number) => void;
  removeMetaDoAno: (id: string) => void;
  /** Desfaz a exclusão, no lugar em que estava. */
  restoreMetaDoAno: (meta: MetaDoAno, posicao: number) => void;
  /** Blocos que se repetem sozinhos, como o expediente do trabalho. */
  programacoes: Programacao[];
  addProgramacao: (input: NovaProgramacaoInput) => Programacao;
  alternarDespertador: (id: string) => void;
  /** Pausa ou retoma uma programação sem apagá-la. */
  alternarProgramacao: (id: string) => void;
  removerProgramacao: (id: string) => void;
  resetTimer: (id: string) => void;
  copyDay: (fromDate: string, toDate: string) => number;
  /** Última tarefa aberta em qualquer tela — alvo dos atalhos E e D. */
  rememberOpenedTask: (id: string) => void;
  getLastOpenedTaskId: () => string | null;
  exportData: () => string;
  importData: (json: string, mode: "merge" | "replace") => MergeReport | null;
  /** Sincronização com a nuvem (opcional — só ativa com usuário logado). */
  syncStatus: SyncStatus;
  /** Tela vazia porque as tarefas da conta ainda não chegaram da nuvem. */
  primeiraCarga: "carregando" | "falhou" | null;
  lastSyncedAt: string | null;
  /**
   * `null` quando o armazenamento local está bem. Quando não está, o board
   * na tela continua funcionando (em memória) mas pode não estar sendo
   * salvo — a interface precisa avisar em vez de fingir que está tudo bem.
   */
  storageError: "corrompido" | "cota-excedida" | "indisponivel" | "desconhecido" | null;
}

const AppContext = createContext<AppContextValue | null>(null);

const QUADRO_VAZIO = emptyBoard();

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [quadro, setBoard] = useState<Board>(emptyBoard);
  const [ready, setReady] = useState(false);
  /** De qual conta é o `quadro`; `null` se ele nunca sincronizou. */
  const [donoDoQuadro, setDonoDoQuadro] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<AppContextValue["storageError"]>(null);
  // Estado, não uma leitura direta: sem isso, a virada de meia-noite só
  // aparecia na tela se alguma OUTRA coisa forçasse um re-render — o board
  // podia continuar exatamente igual (nada mudou às 00h) e "hoje" ficava
  // preso no dia de ontem até a pessoa mexer em algo.
  const [today, setToday] = useState(todayISO());

  const { user } = useAuth();
  // Identidade estável do login. O objeto `user` do Supabase é recriado a
  // cada evento de auth (refresh de token, foco na janela), e usá-lo como
  // dependência do efeito reiniciava a "primeira sincronização" o tempo
  // todo — era isso que fazia a reconciliação acontecer repetidamente.
  const userId = user?.id ?? null;
  const comecarZerado = user?.user_metadata?.[COMECAR_ZERADO] === true;

  // Entrou outra conta neste aparelho: o quadro da anterior não pode aparecer
  // nem por um instante, nem ficar à vista se a nuvem não responder.
  // Todo o resto (tela, avisos, Market, envio) enxerga só `board`.
  const quadroDeOutraConta = ready && !!userId && quadroLocalFicaDeFora(donoDoQuadro, userId, comecarZerado);
  const board = quadroDeOutraConta ? QUADRO_VAZIO : quadro;

  useEffect(() => {
    // localStorage não existe no SSR; ler durante o render causaria
    // divergência de hidratação.
    const resultado = aba.abrir();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBoard(resultado.board);
    setDonoDoQuadro(aba.dono());
    if (resultado.status === "corrompido") {
      setStorageError("corrompido");
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || quadroDeOutraConta) return;
    const resultado = aba.salvar(quadro);
    // Sucesso limpa um erro anterior (ex.: cota que foi liberada); um board
    // corrompido detectado na carga não é apagado por uma gravação normal
    // subsequente — só some quando a pessoa agir (ex.: importar de novo).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStorageError((atual) =>
      resultado.ok ? (atual === "corrompido" ? atual : null) : resultado.motivo
    );
  }, [quadro, ready, quadroDeOutraConta]);

  // ── Sincronização com a nuvem (opcional) ──────────────────────────────
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("offline");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  // Só true depois que a primeira reconciliação de UM login termina — antes
  // disso o push não pode rodar, senão a nuvem seria sobrescrita pelo board
  // local antes de a mescla acontecer.
  const initialSyncDone = useRef(false);
  /** As programações do último envio: mudou, o próximo sai sem esperar. */
  const agendaEnviada = useRef<Board["programacoes"]>(undefined);

  useEffect(() => {
    if (!ready || !userId || !quadroDeOutraConta) return;
    if (quadro.topics.length > 0 || quadro.tasks.length > 0) {
      pushBackup(quadro, "Antes de entrar em outra conta");
    }
    const vazio = emptyBoard();
    // A base também começa vazia, e já no nome desta conta: o que a pessoa criar
    // antes de a nuvem responder é dela, e o que vier de lá só se soma.
    aba.guardarBase(userId, vazio);
    // Gravado já, e não no próximo desenho: quadro e base só existem juntos.
    aba.salvar(vazio);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBoard(vazio);
    setDonoDoQuadro(userId);
  }, [ready, userId, quadro, quadroDeOutraConta]);

  // Envio que falhou (sem sinal, Supabase fora do ar) tenta de novo sozinho.
  // Antes só voltava a tentar quando o quadro mudasse de novo — uma edição
  // feita sem internet podia ficar presa neste aparelho indefinidamente.
  const [tentativaDeEnvio, setTentativaDeEnvio] = useState(0);

  /**
   * Junta o quadro vindo da nuvem com o deste aparelho.
   *
   * A mescla é de três vias: compara com a `base` — a última versão que esta
   * aba sabe estar igual à nuvem. Assim uma renomeação feita no PC chega
   * no celular em vez de o celular, que ainda tinha o nome velho, "renomear de
   * volta" (era isso que acontecia: o lado local sempre vencia o empate).
   * Se o resultado difere da nuvem, o efeito de envio abaixo sobe a diferença.
   *
   * `false` = a leitura ficou velha no caminho e foi ignorada.
   */
  const receberDaNuvem = useCallback((uid: string, versao: VersaoDaNuvem): boolean => {
    const base = aba.base(uid);
    if (!sincronia.adotar(uid, versao)) return false;
    const agoraMs = Date.now();
    setBoard((atual) => reconciliarExecucoes(sincronizarQuadros(atual, base, versao.board), agoraMs));
    setDonoDoQuadro(uid);
    initialSyncDone.current = true;
    setSyncStatus("synced");
    setLastSyncedAt(new Date().toISOString());
    return true;
  }, []);

  /** Resultado de uma leitura da nuvem. `null` = a conta ainda não tem linha lá. */
  const aoLer = useCallback((uid: string, versao: VersaoDaNuvem | null): boolean => {
    if (versao) return receberDaNuvem(uid, versao);
    // Conta nova: o que está na tela semeia a nuvem, pelo mesmo envio de
    // sempre. A linha sumir depois do login não apaga o quadro daqui.
    if (!initialSyncDone.current) {
      initialSyncDone.current = true;
      setTentativaDeEnvio((n) => n + 1);
    }
    return true;
  }, [receberDaNuvem]);

  useEffect(() => {
    // Sincroniza o estado local com o estado externo (login) — o caso que
    // a própria regra recomenda resolver com um efeito, não com derivação.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLastSyncedAt(null);
    if (!userId) {
      setSyncStatus("offline");
      initialSyncDone.current = false;
      return;
    }

    setSyncStatus("syncing");
    const unsubscribe = subscribeToCloudBoard(
      userId,
      // Primeira leitura E cada mudança vinda de outro aparelho passam pela
      // mesma mescla. Antes, a mudança remota SUBSTITUÍA o quadro inteiro e
      // levava junto o que foi editado aqui no último segundo, ainda não enviado.
      (versao) => void aoLer(userId, versao),
      () => setSyncStatus("error")
    );

    return () => {
      unsubscribe();
      initialSyncDone.current = false;
    };
  }, [userId, aoLer]);

  /**
   * Inscreve este aparelho no push assim que houver login e permissão.
   *
   * Não basta inscrever no botão "Ativar notificações": quem já concedeu a
   * permissão antes deste recurso existir nunca vê o botão, e sem esta
   * inscrição o aparelho jamais receberia o que foi iniciado nos outros.
   * `registrarAparelho` é idempotente — reaproveita a inscrição existente.
   */
  useEffect(() => {
    if (!userId) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    void registrarAparelho();
  }, [userId]);

  /**
   * Programações: garante os blocos de hoje e fecha o expediente no horário.
   *
   * Roda ao carregar, a cada minuto e ao voltar pro app. Não depende de o app
   * estar aberto às 8h: o cronômetro guarda instantes, então materializar às
   * 9h30 produz o mesmo bloco que estaria rodando desde as 8h. A virada de
   * meia-noite também sai daqui — cada checagem usa o dia de agora.
   */
  useEffect(() => {
    if (!ready) return;
    function aplicar() {
      // Bail-out embutido do React: devolver a MESMA string quando o dia
      // não virou não gera render extra nenhum minuto — só na virada real.
      setToday((atual) => {
        const agora = todayISO();
        return agora === atual ? atual : agora;
      });
      setBoard((b) => {
        const r1 = materializarProgramacoes(b, todayISO(), Date.now());
        // Mesma checagem que abre o expediente sozinho também fecha, no
        // outro sentido, quem passou do teto de tempo do projeto e ninguém
        // voltou pra concluir.
        const r2 = autoConcluirBlocos(r1.board, Date.now());
        // Quadro gravado por uma versão antiga pode trazer tarefa feita com o
        // relógio correndo; aqui ele para no instante em que ela foi concluída.
        const r3 = uniaoNoProjetoCerto(reconciliarExecucoes(r2.board, Date.now()));
        // Devolve o MESMO objeto quando nada mudou: sem isto, cada minuto
        // dispararia uma gravação e uma sincronização à toa.
        return r1.mudou || r2.mudou || r3 !== r2.board ? r3 : b;
      });
    }
    // Primeira rodada fora do corpo do efeito, e não como setState síncrono.
    const primeira = setTimeout(aplicar, 0);
    const intervalo = setInterval(aplicar, 60_000);
    document.addEventListener("visibilitychange", aplicar);
    return () => {
      clearTimeout(primeira);
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", aplicar);
    };
  }, [ready]);

  /**
   * Despertador com o app ABERTO: agenda os avisos que ainda faltam hoje no
   * relógio deste aparelho.
   *
   * Com o app fechado quem avisa é o servidor, por push — um site não acorda
   * sozinho. Este caminho cobre o app aberto (inclusive sem o servidor
   * configurado) e chega no segundo certo. Os dois usam a mesma etiqueta, então
   * quando ambos disparam fica um cartão só.
   */
  useEffect(() => {
    if (!ready) return;
    const timers = avisosRestantesDoDia(board.programacoes ?? [], today, Date.now()).map((aviso) =>
      setTimeout(() => avisarDespertador(aviso), aviso.instanteMs - Date.now())
    );
    return () => timers.forEach(clearTimeout);
  }, [ready, board.programacoes, today]);

  /**
   * Rede de segurança do Realtime: ao voltar pro app, relê a nuvem.
   *
   * O socket do Realtime cai sozinho — o celular congela a aba em segundo
   * plano — e, se a replicação da tabela não estiver publicada no Supabase,
   * ele nunca entrega nada. Sem isto, a tarefa criada no PC só apareceria no
   * celular quando alguém recarregasse a página na mão.
   *
   * Aqui as duas versões são UNIDAS, não substituídas: quem estava sem
   * internet pode ter criado coisa no aparelho, e trocar o quadro pelo da
   * nuvem apagaria esse trabalho sem aviso.
   */
  useEffect(() => {
    if (!userId) return;

    let saiu = false;
    async function reconciliar() {
      if (document.visibilityState !== "visible") return;
      // Uma leitura que cruzou com um envio volta velha; a segunda já vem certa.
      for (let i = 0; i < 2; i++) {
        const versao = await sincronia.ler(userId!).catch(() => undefined);
        if (saiu || versao === undefined || aoLer(userId!, versao)) return;
      }
    }

    // Enquanto a primeira leitura não vier, nada daqui sobe e a tela pode estar
    // vazia: insiste sozinho. Depois dela, só os eventos abaixo releem.
    const insistir = setInterval(() => {
      if (!initialSyncDone.current) void reconciliar();
    }, 10_000);

    document.addEventListener("visibilitychange", reconciliar);
    window.addEventListener("focus", reconciliar);
    window.addEventListener("online", reconciliar);
    return () => {
      saiu = true;
      clearInterval(insistir);
      document.removeEventListener("visibilitychange", reconciliar);
      window.removeEventListener("focus", reconciliar);
      window.removeEventListener("online", reconciliar);
    };
  }, [userId, aoLer]);

  useEffect(() => {
    if (!ready || !userId || quadroDeOutraConta || !initialSyncDone.current) return;
    setSyncStatus("syncing");
    const momento = sincronia.momento();
    let vale = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const tentarDeNovo = () => setTentativaDeEnvio((n) => n + 1);
    // Programação não espera: quem toca o despertador é o servidor, e ele
    // precisa saber dela antes de a pessoa fechar o app.
    const espera = agendaEnviada.current === board.programacoes ? 1200 : 0;
    const cancelarEnvio = agendarEnvio(() => {
      agendaEnviada.current = board.programacoes;
      sincronia
        .enviar(userId, board, momento)
        .then((maisNova) => {
          // O quadro mudou enquanto ia: o envio seguinte cuida do resultado.
          if (!vale) return;
          if (maisNova) {
            // Outro aparelho gravou antes. Junta e reenvia o conjunto.
            if (!receberDaNuvem(userId, maisNova)) tentarDeNovo();
            return;
          }
          setDonoDoQuadro(aba.dono());
          setSyncStatus("synced");
          setLastSyncedAt(new Date().toISOString());
        })
        .catch(() => {
          if (!vale) return;
          setSyncStatus("error");
          retry = setTimeout(tentarDeNovo, 15_000);
        });
    }, espera);
    return () => {
      vale = false;
      cancelarEnvio();
      clearTimeout(retry);
    };
  }, [board, ready, userId, quadroDeOutraConta, tentativaDeEnvio, receberDaNuvem]);

  const addTopic = useCallback(
    (name: string, kind: TopicKind = "project", groupId?: string) => {
      // Montado ANTES de chamar setBoard: o React pode adiar o updater (duas
      // chamadas de setBoard no mesmo evento, StrictMode, atualização em
      // lote), e devolver uma variável só preenchida DENTRO do updater dava
      // `undefined` pra quem chamou mesmo com o tópico já criado de verdade.
      const topic: Topic = {
        id: uuid(),
        name: name.trim(),
        color: nextTopicColor(board.topics.length),
        kind,
        // Sem grupo escolhido, cai no primeiro que existir — só fica
        // realmente sem grupo em quadro que ainda não tem nenhum.
        groupId: groupId ?? board.groups[0]?.id,
        createdAt: new Date().toISOString(),
      };
      setBoard((b) => ({ ...b, topics: [...b.topics, topic] }));
      return topic;
    },
    [board.topics.length, board.groups]
  );

  const addGroup = useCallback(
    (name: string) => {
      const grupo: Grupo = {
        id: uuid(),
        name: name.trim(),
        order: board.groups.length === 0 ? 0 : Math.max(...board.groups.map((g) => g.order)) + 1,
        createdAt: new Date().toISOString(),
      };
      setBoard((b) => ({ ...b, groups: [...b.groups, grupo] }));
      return grupo;
    },
    [board.groups]
  );

  const renameGroup = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBoard((b) => ({
      ...b,
      groups: b.groups.map((g) => (g.id === id ? { ...g, name: trimmed } : g)),
    }));
  }, []);

  const deleteGroup = useCallback((id: string) => {
    setBoard((b) => ({
      ...b,
      groups: b.groups.filter((g) => g.id !== id),
      // Tópicos do grupo apagado não somem — ficam sem grupo ("Outros").
      topics: b.topics.map((t) => (t.groupId === id ? { ...t, groupId: undefined } : t)),
    }));
  }, []);

  const updateTopic = useCallback(
    (id: string, patch: Partial<Omit<Topic, "id" | "createdAt">>) => {
      const agoraMs = Date.now();
      setBoard((b) =>
        pararIndisponiveis(
          { ...b, topics: b.topics.map((t) => (t.id === id ? { ...t, ...patch } : t)) },
          agoraMs
        )
      );
    },
    []
  );

  const archiveTopic = useCallback((id: string) => {
    const agoraMs = Date.now();
    const now = new Date(agoraMs).toISOString();
    setBoard((b) =>
      pararIndisponiveis(
        { ...b, topics: b.topics.map((t) => (t.id === id ? { ...t, archivedAt: now } : t)) },
        agoraMs
      )
    );
  }, []);

  const restoreTopic = useCallback((id: string) => {
    setBoard((b) => ({
      ...b,
      topics: b.topics.map((t) => (t.id === id ? { ...t, archivedAt: undefined, deletedAt: undefined } : t)),
    }));
  }, []);

  /**
   * "Excluir" some da barra lateral, mas não remove o registro do tópico —
   * só marca `deletedAt`. Removê-lo de verdade do array quebrava a
   * referência de qualquer tarefa que fosse pra lixeira junto: `topicId`
   * passava a apontar pra nada, a tarefa ficava órfã, e mesclagem/importação
   * a descartavam por não achar o tópico dela em lugar nenhum.
   */
  const deleteTopic = useCallback((id: string) => {
    const agoraMs = Date.now();
    const now = new Date(agoraMs).toISOString();
    setBoard((b) =>
      pararIndisponiveis(
        {
          ...b,
          topics: b.topics.map((t) => (t.id === id ? { ...t, deletedAt: now } : t)),
          // Tarefas do tópico vão pra lixeira, não somem.
          tasks: b.tasks.map((t) => (t.topicId === id ? { ...t, deletedAt: now } : t)),
        },
        agoraMs
      )
    );
  }, []);

  const espelharNoMarket = useCallback((id: string, ligado: boolean) => {
    setBoard((b) => espelharProjeto(b, id, ligado));
  }, []);
  // "synced" = o quadro deste aparelho já foi juntado com o da nuvem e subiu.
  const ponteMarket = usePonteMarket(board, setBoard, ready && ehDono(user) && syncStatus === "synced");

  const addTask = useCallback((input: NewTaskInput) => {
    const task = createTask(input, uuid(), new Date().toISOString());
    setBoard((b) => ({ ...b, tasks: [...b.tasks, task] }));
    return task;
  }, []);

  const updateTask = useCallback(
    (id: string, patch: Partial<Omit<Task, "id" | "createdAt">>) => {
      const agoraMs = Date.now();
      const now = new Date(agoraMs).toISOString();
      setBoard((b) =>
        pararIndisponiveis(
          { ...b, tasks: b.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: now } : t)) },
          agoraMs
        )
      );
    },
    []
  );

  /**
   * Muda a coluna e o cronômetro da tarefa na mesma transição.
   *
   * Concluir fecha a contagem; sair de Feito pra Fazendo religa; ir pra A fazer
   * para. As regras moram em `task-execution.ts`, uma vez só, e valem igual pro
   * quadro, pro editor, pro atalho D e pro Cronograma.
   */
  const setTaskStatus = useCallback((id: string, status: TaskStatus, opcoes?: OpcoesDeInicio) => {
    const m = momento();
    setBoard((b) => mudarStatus(b, id, status, m, opcoes).board);
  }, []);

  const trashTask = useCallback((id: string) => {
    const m = momento();
    const now = new Date(m.agoraMs).toISOString();
    setBoard((b) => ({
      // Fora do quadro, ninguém veria o relógio correndo pra desligar.
      ...pararTarefas(b, [id], m.agoraMs),
      tasks: b.tasks.map((t) => (t.id === id ? { ...t, deletedAt: now, updatedAt: now } : t)),
    }));
  }, []);

  const restoreTask = useCallback((id: string) => {
    setBoard((b) => ({
      ...b,
      tasks: b.tasks.map((t) =>
        t.id === id
          ? { ...t, deletedAt: undefined, archivedAt: undefined, updatedAt: new Date().toISOString() }
          : t
      ),
    }));
  }, []);

  const purgeTask = useCallback((id: string) => {
    setBoard((b) => {
      pushBackup(b, "exclusão definitiva de tarefa");
      return apagarDeVez(b, (t) => t.id === id);
    });
  }, []);

  const emptyTrash = useCallback(() => {
    setBoard((b) => {
      pushBackup(b, "esvaziar lixeira");
      return apagarDeVez(b, (t) => !!t.deletedAt);
    });
  }, []);

  const archiveTask = useCallback((id: string) => {
    const m = momento();
    const now = new Date(m.agoraMs).toISOString();
    setBoard((b) => ({
      ...pararTarefas(b, [id], m.agoraMs),
      tasks: b.tasks.map((t) => (t.id === id ? { ...t, archivedAt: now, updatedAt: now } : t)),
    }));
  }, []);

  const skipRecurrence = useCallback(
    (id: string) => {
      const target = board.tasks.find((t) => t.id === id);
      const next = target ? skipOccurrence(target) : null;
      if (!next) return false;
      setBoard((b) => ({ ...b, tasks: b.tasks.map((t) => (t.id === id ? next : t)) }));
      return true;
    },
    [board.tasks]
  );

  const duplicateTask = useCallback((id: string) => {
    setBoard((b) => {
      const original = b.tasks.find((t) => t.id === id);
      if (!original) return b;
      const now = new Date().toISOString();
      const copy: Task = {
        ...original,
        id: uuid(),
        title: `${original.title} (cópia)`,
        status: "todo",
        completedAt: undefined,
        deletedAt: undefined,
        archivedAt: undefined,
        // A cópia é uma série nova: se herdasse `true` de uma original já
        // concluída, a corrente de recorrência dela nasceria travada, sem
        // nunca gerar a primeira próxima ocorrência.
        recurrenceSpawned: false,
        // Idem para a ligação com o Market: a cópia é outra tarefa.
        market: undefined,
        createdAt: now,
        updatedAt: now,
      };
      return { ...b, tasks: [...b.tasks, copy] };
    });
  }, []);

  const focusToday = useMemo(() => board.dailyFocus[today] ?? [], [board.dailyFocus, today]);

  const toggleFocus = useCallback(
    (id: string) => {
      setBoard((b) => {
        const next = alternarFoco(b.tasks, b.dailyFocus[today] ?? [], id);
        return { ...b, dailyFocus: { ...b.dailyFocus, [today]: next } };
      });
    },
    [today]
  );

  const saveWeeklyReview = useCallback(
    (note: Omit<WeeklyReviewNote, "id" | "createdAt">) => {
      setBoard((b) => {
        const entry: WeeklyReviewNote = {
          ...note,
          id: uuid(),
          createdAt: new Date().toISOString(),
        };
        const others = b.weeklyReviews.filter((w) => w.weekStart !== note.weekStart);
        return { ...b, weeklyReviews: [entry, ...others] };
      });
    },
    []
  );

  // Ref, não state: os atalhos só precisam ler o valor atual no momento da
  // tecla — guardar em state re-renderizaria o app a cada tarefa aberta.
  const lastOpenedTask = useRef<string | null>(null);
  const rememberOpenedTask = useCallback((id: string) => {
    lastOpenedTask.current = id;
  }, []);
  const getLastOpenedTaskId = useCallback(() => lastOpenedTask.current, []);

  // ── Cronograma ────────────────────────────────────────────────────────
  /**
   * Cria o bloco do dia. Com `topicId`, cria TAMBÉM a tarefa no projeto e
   * guarda o vínculo — "Chamar leads" precisa existir nos dois lugares, e
   * digitar duas vezes é justamente o trabalho que o app deveria poupar.
   */
  const addBlock = useCallback(
    (
      date: string,
      title: string,
      plannedMinutes: number,
      opcoes?: {
        topicId?: string;
        taskId?: string;
        openEnded?: boolean;
        jaFeito?: boolean;
        extraTopicIds?: string[];
        metaIds?: string[];
      }
    ) => {
      const blockId = uuid();
      const novaTarefaId = uuid();
      const m = momento();
      const now = new Date(m.agoraMs).toISOString();

      setBoard((b) => {
        const doDia = b.schedule.filter((x) => x.date === date);
        const nextOrder = doDia.length === 0 ? 0 : Math.max(...doDia.map((x) => x.order)) + 1;
        // Projeto ou tarefa que sumiram entre escolher e salvar não podem
        // virar vínculo quebrado — sem eles o bloco fica simplesmente solto.
        const topico = opcoes?.topicId
          ? b.topics.find((t) => t.id === opcoes.topicId)
          : undefined;
        const existente = opcoes?.taskId
          ? b.tasks.find((t) => t.id === opcoes.taskId && !t.deletedAt)
          : undefined;

        const criarTarefa = !!topico && !existente;
        const block: ScheduleBlock = {
          id: blockId,
          date,
          title: title.trim(),
          plannedMinutes,
          accumulatedMs: 0,
          order: nextOrder,
          topicId: existente?.topicId ?? topico?.id,
          taskId: existente?.id ?? (criarTarefa ? novaTarefaId : undefined),
          openEnded: opcoes?.openEnded ? true : undefined,
          // Sem tarefa (bloco solto), as metas moram no próprio bloco. Com
          // tarefa, moram nela — guardar nos dois abriria "qual vale?".
          metaIds:
            !existente && !criarTarefa && opcoes?.metaIds?.length ? opcoes.metaIds : undefined,
          // Registrar o que já foi feito: o bloco nasce concluído, com o
          // tempo informado já contado.
          ...(opcoes?.jaFeito ? completedBlockData(plannedMinutes, now) : {}),
        };

        if (!criarTarefa) {
          let proximo = { ...b, schedule: [...b.schedule, block] };
          if (opcoes?.jaFeito) {
            // "Já fiz" com uma tarefa que já existia no projeto marcava só o
            // bloco — a tarefa continuava em aberto no quadro, como se nada
            // tivesse acontecido. Mesma conclusão de qualquer outro caminho,
            // recorrência inclusive.
            if (existente) {
              proximo = concluirTarefa(proximo, existente.id, m, date);
            }
            // Conta na meta no dia do BLOCO, que é o dia em que foi feito —
            // pode não ser hoje, se a pessoa estiver registrando um dia atrás.
            proximo = aplicarMetasDoBloco(proximo, block, date);
          }
          return proximo;
        }

        const task = createTask(
          {
            topicId: topico.id,
            title: title.trim(),
            // Toda tarefa tem prazo, e o desta é o dia em que foi planejada.
            dueDate: date,
            // Bloco registrado depois já nasce feito dos dois lados: separar
            // obrigaria a marcar de novo no projeto o que já aconteceu.
            status: opcoes?.jaFeito ? "done" : "todo",
            estimatedMinutes: opcoes?.openEnded ? undefined : plannedMinutes,
            // O principal nunca entra como extra: seria a mesma tarefa
            // contada duas vezes no mesmo projeto.
            extraTopicIds: opcoes?.extraTopicIds?.some((id) => id !== topico.id)
              ? opcoes.extraTopicIds.filter((id) => id !== topico.id)
              : undefined,
            metaIds: opcoes?.metaIds?.length ? opcoes.metaIds : undefined,
          },
          novaTarefaId,
          now
        );
        // `createTask` já carimba `completedAt` sozinho quando nasce "done".
        const proximo = { ...b, tasks: [...b.tasks, task], schedule: [...b.schedule, block] };
        return opcoes?.jaFeito ? aplicarMetasDoBloco(proximo, block, date) : proximo;
      });
    },
    []
  );

  const updateBlock = useCallback(
    (id: string, patch: Partial<Omit<ScheduleBlock, "id">>) => {
      setBoard((b) => ({
        ...b,
        schedule: b.schedule.map((x) => (x.id === id ? { ...x, ...patch } : x)),
      }));
    },
    []
  );

  /**
   * Intervalo: cria o bloco de descanso e já liga o cronômetro, porque quem
   * aperta "Intervalo" já está de pé — pedir um segundo toque pra começar
   * seria contar errado justamente os primeiros minutos.
   */
  const addBreak = useCallback((date: string, minutos: number) => {
    const id = uuid();
    const m = momento();
    // Num outro dia é planejamento: ligar agora contaria hoje no dia errado.
    const comeca = date === m.hoje;
    setBoard((b) => {
      const doDia = b.schedule.filter((x) => x.date === date);
      const nextOrder = doDia.length === 0 ? 0 : Math.max(...doDia.map((x) => x.order)) + 1;
      const bloco: ScheduleBlock = {
        id,
        date,
        title: "Intervalo",
        plannedMinutes: minutos,
        accumulatedMs: 0,
        order: nextOrder,
        isBreak: true,
        startedAt: comeca ? new Date(m.agoraMs).toISOString() : undefined,
      };
      const parar = new Set(
        comeca && b.settings?.parallelTimers !== true ? emCursoAlemDe(b, {}).map((x) => x.id) : []
      );
      return {
        ...b,
        // Descansar pausa o que estava rodando — senão o trabalho continuaria
        // contando durante o café. Em modo paralelo a decisão é de quem está
        // usando, e aqui também não se pausa nada por conta própria.
        schedule: [
          ...b.schedule.map((x) => (parar.has(x.id) ? pauseBlock(x, m.agoraMs) : x)),
          bloco,
        ],
      };
    });
  }, []);

  /** Desligar com mais de um correndo exige dizer qual continua (`manter`). */
  const setParallelTimers = useCallback((valor: boolean, manter?: string) => {
    const agoraMs = Date.now();
    setBoard((b) =>
      valor
        ? { ...b, settings: { ...b.settings, parallelTimers: true } }
        : manterSoUm(b, manter ?? null, agoraMs)
    );
  }, []);

  const extendPlanned = useCallback((id: string, minutos: number) => {
    setBoard((b) => ({
      ...b,
      schedule: b.schedule.map((x) => (x.id === id ? extendBlock(x, minutos) : x)),
    }));
  }, []);

  const removeBlock = useCallback((id: string) => {
    setBoard((b) => {
      const alvo = b.schedule.find((x) => x.id === id);
      const schedule = b.schedule.filter((x) => x.id !== id);
      if (!alvo?.programacaoId) return { ...b, schedule };
      // Apagar o bloco de uma programação é tirar o dia (feriado, folga).
      // Registra o dia como pulado — senão a checagem do próximo minuto
      // recriaria o bloco e seria impossível tirar o dia de folga.
      return {
        ...b,
        schedule,
        programacoes: (b.programacoes ?? []).map((p) =>
          p.id === alvo.programacaoId
            ? { ...p, diasPulados: [...new Set([...(p.diasPulados ?? []), alvo.date])] }
            : p
        ),
      };
    });
  }, []);

  /**
   * Começa, continua, retoma ou reabre: "quero trabalhar nisto agora".
   *
   * A decisão inteira (qual bloco, criar ou não, quem pausa) acontece dentro da
   * transição, sobre o quadro mais recente. O que volta daqui é a mesma conta
   * feita sobre o quadro da tela, pra dizer à pessoa o que aconteceu — os ids
   * saem dos dados, então os dois resultados falam do mesmo bloco.
   */
  const iniciar = useCallback(
    (alvo: Alvo, opcoes?: OpcoesDeInicio): ResultadoDoInicio => {
      const m = momento();
      const aplicar = (b: Board) =>
        alvo.taskId !== undefined
          ? iniciarTarefa(b, alvo.taskId, m, opcoes)
          : iniciarBloco(b, alvo.blocoId, m, opcoes);
      setBoard((b) => aplicar(b).board);
      return aplicar(board);
    },
    [board]
  );

  const pauseTimer = useCallback((id: string) => {
    const agoraMs = Date.now();
    setBoard((b) => pausarBloco(b, id, agoraMs));
  }, []);

  /** Conclui o bloco e, se ele veio de um projeto, a tarefa junto. */
  const finishBlock = useCallback((id: string) => {
    const m = momento();
    setBoard((b) => concluirBloco(b, id, m));
  }, []);

  /** Retrato pra desfazer: tirado ANTES do gesto, devolvido se a pessoa voltar atrás. */
  const fotografarExecucao = useCallback(
    (alvo: Alvo): Foto => fotografar(board, alvo),
    [board]
  );
  const desfazerExecucao = useCallback((foto: Foto) => {
    const m = momento();
    setBoard((b) => desfazer(b, foto, m));
  }, []);

  /**
   * "Não fiz" encerra o bloco sem tocar na tarefa do projeto.
   *
   * Concluir move a tarefa pra "Feito"; aqui não há nada a mover — a tarefa
   * continua exatamente onde estava, esperando outro dia. Zerar o status de
   * volta pra "A fazer" também seria errado: se o cronômetro chegou a rodar,
   * a tarefa começou de verdade.
   */
  const skipBlockToday = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    setBoard((b) => ({
      ...b,
      // Bloco gerado por programação pode ter ligado sozinho: "não aconteceu"
      // também zera esse tempo que ninguém trabalhou.
      schedule: b.schedule.map((x) =>
        x.id !== id ? x : x.programacaoId ? marcarNaoAconteceu(x, nowIso) : skipBlock(x, nowIso)
      ),
    }));
  }, []);

  /**
   * Guarda pra depois sem mexer na tarefa do projeto: ela começou e não
   * terminou, então "Fazendo" continua sendo a verdade.
   */
  const parkBlockLater = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    setBoard((b) => ({
      ...b,
      schedule: b.schedule.map((x) => (x.id === id ? parkBlock(x, nowIso) : x)),
    }));
  }, []);

  const resetTimer = useCallback((id: string) => {
    setBoard((b) => ({
      ...b,
      schedule: b.schedule.map((x) => (x.id === id ? resetBlock(x) : x)),
    }));
  }, []);

  // ── Metas ──────────────────────────────────────────────────────────────
  const addMeta = useCallback((input: NovaMetaInput) => {
    const meta = novaMeta(input, uuid(), new Date().toISOString());
    setBoard((b) => ({ ...b, metas: [...(b.metas ?? []), meta] }));
    return meta;
  }, []);

  const registrarMeta = useCallback((metaId: string, dia: string, delta: number) => {
    setBoard((b) => ({
      ...b,
      metas: (b.metas ?? []).map((m) => (m.id === metaId ? registrarNaMeta(m, dia, delta) : m)),
    }));
  }, []);

  /** Arquiva sem apagar: o histórico de dias batidos é justamente o que se quer rever. */
  const arquivarMeta = useCallback((metaId: string) => {
    const nowIso = new Date().toISOString();
    setBoard((b) => ({
      ...b,
      metas: (b.metas ?? []).map((m) => (m.id === metaId ? { ...m, archivedAt: nowIso } : m)),
    }));
  }, []);

  const mudarAvisosDeMetas = useCallback((mudanca: Partial<AvisosDeMetas>) => {
    setBoard((b) => ({
      ...b,
      settings: {
        ...b.settings,
        avisosDeMetas: { ...AVISOS_DE_METAS_PADRAO, ...b.settings?.avisosDeMetas, ...mudanca, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone },
      },
    }));
  }, []);

  const lembrarMeta = useCallback(
    (metaId: string, lembrete: LembreteDeMeta | null) => {
      setBoard((b) => ({
        ...b,
        metas: (b.metas ?? []).map((m) => (m.id === metaId ? comLembrete(m, lembrete) : m)),
      }));
      // A hora é a deste aparelho; o servidor precisa saber qual é o fuso dele.
      if (lembrete) mudarAvisosDeMetas({});
    },
    [mudarAvisosDeMetas]
  );

  // ── Metas do ano ───────────────────────────────────────────────────────
  const addMetaDoAno = useCallback((input: NovaMetaDoAnoInput) => {
    const meta = novaMetaDoAno(input, uuid(), new Date().toISOString());
    setBoard((b) => ({ ...b, metasDoAno: [...(b.metasDoAno ?? []), meta] }));
    return meta;
  }, []);

  const updateMetaDoAno = useCallback((id: string, mudanca: MudancaDaMetaDoAno) => {
    const nowIso = new Date().toISOString();
    setBoard((b) => ({
      ...b,
      metasDoAno: (b.metasDoAno ?? []).map((m) => (m.id === id ? mudarMetaDoAno(m, mudanca, nowIso) : m)),
    }));
    if (mudanca.lembrete) mudarAvisosDeMetas({});
  }, [mudarAvisosDeMetas]);

  const somarMetaDoAno = useCallback((id: string, delta: number) => {
    const nowIso = new Date().toISOString();
    setBoard((b) => ({
      ...b,
      metasDoAno: (b.metasDoAno ?? []).map((m) =>
        m.id === id ? mudarMetaDoAno(m, { feito: m.feito + delta }, nowIso) : m
      ),
    }));
  }, []);

  const removeMetaDoAno = useCallback((id: string) => {
    setBoard((b) => ({ ...b, metasDoAno: (b.metasDoAno ?? []).filter((m) => m.id !== id) }));
  }, []);

  const restoreMetaDoAno = useCallback((meta: MetaDoAno, posicao: number) => {
    setBoard((b) => {
      const atuais = b.metasDoAno ?? [];
      if (atuais.some((m) => m.id === meta.id)) return b;
      return { ...b, metasDoAno: [...atuais.slice(0, posicao), meta, ...atuais.slice(posicao)] };
    });
  }, []);

  // ── Programações ───────────────────────────────────────────────────────
  const addProgramacao = useCallback((input: NovaProgramacaoInput) => {
    const programacao = novaProgramacao(input, uuid(), new Date().toISOString());
    setBoard((b) => {
      const comNova = { ...b, programacoes: [...(b.programacoes ?? []), programacao] };
      // Materializa na hora: quem acabou de programar quer ver o bloco de
      // hoje aparecer, não esperar a próxima checagem de minuto.
      return materializarProgramacoes(comNova, todayISO(), Date.now()).board;
    });
    return programacao;
  }, []);

  const alternarProgramacao = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    setBoard((b) => ({
      ...b,
      programacoes: (b.programacoes ?? []).map((p) =>
        p.id === id ? { ...p, pausedAt: p.pausedAt ? undefined : nowIso } : p
      ),
    }));
  }, []);

  /**
   * Liga ou desliga o despertador de uma programação que já existe. Ao ligar
   * grava o fuso deste aparelho: é ele que diz ao servidor que horas são "8h".
   */
  const alternarDespertador = useCallback((id: string) => {
    const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setBoard((b) => ({
      ...b,
      programacoes: (b.programacoes ?? []).map((p) =>
        p.id === id ? { ...p, alarme: p.alarme ? undefined : true, fuso: p.fuso ?? fuso } : p
      ),
    }));
  }, []);

  /** Para de gerar blocos novos; os dias que já aconteceram ficam no histórico. */
  const removerProgramacao = useCallback((id: string) => {
    setBoard((b) => ({
      ...b,
      programacoes: (b.programacoes ?? []).filter((p) => p.id !== id),
    }));
  }, []);

  /**
   * Copia a estrutura de um dia pro outro, com os cronômetros zerados.
   *
   * Aditiva de propósito: nunca apaga um bloco que já exista no dia de
   * destino. A UI só oferece o botão num dia vazio, mas a função não
   * depende disso pra ser segura — um bloco chegado de outro aparelho
   * bem na hora não pode ser descartado por uma cópia.
   */
  const copyDay = useCallback(
    (fromDate: string, toDate: string) => {
      const ids = new Map(
        board.schedule.filter((x) => x.date === fromDate).map((x) => [x.id, uuid()])
      );
      const copiar = (x: ScheduleBlock, order: number): ScheduleBlock => ({
        id: ids.get(x.id)!,
        date: toDate,
        title: x.title,
        plannedMinutes: x.plannedMinutes,
        accumulatedMs: 0,
        order,
        // Continua sendo a mesma NATUREZA de bloco — intervalo, tempo livre,
        // vínculo de projeto/tarefa/meta — só o cronômetro é que zera.
        // `programacaoId` fica de fora: a cópia não é a ocorrência gerada
        // pela programação daquele dia.
        topicId: x.topicId,
        taskId: x.taskId,
        metaIds: x.metaIds,
        isBreak: x.isBreak,
        openEnded: x.openEnded,
      });
      setBoard((b) => {
        const primeira = b.schedule.reduce(
          (maior, x) => (x.date === toDate ? Math.max(maior, x.order + 1) : maior),
          0
        );
        const novos = b.schedule.filter((x) => ids.has(x.id)).map((x, i) => copiar(x, primeira + i));
        return { ...b, schedule: [...b.schedule, ...novos] };
      });
      return ids.size;
    },
    [board.schedule]
  );

  const exportData = useCallback(() => JSON.stringify(board, null, 2), [board]);

  const importData = useCallback(
    (json: string, mode: "merge" | "replace"): MergeReport | null => {
      const validation = validateBackup(json);
      if (!validation.valid) return null;
      const incoming = pararRelogiosImportados(migrateBoard(JSON.parse(json)));

      if (mode === "replace") {
        const report: MergeReport = {
          topicsAdded: incoming.topics.length,
          tasksAdded: incoming.tasks.length,
          groupsAdded: (incoming.groups ?? []).length,
          scheduleAdded: incoming.schedule.length,
          weeklyReviewsAdded: incoming.weeklyReviews.length,
          metasAdded: (incoming.metas ?? []).length + (incoming.metasDoAno ?? []).length,
          programacoesAdded: (incoming.programacoes ?? []).length,
          dailyFocusAdded: Object.keys(incoming.dailyFocus ?? {}).length,
          duplicatesSkipped: 0,
        };
        setBoard((b) => {
          pushBackup(b, "importação (substituir)");
          // Backup de antes das metas do ano não diz nada sobre elas: ficam as de agora.
          return incoming.metasDoAno || !b.metasDoAno ? incoming : { ...incoming, metasDoAno: b.metasDoAno };
        });
        return report;
      }

      // Calculado aqui, contra o board que o componente já tem — devolver
      // um relatório preenchido só DENTRO do updater dava contagem zerada
      // (a tela dizia "nada foi importado" mesmo com a mesclagem aplicada).
      pushBackup(board, "importação (mesclar)");
      const merged = mergeImportedData(board, incoming);
      // No raríssimo caso de o board ter mudado entre o render e este
      // clique, recalcula contra a versão de verdade em vez de sobrescrever
      // uma mudança concorrente com um resultado desatualizado.
      setBoard((b) => (b === board ? merged.board : mergeImportedData(b, incoming).board));
      return merged.report;
    },
    [board]
  );

  const esperandoNuvem = !!userId && !lastSyncedAt && board.topics.length === 0 && board.tasks.length === 0;
  const primeiraCarga = !esperandoNuvem ? null : syncStatus === "error" ? "falhou" : "carregando";

  const value = useMemo<AppContextValue>(
    () => ({
      topics: board.topics,
      tasks: board.tasks,
      board,
      ready,
      addTopic,
      updateTopic,
      archiveTopic,
      restoreTopic,
      deleteTopic,
      espelharNoMarket,
      ponteMarket,
      groups: board.groups ?? [],
      addGroup,
      renameGroup,
      deleteGroup,
      addTask,
      updateTask,
      setTaskStatus,
      trashTask,
      restoreTask,
      purgeTask,
      emptyTrash,
      archiveTask,
      duplicateTask,
      skipRecurrence,
      today,
      focusToday,
      toggleFocus,
      saveWeeklyReview,
      schedule: board.schedule,
      addBlock,
      addBreak,
      extendPlanned,
      setParallelTimers,
      settings: board.settings ?? { parallelTimers: false },
      updateBlock,
      removeBlock,
      iniciar,
      pauseTimer,
      finishBlock,
      skipBlockToday,
      parkBlockLater,
      fotografarExecucao,
      desfazerExecucao,
      resetTimer,
      copyDay,
      rememberOpenedTask,
      getLastOpenedTaskId,
      exportData,
      importData,
      metas: board.metas ?? [],
      metasDoAno: board.metasDoAno ?? [],
      addMeta,
      registrarMeta,
      arquivarMeta,
      lembrarMeta,
      mudarAvisosDeMetas,
      addMetaDoAno,
      updateMetaDoAno,
      somarMetaDoAno,
      removeMetaDoAno,
      restoreMetaDoAno,
      programacoes: board.programacoes ?? [],
      addProgramacao,
      alternarProgramacao,
      alternarDespertador,
      removerProgramacao,
      syncStatus,
      primeiraCarga,
      lastSyncedAt,
      storageError,
    }),
    [
      board,
      ready,
      addTopic,
      updateTopic,
      archiveTopic,
      restoreTopic,
      deleteTopic,
      espelharNoMarket,
      ponteMarket,
      addGroup,
      renameGroup,
      deleteGroup,
      addTask,
      updateTask,
      setTaskStatus,
      trashTask,
      restoreTask,
      purgeTask,
      emptyTrash,
      archiveTask,
      duplicateTask,
      skipRecurrence,
      today,
      focusToday,
      toggleFocus,
      saveWeeklyReview,
      addBlock,
      addBreak,
      extendPlanned,
      setParallelTimers,
      updateBlock,
      removeBlock,
      iniciar,
      pauseTimer,
      finishBlock,
      skipBlockToday,
      parkBlockLater,
      fotografarExecucao,
      desfazerExecucao,
      resetTimer,
      copyDay,
      rememberOpenedTask,
      getLastOpenedTaskId,
      exportData,
      importData,
      addMeta,
      registrarMeta,
      arquivarMeta,
      lembrarMeta,
      mudarAvisosDeMetas,
      addMetaDoAno,
      updateMetaDoAno,
      somarMetaDoAno,
      removeMetaDoAno,
      restoreMetaDoAno,
      addProgramacao,
      alternarProgramacao,
      alternarDespertador,
      removerProgramacao,
      syncStatus,
      primeiraCarga,
      lastSyncedAt,
      storageError,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
