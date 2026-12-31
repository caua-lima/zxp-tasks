import { normalizarSessoes } from "./tempo";
import {
  Board,
  ChecklistItem,
  ScheduleBlock,
  CURRENT_SCHEMA_VERSION,
  AvisosDeMetas,
  Grupo,
  LembreteDeMeta,
  Recurrence,
  Task,
  TaskPriority,
  TaskStatus,
  Topic,
  TopicKind,
  Meta,
  MetaDoAno,
  Programacao,
  WeeklyReviewNote,
  emptyBoard,
} from "./types";
import { MARCA_AZUL } from "./marca";
import { AVISOS_DE_METAS_PADRAO } from "./metas";
import { horarioValido } from "./programacao";
import { normalizeUrl } from "./wishlist";

/**
 * Sem createdAt confiável não dá pra inventar "quando" a tarefa nasceu —
 * usar época (1970) empurra a tarefa pro fim de qualquer ordenação por data
 * de criação, sem fingir que ela é recente.
 */
const SAFE_FALLBACK_DATE = "1970-01-01T00:00:00.000Z";

const VALID_PRIORITIES: TaskPriority[] = ["critical", "high", "medium", "low"];
const VALID_STATUSES: TaskStatus[] = ["todo", "doing", "done"];

/**
 * Hex estrito (#RGB ou #RRGGBB). O Mapa Mental monta o SVG do jeito exportado
 * interpolando a cor direto num atributo `fill`/`stroke`, sem escapar aspas —
 * uma cor vinda de um backup com marcação embutida (`"><script>...`) entraria
 * como XML de verdade. Restringir ao formato hex torna isso impossível por
 * construção, sem precisar confiar na serialização de string manual.
 */
const HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function migratePriority(v: unknown): TaskPriority {
  return VALID_PRIORITIES.includes(v as TaskPriority) ? (v as TaskPriority) : "medium";
}

function migrateStatus(v: unknown): TaskStatus {
  return VALID_STATUSES.includes(v as TaskStatus) ? (v as TaskStatus) : "todo";
}

function migrateChecklist(v: unknown): ChecklistItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => ({
      id: asString(item.id) ?? crypto.randomUUID(),
      label: asString(item.label) ?? "",
      completed: item.completed === true,
    }))
    .filter((item) => item.label.length > 0);
}

function migrateTags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((t): t is string => typeof t === "string" && t.length > 0);
}

function migrateRecurrence(v: unknown): Recurrence | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const frequency = r.frequency;
  if (frequency !== "daily" && frequency !== "weekly" && frequency !== "monthly") return undefined;
  return {
    frequency,
    interval: typeof r.interval === "number" ? r.interval : undefined,
    weekdays: Array.isArray(r.weekdays) ? (r.weekdays as number[]) : undefined,
  };
}

/** Espelho pela metade não serve de referência: sem todos os campos, descarta. */
function migrateEspelho(v: unknown): Task["market"] {
  if (v === "fora" || v === "saiu") return v;
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const title = asString(r.title);
  if (
    !title ||
    typeof r.description !== "string" ||
    !VALID_STATUSES.includes(r.status as TaskStatus) ||
    !VALID_PRIORITIES.includes(r.priority as TaskPriority)
  ) {
    return undefined;
  }
  return {
    title,
    description: r.description,
    status: r.status as TaskStatus,
    priority: r.priority as TaskPriority,
    dueDate: asString(r.dueDate) ?? null,
  };
}

function migrateTask(raw: unknown): Task | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  const id = asString(r.id) ?? crypto.randomUUID();
  const topicId = asString(r.topicId);
  if (!topicId) return null;

  // Regra: tarefa sem título não é permitida — mas na migração não dá pra
  // simplesmente descartar dado do usuário, então marca visivelmente em vez
  // de apagar silenciosamente.
  const title = asString(r.title) ?? "(sem título)";

  const createdAt = asString(r.createdAt) ?? asString(r.updatedAt) ?? SAFE_FALLBACK_DATE;
  const updatedAt = asString(r.updatedAt) ?? createdAt;

  const status = migrateStatus(r.status);
  // `date` era o nome antigo do prazo (v1); nunca inventar prazo novo.
  const dueDate = asString(r.dueDate) ?? asString(r.date) ?? undefined;
  const completedAt =
    asString(r.completedAt) ?? (status === "done" ? updatedAt : undefined);

  return {
    id,
    topicId,
    title,
    description: asString(r.description) ?? "",
    status,
    priority: migratePriority(r.priority),
    dueDate: dueDate ?? undefined,
    completedAt: completedAt ?? undefined,
    estimatedMinutes: typeof r.estimatedMinutes === "number" ? r.estimatedMinutes : undefined,
    // Preço tem que ser inteiro não-negativo: NaN/Infinity/negativo vindo de
    // um backup editado à mão envenenaria a soma da lista inteira.
    priceCents:
      typeof r.priceCents === "number" && Number.isFinite(r.priceCents) && r.priceCents >= 0
        ? Math.round(r.priceCents)
        : undefined,
    priceParts: asString(r.priceParts),
    // Mesma validação do formulário (só http/https reconstruído por
    // `new URL`) — sem isto, um backup editado à mão podia gravar
    // `javascript:` ou qualquer outro esquema num link clicável.
    url: (() => {
      const raw = asString(r.url);
      return raw ? normalizeUrl(raw) : undefined;
    })(),
    store: asString(r.store),
    energy:
      r.energy === "deep" || r.energy === "normal" || r.energy === "quick"
        ? r.energy
        : undefined,
    // Extras: só strings, sem repetir o principal e sem duplicatas — um id
    // repetido faria a tarefa ser contada duas vezes no mesmo projeto.
    extraTopicIds: Array.isArray(r.extraTopicIds)
      ? [
          ...new Set(
            r.extraTopicIds.filter(
              (id): id is string => typeof id === "string" && !!id && id !== topicId
            )
          ),
        ]
      : undefined,
    metaIds: Array.isArray(r.metaIds)
      ? [...new Set(r.metaIds.filter((id): id is string => typeof id === "string" && !!id))]
      : undefined,
    tags: migrateTags(r.tags),
    checklist: migrateChecklist(r.checklist),
    recurrence: migrateRecurrence(r.recurrence) ?? undefined,
    recurrenceSpawned: r.recurrenceSpawned === true,
    market: migrateEspelho(r.market),
    createdAt,
    updatedAt,
    archivedAt: asString(r.archivedAt) ?? undefined,
    deletedAt: asString(r.deletedAt) ?? undefined,
  };
}

function migrateTopic(raw: unknown): Topic | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id) ?? crypto.randomUUID();
  const name = asString(r.name);
  if (!name) return null;
  return {
    id,
    name,
    // Tópico sem cor (ou com uma fora do formato hex — nunca confiável pra
    // interpolar num SVG) cai na assinatura do app, não no dourado do Market.
    color: HEX_COLOR.test(asString(r.color) ?? "") ? (r.color as string) : MARCA_AZUL,
    icon: asString(r.icon),
    description: asString(r.description),
    // Tópico salvo antes das listas de desejos não tem `kind` — vira projeto,
    // que é o que ele sempre foi na prática.
    kind: r.kind === "wishlist" || r.kind === "work" ? r.kind : "project",
    budgetCents:
      typeof r.budgetCents === "number" && Number.isFinite(r.budgetCents) && r.budgetCents >= 0
        ? Math.round(r.budgetCents)
        : undefined,
    autoCompleteMinutes:
      typeof r.autoCompleteMinutes === "number" &&
      Number.isFinite(r.autoCompleteMinutes) &&
      r.autoCompleteMinutes > 0
        ? Math.round(r.autoCompleteMinutes)
        : undefined,
    groupId: asString(r.groupId),
    market:
      r.market && typeof r.market === "object"
        ? {
            ignorar: migrateTags((r.market as Record<string, unknown>).ignorar),
            excluir: migrateTags((r.market as Record<string, unknown>).excluir),
          }
        : undefined,
    createdAt: asString(r.createdAt) ?? SAFE_FALLBACK_DATE,
    archivedAt: asString(r.archivedAt) ?? undefined,
    deletedAt: asString(r.deletedAt) ?? undefined,
  };
}

function migrateGrupo(raw: unknown): Grupo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = asString(r.name);
  if (!name) return null;
  return {
    id: asString(r.id) ?? crypto.randomUUID(),
    name,
    order: typeof r.order === "number" && Number.isFinite(r.order) ? r.order : 0,
    createdAt: asString(r.createdAt) ?? SAFE_FALLBACK_DATE,
  };
}

/**
 * Nomes e ids fixos das três seções de sempre — usados só UMA vez, pra
 * quadro de antes dos grupos personalizados nascer organizado do jeito que
 * já estava, em vez de largar tudo num "Outros" só porque o recurso é novo.
 */
const GRUPO_PADRAO: Record<TopicKind, { id: string; name: string; order: number }> = {
  project: { id: "grupo-projetos", name: "Projetos", order: 0 },
  work: { id: "grupo-trabalho", name: "Trabalho", order: 1 },
  wishlist: { id: "grupo-conquistas", name: "Conquistas pessoais", order: 2 },
};

type SessaoBruta = { start: string; end: string };

/** Início ilegível viraria duração `NaN` na tela; sem ele o bloco só fica parado. */
function asInstante(v: unknown): string | undefined {
  const texto = asString(v);
  return texto && !Number.isNaN(Date.parse(texto)) ? texto : undefined;
}

/**
 * Só aceita intervalo que faz sentido — início e fim de verdade, fim depois
 * do início, cada trecho uma vez. Sessão inválida ou repetida vinda de um
 * backup editado à mão não pode virar tempo a mais no total do dia.
 */
function migrateSessions(v: unknown): SessaoBruta[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const sessions = v
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s) => ({ start: asString(s.start), end: asString(s.end) }))
    .filter((s): s is SessaoBruta => !!s.start && !!s.end);
  const limpas = normalizarSessoes(sessions);
  return limpas.length > 0 ? limpas : undefined;
}

function migrateScheduleBlock(raw: unknown): ScheduleBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const date = asString(r.date);
  const title = asString(r.title);
  if (!date || !title) return null;
  const planned =
    typeof r.plannedMinutes === "number" && Number.isFinite(r.plannedMinutes) && r.plannedMinutes > 0
      ? Math.round(r.plannedMinutes)
      : 30;
  return {
    id: asString(r.id) ?? crypto.randomUUID(),
    date,
    title,
    plannedMinutes: planned,
    startedAt: asInstante(r.startedAt),
    // Tempo acumulado inválido viraria NaN e contaminaria o total do dia.
    accumulatedMs:
      typeof r.accumulatedMs === "number" && Number.isFinite(r.accumulatedMs) && r.accumulatedMs >= 0
        ? r.accumulatedMs
        : 0,
    completedAt: asString(r.completedAt),
    skippedAt: asString(r.skippedAt),
    order: typeof r.order === "number" && Number.isFinite(r.order) ? r.order : 0,
    topicId: asString(r.topicId),
    taskId: asString(r.taskId),
    isBreak: r.isBreak === true,
    openEnded: r.openEnded === true,
    parkedAt: asString(r.parkedAt),
    resumedAt: asString(r.resumedAt),
    continuaDe: asString(r.continuaDe),
    programacaoId: asString(r.programacaoId),
    metaIds: Array.isArray(r.metaIds)
      ? [...new Set(r.metaIds.filter((id): id is string => typeof id === "string" && !!id))]
      : undefined,
    sessions: migrateSessions(r.sessions),
    limiteDesdeMs:
      typeof r.limiteDesdeMs === "number" && Number.isFinite(r.limiteDesdeMs) && r.limiteDesdeMs > 0
        ? r.limiteDesdeMs
        : undefined,
  };
}

/**
 * Programação vinda de backup ou de outro aparelho. Sem nenhum dia válido da
 * semana ela nunca geraria bloco — é descartada em vez de ficar ocupando a
 * lista sem efeito. Horário inválido não precisa ser barrado aqui: a
 * duração vira zero e a materialização simplesmente ignora.
 */
function migrateProgramacao(raw: unknown): Programacao | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = asString(r.title);
  const startTime = asString(r.startTime);
  const endTime = asString(r.endTime);
  if (!title || !startTime || !endTime) return null;

  const weekdays = Array.isArray(r.weekdays)
    ? [
        ...new Set(
          r.weekdays.filter(
            (d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6
          )
        ),
      ].sort()
    : [];
  if (weekdays.length === 0) return null;

  return {
    id: asString(r.id) ?? crypto.randomUUID(),
    title,
    topicId: asString(r.topicId),
    weekdays,
    dataUnica: /^\d{4}-\d{2}-\d{2}$/.test(asString(r.dataUnica) ?? "") ? asString(r.dataUnica) : undefined,
    startTime,
    endTime,
    autoStart: r.autoStart !== false,
    diasPulados: Array.isArray(r.diasPulados)
      ? [...new Set(r.diasPulados.filter((d): d is string => typeof d === "string" && !!d))]
      : [],
    alarme: r.alarme === true ? true : undefined,
    fuso: asString(r.fuso),
    createdAt: asString(r.createdAt) ?? SAFE_FALLBACK_DATE,
    pausedAt: asString(r.pausedAt),
  };
}

/**
 * Meta vinda de backup ou de outro aparelho. Alvo e duração inválidos viram
 * 1 em vez de derrubar a meta inteira; registro que não é número positivo é
 * descartado — um "NaN páginas" contaminaria o total acumulado.
 */
function migrateMeta(raw: unknown): Meta | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = asString(r.title);
  const startDate = asString(r.startDate);
  if (!title || !startDate) return null;

  const registros: Record<string, number> = {};
  if (r.registros && typeof r.registros === "object") {
    for (const [dia, valor] of Object.entries(r.registros as Record<string, unknown>)) {
      if (typeof valor === "number" && Number.isFinite(valor) && valor > 0) registros[dia] = valor;
    }
  }

  const inteiroPositivo = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v >= 1 ? Math.round(v) : 1;

  return {
    id: asString(r.id) ?? crypto.randomUUID(),
    title,
    unit: asString(r.unit) ?? "",
    dailyTarget: inteiroPositivo(r.dailyTarget),
    startDate,
    days: inteiroPositivo(r.days),
    registros,
    ...migrateLembrete(r.lembrete),
    createdAt: asString(r.createdAt) ?? SAFE_FALLBACK_DATE,
    archivedAt: asString(r.archivedAt),
  };
}

/** Sem hora válida ou sem nenhum dia, o lembrete nunca tocaria: é como não ter. */
function migrateLembrete(raw: unknown): { lembrete?: LembreteDeMeta } {
  if (!raw || typeof raw !== "object") return {};
  const { hora, dias } = raw as Record<string, unknown>;
  if (typeof hora !== "string" || !horarioValido(hora) || !Array.isArray(dias)) return {};
  const validos = [...new Set(dias.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))];
  return validos.length > 0 ? { lembrete: { hora, dias: validos } } : {};
}

function migrateAvisosDeMetas(raw: unknown): { avisosDeMetas?: AvisosDeMetas } {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const fuso = asString(r.fuso);
  const hora = (v: unknown, padrao: string | null) => (v === null ? null : typeof v === "string" && horarioValido(v) ? v : padrao);
  return {
    avisosDeMetas: {
      tarefas: hora(r.tarefas, AVISOS_DE_METAS_PADRAO.tarefas),
      faltam: hora(r.faltam, AVISOS_DE_METAS_PADRAO.faltam),
      semana: r.semana !== false,
      atraso: r.atraso !== false,
      ...(fuso ? { fuso } : {}),
    },
  };
}

/** Sem nome ou sem ano não há o que mostrar; número inválido vira o mínimo. */
function migrateMetaDoAno(raw: unknown): MetaDoAno | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = asString(r.title);
  if (!title || typeof r.ano !== "number" || !Number.isInteger(r.ano)) return null;
  const inteiro = (v: unknown, minimo: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(minimo, Math.round(v)) : minimo;
  const createdAt = asString(r.createdAt) ?? SAFE_FALLBACK_DATE;
  return {
    id: asString(r.id) ?? crypto.randomUUID(),
    title,
    ano: r.ano,
    alvo: inteiro(r.alvo, 1),
    feito: inteiro(r.feito, 0),
    ...migrateLembrete(r.lembrete),
    createdAt,
    updatedAt: asString(r.updatedAt) ?? createdAt,
  };
}

/**
 * `dailyFocus[dia]` precisa ser uma lista de ids de tarefa — um valor
 * qualquer (número, string solta) vindo de um backup editado à mão quebrava
 * `.map`/`.includes` em runtime assim que a tela de Hoje tentava usar.
 */
function migrateDailyFocus(v: unknown): Record<string, string[]> {
  if (!v || typeof v !== "object") return {};
  const resultado: Record<string, string[]> = {};
  for (const [dia, valor] of Object.entries(v as Record<string, unknown>)) {
    if (!Array.isArray(valor)) continue;
    const ids = valor.filter((id): id is string => typeof id === "string" && !!id);
    if (ids.length > 0) resultado[dia] = ids;
  }
  return resultado;
}

function migrateWeeklyReview(raw: unknown): WeeklyReviewNote | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const weekStart = asString(r.weekStart);
  if (!weekStart) return null;
  return {
    id: asString(r.id) ?? crypto.randomUUID(),
    weekStart,
    stuck: asString(r.stuck) ?? "",
    toArchive: asString(r.toArchive) ?? "",
    nextPriority: asString(r.nextPriority) ?? "",
    wastingTime: asString(r.wastingTime) ?? "",
    createdAt: asString(r.createdAt) ?? SAFE_FALLBACK_DATE,
  };
}

/**
 * Migra qualquer formato salvo anteriormente (v0 sem prioridade, v1 com
 * `date`/prioridade de 3 níveis, ou já v2) pro modelo atual. Nunca lança —
 * dado que não dá pra recuperar vira lista vazia, não erro.
 */
export function migrateBoard(raw: unknown): Board {
  if (!raw || typeof raw !== "object") return emptyBoard();
  const r = raw as Record<string, unknown>;

  let topics = Array.isArray(r.topics)
    ? r.topics.map(migrateTopic).filter((t): t is Topic => t !== null)
    : [];

  let groups = Array.isArray(r.groups)
    ? r.groups.map(migrateGrupo).filter((g): g is Grupo => g !== null)
    : [];

  const settingsBrutos =
    typeof r.settings === "object" && r.settings !== null
      ? (r.settings as Record<string, unknown>)
      : {};
  const jaSemeouGrupos = settingsBrutos.groupsSeeded === true;

  // Quadro de antes dos grupos personalizados: nasce com as três seções que
  // já existiam (uma por vertente em uso), pra ninguém abrir o app depois
  // da atualização e ver tudo despejado num "Outros" só. Só roda UMA vez —
  // sem a marca `groupsSeeded`, apagar todos os grupos de propósito fazia a
  // próxima migração recriar os mesmos grupos sem chance de ficar sem eles.
  if (groups.length === 0 && topics.length > 0 && !jaSemeouGrupos) {
    const emUso = new Set(topics.map((t) => t.kind ?? "project"));
    groups = (Object.keys(GRUPO_PADRAO) as TopicKind[])
      .filter((kind) => emUso.has(kind))
      .map((kind) => ({ ...GRUPO_PADRAO[kind], createdAt: SAFE_FALLBACK_DATE }));
    topics = topics.map((t) =>
      t.groupId ? t : { ...t, groupId: GRUPO_PADRAO[t.kind ?? "project"].id }
    );
  }
  const tasks = Array.isArray(r.tasks)
    ? r.tasks.map(migrateTask).filter((t): t is Task => t !== null)
    : [];
  const weeklyReviews = Array.isArray(r.weeklyReviews)
    ? r.weeklyReviews.map(migrateWeeklyReview).filter((w): w is WeeklyReviewNote => w !== null)
    : [];
  const schedule = Array.isArray(r.schedule)
    ? r.schedule.map(migrateScheduleBlock).filter((b): b is ScheduleBlock => b !== null)
    : [];
  const dailyFocus = migrateDailyFocus(r.dailyFocus);

  const programacoes = Array.isArray(r.programacoes)
    ? r.programacoes.map(migrateProgramacao).filter((p): p is Programacao => p !== null)
    : [];
  // Quadro salvo antes das metas não tem a lista: nasce vazia.
  const metas = Array.isArray(r.metas)
    ? r.metas.map(migrateMeta).filter((m): m is Meta => m !== null)
    : [];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    metas,
    // Continua ausente quando não veio: ver `Board.metasDoAno`.
    ...(Array.isArray(r.metasDoAno)
      ? { metasDoAno: r.metasDoAno.map(migrateMetaDoAno).filter((m): m is MetaDoAno => m !== null) }
      : {}),
    programacoes,
    groups,
    topics,
    tasks,
    schedule,
    dailyFocus,
    weeklyReviews,
    // Board salvo antes das preferências não tem `settings`; o padrão é o
    // comportamento antigo (um cronômetro por vez).
    settings: {
      parallelTimers: settingsBrutos.parallelTimers === true,
      // Verdadeiro se já rodou (agora ou antes) — impede a próxima carga de
      // recriar grupos que a pessoa apagou de propósito.
      groupsSeeded: jaSemeouGrupos || groups.length > 0,
      ...migrateAvisosDeMetas(settingsBrutos.avisosDeMetas),
    },
  };
}
