import { concluirTarefaNoBoard } from "./task-completion";
import { taskBelongsToTopic } from "./task-utils";
import { Board, EspelhoMarket, Task, TaskPriority, Topic } from "./types";

/**
 * União do projeto espelhado com a aba de Tarefas do ZXP Market — a parte pura.
 *
 * A tarefa tem o MESMO id dos dois lados, e cada uma guarda em `market` como os
 * dois lados estavam quando ficaram iguais pela última vez. Comparando com esse
 * espelho, campo a campo, dá pra saber quem mudou o quê: renomear aqui e mover
 * lá, ao mesmo tempo, preserva as duas coisas. Se os dois mexerem no MESMO
 * campo, vale o daqui.
 *
 * Checklist, recorrência, metas, tempo e cronograma não existem lá e ficam só
 * aqui.
 */

type PrioridadeMarket = "critica" | "alta" | "media" | "baixa";
type CamposMarket = Omit<EspelhoMarket, "priority"> & { priority: PrioridadeMarket };

export interface CorpoDaPonte {
  enviar: { id: string; nova: boolean; campos: Partial<CamposMarket> }[];
  /** Foram pra lixeira: somem de lá, tenha quem for criado. */
  excluir: string[];
  /** Foram pra outro projeto: só saem de lá as que eu mesmo criei. */
  retirar: string[];
  conferir: string[];
}

export interface PedidoDaPonte {
  topicId: string;
  corpo: CorpoDaPonte;
  /** Como cada tarefa estava ao montar o pedido — a pessoa pode editar durante o envio. */
  noEnvio: Map<string, EspelhoMarket>;
}

export interface RespostaDaPonte {
  tarefas: (EspelhoMarket & { id: string })[];
  ausentes: string[];
}

const PARA_MARKET: Record<TaskPriority, PrioridadeMarket> = {
  critical: "critica",
  high: "alta",
  medium: "media",
  low: "baixa",
};
const DO_MARKET = Object.fromEntries(
  Object.entries(PARA_MARKET).map(([daqui, dela]) => [dela, daqui])
) as Record<PrioridadeMarket, TaskPriority>;

/** Os mesmos limites da rota do Market. */
const TITULO_MAX = 300;
const DESCRICAO_MAX = 20_000;
const ID_ACEITO = /^[A-Za-z0-9_-]{1,128}$/;
const POR_ENVIO = 50;
const POR_LISTA = 200;
const CAMPOS = ["title", "description", "status", "priority", "dueDate"] as const;
/** Concluída há mais tempo que isso não é reconferida no Market. */
const CONFERIR_CONCLUIDA_MS = 30 * 86_400_000;

/**
 * A união é só do VaZXPress: a lista do Market é a do time dele, e tarefa de outro
 * projeto lá é engano. Pelo nome, porque o projeto é criado à mão e não tem id fixo.
 */
export const podeUnirAoMarket = (nome: string): boolean =>
  nome.replace(/[\s-]/g, "").toLowerCase().includes("vazxpress");

export function projetoEspelhado(board: Board): Topic | undefined {
  return board.topics.find((t) => t.market && !t.deletedAt && podeUnirAoMarket(t.name));
}

/**
 * Liga (ou desliga) o espelho no projeto. Ao ligar, tarefa ligada de outro projeto
 * sai de lá no próximo envio (só a que eu mesmo criei). A que está na lixeira só
 * perde a ligação: lixeira ligada é pedido de exclusão pra todo o time.
 */
export function espelharProjeto(board: Board, topicId: string, ligado: boolean): Board {
  if (ligado && !board.topics.some((t) => t.id === topicId && podeUnirAoMarket(t.name))) return board;
  return {
    ...board,
    tasks: ligado
      ? board.tasks.map((t) =>
          ligada(t) && t.deletedAt && !taskBelongsToTopic(t, topicId) ? { ...t, market: undefined } : t
        )
      : board.tasks,
    topics: board.topics.map((t) =>
      t.id === topicId
        ? { ...t, market: ligado ? t.market ?? { ignorar: [] } : undefined }
        : ligado && t.market
          ? { ...t, market: undefined }
          : t
    ),
  };
}

/**
 * O botão já existiu em todos os projetos, e um toque levava a ligação pro projeto
 * errado. Ela volta pro VaZXPress. Devolve o MESMO quadro quando não há o que mudar.
 */
export function uniaoNoProjetoCerto(board: Board): Board {
  if (!board.topics.some((t) => t.market && !podeUnirAoMarket(t.name))) return board;
  const certo = board.topics.find((t) => podeUnirAoMarket(t.name) && !t.deletedAt);
  return certo ? espelharProjeto(board, certo.id, true) : board;
}

/**
 * Forma de COMPARAR, com os limites do Market aplicados. Vale pros dois lados:
 * cortar só o daqui faria um texto comprido parecer editado e subir cortado por
 * cima do original.
 */
function comparavel(t: Pick<Task, (typeof CAMPOS)[number]>): EspelhoMarket {
  return {
    title: t.title.trim().slice(0, TITULO_MAX),
    description: t.description.slice(0, DESCRICAO_MAX),
    status: t.status,
    priority: t.priority,
    dueDate: /^\d{4}-\d{2}-\d{2}/.exec(t.dueDate ?? "")?.[0] ?? null,
  };
}

function traduzir(campos: Partial<EspelhoMarket>): Partial<CamposMarket> {
  const { priority, ...resto } = campos;
  return priority ? { ...resto, priority: PARA_MARKET[priority] } : resto;
}

function diferenca(atual: EspelhoMarket, base: EspelhoMarket): Partial<EspelhoMarket> {
  return Object.fromEntries(CAMPOS.filter((k) => atual[k] !== base[k]).map((k) => [k, atual[k]]));
}

const ligada = (t: Task): t is Task & { market: EspelhoMarket } => typeof t.market === "object";

/**
 * O que precisa ir pro Market agora. `null` = nenhum projeto espelhado.
 *
 * `completo` confere também as concluídas recentes, pra perceber a que foi
 * apagada lá. É só na abertura do app: cada conferência é leitura cobrada no
 * banco do Market, que já ficou sem cota antes.
 */
export function montarPedido(
  board: Board,
  opcoes: { completo?: boolean; agora?: number } = {}
): PedidoDaPonte | null {
  const topico = projetoEspelhado(board);
  if (!topico) return null;
  const agora = opcoes.agora ?? Date.now();

  const corpo: CorpoDaPonte = {
    enviar: [],
    excluir: (topico.market?.excluir ?? []).slice(0, POR_LISTA),
    retirar: [],
    conferir: [],
  };
  const noEnvio = new Map<string, EspelhoMarket>();

  for (const t of board.tasks) {
    if (!ID_ACEITO.test(t.id) || t.market === "fora") continue;
    const daqui = !t.deletedAt && taskBelongsToTopic(t, topico.id);
    const campos = comparavel(t);

    if (!daqui) {
      const lista = t.deletedAt ? corpo.excluir : corpo.retirar;
      if (ligada(t) && lista.length < POR_LISTA) lista.push(t.id);
      continue;
    }
    // Sem título o Market recusaria o pedido inteiro; vai quando tiver um.
    if (!campos.title) continue;

    if (!ligada(t)) {
      if (t.archivedAt || corpo.enviar.length >= POR_ENVIO) continue;
      corpo.enviar.push({ id: t.id, nova: true, campos: traduzir(campos) });
      noEnvio.set(t.id, campos);
      continue;
    }
    noEnvio.set(t.id, campos);
    const mudou = diferenca(campos, t.market);
    if (Object.keys(mudou).length > 0) {
      if (corpo.enviar.length < POR_ENVIO) {
        corpo.enviar.push({ id: t.id, nova: false, campos: traduzir(mudou) });
      }
      continue;
    }
    const recente = agora - Date.parse(t.completedAt ?? "") < CONFERIR_CONCLUIDA_MS;
    if ((t.status !== "done" || (opcoes.completo && recente)) && corpo.conferir.length < POR_LISTA) {
      corpo.conferir.push(t.id);
    }
  }
  return { topicId: topico.id, corpo, noEnvio };
}

/** Muda só quando há algo novo a enviar — é o gatilho do envio. Vazio = em dia. */
export function chaveDePendencias(board: Board): string {
  const corpo = montarPedido(board)?.corpo;
  if (!corpo || corpo.enviar.length + corpo.excluir.length + corpo.retirar.length === 0) return "";
  return JSON.stringify([corpo.enviar, corpo.excluir, corpo.retirar]);
}

/**
 * Apaga tarefas de vez. A que o Market ainda não sabe que foi pra lixeira deixa
 * um recado no projeto: sem ele, ela voltaria de lá na próxima consulta.
 */
export function apagarDeVez(board: Board, sai: (t: Task) => boolean): Board {
  const pendentes = board.tasks.filter((t) => sai(t) && ligada(t)).map((t) => t.id);
  const topico = pendentes.length > 0 ? projetoEspelhado(board) : undefined;
  return {
    ...board,
    tasks: board.tasks.filter((t) => !sai(t)),
    topics: topico
      ? board.topics.map((t) =>
          t.id === topico.id && t.market
            ? { ...t, market: { ...t.market, excluir: [...new Set([...(t.market.excluir ?? []), ...pendentes])] } }
            : t
        )
      : board.topics,
  };
}

/** Resposta fora do formato não encosta no quadro. */
export function lerResposta(v: unknown): RespostaDaPonte | null {
  const r = v as { tarefas?: unknown; ausentes?: unknown } | null;
  if (!r || !Array.isArray(r.tarefas) || !Array.isArray(r.ausentes)) return null;
  if (!r.ausentes.every((id) => typeof id === "string")) return null;
  const tarefas: RespostaDaPonte["tarefas"] = [];
  for (const bruta of r.tarefas) {
    const t = bruta as Record<string, unknown> | null;
    const priority = DO_MARKET[t?.priority as PrioridadeMarket];
    if (
      !t || typeof t.id !== "string" || typeof t.title !== "string" || typeof t.description !== "string" ||
      !(t.status === "todo" || t.status === "doing" || t.status === "done") || !priority ||
      !(t.dueDate === null || typeof t.dueDate === "string")
    ) {
      return null;
    }
    tarefas.push({ id: t.id, title: t.title, description: t.description, status: t.status, priority, dueDate: t.dueDate });
  }
  return { tarefas, ausentes: r.ausentes as string[] };
}

/** Traz pro quadro como a lista ficou no Market. */
export function aplicarResposta(
  board: Board,
  pedido: PedidoDaPonte,
  resposta: RespostaDaPonte,
  nowIso: string,
  dia: string
): Board {
  const topico = board.topics.find((t) => t.id === pedido.topicId);
  // Desligou o espelho enquanto a resposta vinha: não mexe em mais nada.
  if (!topico?.market || topico.deletedAt) return board;

  const doMarket = new Map(resposta.tarefas.map(({ id, ...campos }) => [id, campos]));
  const ausentes = new Set(resposta.ausentes);
  const excluidas = new Set([...pedido.corpo.excluir, ...pedido.corpo.retirar]);
  const novas = new Set(pedido.corpo.enviar.filter((e) => e.nova).map((e) => e.id));
  const ignorar = new Set(topico.market.ignorar);
  const concluir: string[] = [];
  const antesIgnorar = topico.market.ignorar;
  const antesExcluir = topico.market.excluir ?? [];

  let tasks = board.tasks.map((original): Task => {
    let t = original;
    const la = doMarket.get(t.id);
    if (excluidas.has(t.id)) {
      // Saiu do projeto e continua lá: quem criou foi outra pessoa.
      if (la) ignorar.add(t.id);
      // Se não sobrou nada meu lá e um dia me passarem de novo, ela reaparece.
      return { ...t, market: la ? undefined : "saiu" };
    }
    // Lá era de outra pessoa e me passaram (de novo): sai da lixeira.
    if (la && typeof t.market === "string" && t.deletedAt) t = { ...t, deletedAt: undefined, updatedAt: nowIso };
    const noEnvio = pedido.noEnvio.get(t.id);
    if (t.deletedAt || !taskBelongsToTopic(t, topico.id)) {
      // Saiu daqui DURANTE o envio, e já chegou lá: guarda a ligação, que é o
      // que faz o próximo envio tirar de lá também.
      return la && noEnvio ? { ...t, market: comparavel(la) } : t;
    }

    if (ausentes.has(t.id)) {
      if (novas.has(t.id)) return { ...t, market: "fora" };
      // Apagada ou passada pra outra pessoa no Market. Lixeira, e não exclusão:
      // dá pra restaurar. Sem a ligação, pra não tentar apagar de volta.
      return ligada(t) ? { ...t, market: "saiu", deletedAt: nowIso, updatedAt: nowIso } : t;
    }
    // Sem ligação válida, não há edição daqui a proteger: vale o que está lá.
    const antes = noEnvio ?? (typeof t.market === "string" ? comparavel(t) : undefined);
    if (!la || !antes) return t;

    ignorar.delete(t.id);
    const agora = comparavel(t);
    const espelho = comparavel(la);
    // Só recebe o campo que ninguém mexeu aqui durante o envio; o que mexeram
    // fica, difere do espelho novo e sobe na próxima.
    const receber = CAMPOS.filter((k) => agora[k] === antes[k] && agora[k] !== espelho[k]);
    const nova: Task = { ...t, market: espelho };
    if (receber.length === 0) return nova;
    nova.updatedAt = nowIso;
    if (receber.includes("title")) nova.title = la.title;
    if (receber.includes("description")) nova.description = la.description;
    if (receber.includes("priority")) nova.priority = la.priority;
    if (receber.includes("dueDate")) nova.dueDate = la.dueDate ?? undefined;
    if (receber.includes("status")) {
      // Concluir tem regra própria (recorrência, metas): passa pela função de sempre.
      if (la.status === "done") concluir.push(t.id);
      else {
        nova.status = la.status;
        nova.completedAt = undefined;
      }
    }
    return nova;
  });

  // As que nasceram no Market. Já existir aqui — em outro projeto, na lixeira —
  // quer dizer que a pessoa já decidiu sobre ela.
  const conhecidas = new Set(tasks.map((t) => t.id));
  const apagadas = new Set([...antesExcluir, ...pedido.corpo.excluir]);
  const chegaram = resposta.tarefas
    .filter((t) => !conhecidas.has(t.id) && !ignorar.has(t.id) && !apagadas.has(t.id) && t.status !== "done")
    .map(({ id, ...la }): Task => ({
      id,
      topicId: topico.id,
      title: la.title,
      description: la.description,
      status: la.status,
      priority: la.priority,
      dueDate: la.dueDate ?? undefined,
      tags: [],
      checklist: [],
      market: comparavel(la),
      createdAt: nowIso,
      updatedAt: nowIso,
    }));
  if (chegaram.length > 0) tasks = [...tasks, ...chegaram];

  const excluir = antesExcluir.filter((id) => !excluidas.has(id));
  const listaMudou =
    ignorar.size !== antesIgnorar.length ||
    antesIgnorar.some((id) => !ignorar.has(id)) ||
    excluir.length !== antesExcluir.length;
  let resultado: Board = {
    ...board,
    tasks,
    topics: listaMudou
      ? board.topics.map((t) => (t.id === topico.id ? { ...t, market: { ignorar: [...ignorar], excluir } } : t))
      : board.topics,
  };
  for (const id of concluir) {
    resultado = concluirTarefaNoBoard(resultado, id, nowIso, dia);
  }
  return resultado;
}
