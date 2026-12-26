import { normalizarSessoes } from "./tempo";
import { Board, LembreteDeMeta, Meta, MetaDoAno, Programacao, ScheduleBlock, Task, Topic, WeeklyReviewNote } from "./types";

/**
 * Assinatura canônica: JSON com as chaves de cada objeto em ordem e sem
 * chaves `undefined`.
 *
 * `JSON.stringify` puro não serve para comparar com o que volta do banco: o
 * `jsonb` do Postgres não guarda a ordem das chaves, e `undefined` some no
 * caminho. Sem normalizar, o mesmo conteúdo dava "diferente".
 */
export function assinatura(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(assinatura).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${assinatura(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

const igual = (a: unknown, b: unknown) => assinatura(a) === assinatura(b);

/**
 * Os dois lados mudaram o mesmo item desde a última versão em comum.
 *
 * Com `updatedAt` nos dois (tarefas têm), vence a edição mais recente. Sem
 * ele: se existe versão em comum, vence o local — é o que a pessoa acabou de
 * fazer neste aparelho; se NÃO existe (primeiro login aqui, ou primeira vez
 * depois desta correção), vence a nuvem — o aparelho pode estar parado há
 * dias, e deixar ele vencer era exatamente o que desfazia renomeações.
 */
function escolher<T>(local: T, remoto: T, temBase: boolean): T {
  const l = (local as { updatedAt?: unknown }).updatedAt;
  const r = (remoto as { updatedAt?: unknown }).updatedAt;
  if (typeof l === "string" && typeof r === "string" && l !== r) return l > r ? local : remoto;
  return temBase ? local : remoto;
}

/**
 * Mescla de três vias de uma coleção por chave.
 *
 * Pra cada item compara o local, o remoto e a base (a última versão que este
 * aparelho sabe estar igual à nuvem):
 * - só um lado mudou → vale a mudança (renomear no PC chega no celular, em vez
 *   de o celular "renomear de volta" pro nome velho que ainda tinha);
 * - um lado apagou e o outro não mexeu → fica apagado (antes voltava);
 * - apagou de um lado e EDITOU do outro → fica, com a edição: perder trabalho
 *   é pior que um item reaparecer;
 * - os dois mudaram → `conflito`.
 */
function mesclarPorChave<T>(
  local: T[],
  base: T[] | null,
  remoto: T[],
  chave: (x: T) => string,
  conflito: (l: T, r: T, b: T | undefined) => T
): T[] {
  const mapaR = new Map(remoto.map((x) => [chave(x), x]));
  const mapaB = base ? new Map(base.map((x) => [chave(x), x])) : null;
  const vistos = new Set<string>();
  const resultado: T[] = [];

  const decidir = (k: string, l: T | undefined, r: T | undefined) => {
    const b = mapaB?.get(k);
    if (l !== undefined && r !== undefined) {
      if (igual(l, r)) return l;
      if (b !== undefined && igual(l, b)) return r;
      if (b !== undefined && igual(r, b)) return l;
      return conflito(l, r, b);
    }
    const unico = (l ?? r) as T;
    // Existia na base e sumiu de um lado: apagado de propósito, a não ser que
    // o lado que ainda tem tenha editado depois.
    if (b !== undefined && igual(unico, b)) return undefined;
    return unico;
  };

  for (const l of local) {
    const k = chave(l);
    if (vistos.has(k)) continue;
    vistos.add(k);
    const v = decidir(k, l, mapaR.get(k));
    if (v !== undefined) resultado.push(v);
  }
  for (const r of remoto) {
    const k = chave(r);
    if (vistos.has(k)) continue;
    vistos.add(k);
    const v = decidir(k, undefined, r);
    if (v !== undefined) resultado.push(v);
  }
  return resultado;
}

/** Mapa `chave → valor` mesclado em três vias, entrada a entrada. */
function mesclarMapa<V>(
  local: Record<string, V>,
  base: Record<string, V> | null,
  remoto: Record<string, V>,
  conflito: (l: V, r: V) => V
): Record<string, V> {
  const paraLista = (m: Record<string, V>) => Object.entries(m).map(([k, v]) => ({ k, v }));
  const lista = mesclarPorChave(
    paraLista(local),
    base ? paraLista(base) : null,
    paraLista(remoto),
    (e) => e.k,
    (l, r) => ({ k: l.k, v: conflito(l.v, r.v) })
  );
  return Object.fromEntries(lista.map((e) => [e.k, e.v]));
}

/** Pôr um lembrete no PC e marcar o dia no celular são mudanças diferentes: valem as duas. */
function lembreteMesclado<T extends { lembrete?: LembreteDeMeta }>(l: T, r: T, b: T | undefined, vence: T) {
  const lembrete =
    b && igual(l.lembrete, b.lembrete) ? r.lembrete : b && igual(r.lembrete, b.lembrete) ? l.lembrete : vence.lembrete;
  return { lembrete };
}

/**
 * Metas: o mesmo dia anotado nos dois aparelhos é mesclado dia a dia. Só um
 * lado anotou → vale a anotação (inclusive desfazer). Os dois mexeram no
 * mesmo dia → o maior valor, que nunca inventa progresso.
 */
function conflitoDeMeta(temBase: boolean) {
  return (l: Meta, r: Meta, b: Meta | undefined): Meta => ({
    ...escolher(l, r, temBase),
    ...lembreteMesclado(l, r, b, escolher(l, r, temBase)),
    registros: mesclarMapa(l.registros, b?.registros ?? null, r.registros, (x, y) => Math.max(x, y)),
  });
}

/**
 * Meta do ano: somar 1 no celular e corrigir o nome no PC valem os dois. Quando
 * os dois lados mexeram no feito, fica o maior, que nunca inventa progresso.
 */
function conflitoDeMetaDoAno(temBase: boolean) {
  return (l: MetaDoAno, r: MetaDoAno, b: MetaDoAno | undefined): MetaDoAno => ({
    ...escolher(l, r, temBase),
    ...lembreteMesclado(l, r, b, escolher(l, r, temBase)),
    feito: b && l.feito === b.feito ? r.feito : b && r.feito === b.feito ? l.feito : Math.max(l.feito, r.feito),
  });
}

/**
 * A ligação com o ZXP Market é mesclada à parte. Um aparelho acabou de ligar a
 * tarefa e o outro, no mesmo instante, a renomeou: a renomeação vence, mas a
 * ligação não pode ir junto pro lixo — sem ela a tarefa ficaria sobrando lá.
 *
 * Menos quando quem vence está na lixeira porque a tarefa SAIU do Market: lixeira
 * com ligação é um pedido de exclusão, e apagaria de lá, pra todo mundo, algo que
 * ninguém mandou apagar.
 *
 * O andamento (coluna, conclusão) também é mesclado à parte: iniciar no PC e
 * corrigir o título no celular são duas mudanças diferentes, e a do celular,
 * por ser mais nova, devolvia a tarefa pra "A fazer" com o relógio correndo.
 */
const ANDAMENTO = ["status", "completedAt", "recurrenceSpawned"] as const;
const andamento = (t: Task | undefined) => ANDAMENTO.map((k) => t?.[k] ?? null);

function conflitoDeTarefa(temBase: boolean) {
  return (l: Task, r: Task, b: Task | undefined): Task => {
    let vence = escolher(l, r, temBase);
    const perde = vence === l ? r : l;
    if (b && igual(andamento(vence), andamento(b)) && !igual(andamento(perde), andamento(b))) {
      vence = {
        ...vence,
        status: perde.status,
        completedAt: perde.completedAt,
        recurrenceSpawned: perde.recurrenceSpawned,
      };
    }
    if (vence.deletedAt && vence.market === "saiu") return vence;
    if (igual(l.market, b?.market)) return { ...vence, market: r.market };
    if (igual(r.market, b?.market)) return { ...vence, market: l.market };
    return vence;
  };
}

/** Apagada de vez num aparelho: o recado pro Market não pode se perder no conflito. */
function conflitoDeTopico(temBase: boolean) {
  return (l: Topic, r: Topic): Topic => {
    const vence = escolher(l, r, temBase);
    if (!vence.market) return vence;
    const excluir = [...new Set([...(l.market?.excluir ?? []), ...(r.market?.excluir ?? [])])];
    return { ...vence, market: { ...vence.market, excluir } };
  };
}

/**
 * O mesmo bloco mexido nos dois aparelhos.
 *
 * Bloco não tem `updatedAt`, então o que cada lado mudou é visto campo a campo
 * contra a versão em comum: pausar no celular e renomear no PC valem os dois. O
 * tempo anda junto, como um campo só. Se os DOIS mexeram no tempo, ficam todos os
 * trechos trabalhados, e o estado (correndo, pausado, concluído) é o do gesto
 * mais recente.
 */
const DO_TEMPO = [
  "startedAt", "accumulatedMs", "sessions", "completedAt", "skippedAt", "parkedAt", "resumedAt", "limiteDesdeMs",
] as const satisfies readonly (keyof ScheduleBlock)[];
type Tempo = Pick<ScheduleBlock, (typeof DO_TEMPO)[number]>;
const tempoDe = (b: ScheduleBlock) => Object.fromEntries(DO_TEMPO.map((k) => [k, b[k]])) as unknown as Tempo;

function ultimoGesto(b: ScheduleBlock): number {
  return Math.max(
    0,
    ...[b.startedAt, b.completedAt, b.skippedAt, b.parkedAt, b.resumedAt, ...(b.sessions ?? []).map((s) => s.end)]
      .map((v) => Date.parse(v ?? ""))
      .filter((ms) => !Number.isNaN(ms))
  );
}

function juntarTempo(l: ScheduleBlock, r: ScheduleBlock): Tempo {
  const [a, b] = [ultimoGesto(l), ultimoGesto(r)];
  // Empate resolvido pelo conteúdo, pra os dois aparelhos escolherem igual.
  const [vence, perde] = a > b || (a === b && assinatura(tempoDe(l)) > assinatura(tempoDe(r))) ? [l, r] : [r, l];
  const trechos = [...(l.sessions ?? []), ...(r.sessions ?? [])];
  let startedAt = vence.startedAt;
  if (perde.startedAt && !vence.startedAt) {
    // Fechado de um lado, correndo do outro: o que correu até o fechamento conta.
    const fim = Math.max(a, b);
    if (fim > Date.parse(perde.startedAt)) trechos.push({ start: perde.startedAt, end: new Date(fim).toISOString() });
  } else if (perde.startedAt && startedAt && Date.parse(perde.startedAt) < Date.parse(startedAt)) {
    startedAt = perde.startedAt;
  }
  const sessions = normalizarSessoes(trechos);
  if (startedAt) {
    // Trecho já fechado que alcança o que está correndo: não conta duas vezes.
    const ate = Math.max(0, ...sessions.filter((s) => s.start <= startedAt!).map((s) => Date.parse(s.end)));
    if (ate > Date.parse(startedAt)) startedAt = new Date(ate).toISOString();
  }
  const soma = (s: { start: string; end: string }[] | undefined) =>
    normalizarSessoes(s ?? []).reduce((t, x) => t + Date.parse(x.end) - Date.parse(x.start), 0);
  // Tempo digitado ou antigo, sem horário: vale o maior, que nunca inventa.
  const semHorario = Math.max(0, ...[l, r].map((x) => x.accumulatedMs - soma(x.sessions)));
  return {
    ...tempoDe(vence),
    startedAt,
    sessions: sessions.length > 0 ? sessions : undefined,
    accumulatedMs: soma(sessions) + semHorario,
  };
}

function conflitoDeBloco(temBase: boolean) {
  return (l: ScheduleBlock, r: ScheduleBlock, b: ScheduleBlock | undefined): ScheduleBlock => {
    const vence = { ...escolher(l, r, temBase) } as Record<keyof ScheduleBlock, unknown>;
    if (b) {
      for (const k of new Set([...Object.keys(l), ...Object.keys(r)]) as Set<keyof ScheduleBlock>) {
        if (igual(l[k], b[k])) vence[k] = r[k];
        else if (igual(r[k], b[k])) vence[k] = l[k];
      }
    }
    const mesclado = vence as unknown as ScheduleBlock;
    if (b && igual(tempoDe(l), tempoDe(b))) return { ...mesclado, ...tempoDe(r) };
    if (b && igual(tempoDe(r), tempoDe(b))) return { ...mesclado, ...tempoDe(l) };
    return { ...mesclado, ...juntarTempo(l, r) };
  };
}

/** Feriado tirado num aparelho precisa valer no outro — senão o bloco volta. */
function conflitoDeProgramacao(temBase: boolean) {
  return (l: Programacao, r: Programacao): Programacao => ({
    ...escolher(l, r, temBase),
    diasPulados: [...new Set([...(l.diasPulados ?? []), ...(r.diasPulados ?? [])])],
  });
}

const quantos = (b: Board) =>
  b.topics.length + b.tasks.length + b.schedule.length + (b.metas?.length ?? 0) + (b.metasDoAno?.length ?? 0);

/**
 * Um dos lados está sem NADA e a base não estava: é armazenamento perdido ou
 * leitura ruim, não alguém que apagou tudo. Sem base a mescla só soma, então o
 * lado cheio sobrevive em vez de ser esvaziado junto.
 *
 * A nuvem vazia exige uma base com mais conteúdo: quem tinha um projeto só e o
 * apagou no celular espera que ele suma do computador também.
 */
const sumiuInteiro = (local: Board, remoto: Board, base: Board) =>
  (quantos(local) === 0 && quantos(base) > 0) || (quantos(remoto) === 0 && quantos(base) >= 5);

/**
 * Une o quadro deste aparelho com o da nuvem.
 *
 * `base` é a última versão que este aparelho sabe estar igual à nuvem — é o
 * que permite distinguir "eu mudei isto" de "isto só está velho aqui". Sem
 * ela (`null`), tudo que difere é tratado como conflito e a nuvem vence.
 */
export function sincronizarQuadros(local: Board, baseConhecida: Board | null, remoto: Board): Board {
  const base = baseConhecida && sumiuInteiro(local, remoto, baseConhecida) ? null : baseConhecida;
  const temBase = base !== null;
  const padrao = <T,>(l: T, r: T) => escolher(l, r, temBase);
  const porId = <T extends { id: string }>(x: T) => x.id;

  const topics = mesclarPorChave(local.topics, base?.topics ?? null, remoto.topics, porId, conflitoDeTopico(temBase));
  const groups = mesclarPorChave(local.groups ?? [], base?.groups ?? null, remoto.groups ?? [], porId, padrao);
  const schedule = mesclarPorChave<ScheduleBlock>(
    local.schedule,
    base?.schedule ?? null,
    remoto.schedule,
    porId,
    conflitoDeBloco(temBase)
  );
  const metas = mesclarPorChave(
    local.metas ?? [],
    base?.metas ?? null,
    remoto.metas ?? [],
    porId,
    conflitoDeMeta(temBase)
  );
  // Lado sem a lista é app antigo, que não a conhece: vale a de quem tem.
  const metasDoAno =
    local.metasDoAno && remoto.metasDoAno
      ? mesclarPorChave(
          local.metasDoAno,
          base?.metasDoAno ?? null,
          remoto.metasDoAno,
          porId,
          conflitoDeMetaDoAno(temBase)
        )
      : (local.metasDoAno ?? remoto.metasDoAno);
  const programacoes = mesclarPorChave(
    local.programacoes ?? [],
    base?.programacoes ?? null,
    remoto.programacoes ?? [],
    porId,
    conflitoDeProgramacao(temBase)
  );

  // Tarefa cujo tópico não existe em lugar nenhum ficaria invisível. Só
  // descarta a que veio de fora — a que já está aqui é da pessoa e fica.
  const idsTopicos = new Set(topics.map((t) => t.id));
  const idsLocais = new Set(local.tasks.map((t) => t.id));
  const tasks = mesclarPorChave<Task>(local.tasks, base?.tasks ?? null, remoto.tasks, porId, conflitoDeTarefa(temBase))
    .filter((t) => idsLocais.has(t.id) || idsTopicos.has(t.topicId));

  // Revisão é uma por SEMANA: os dois aparelhos podem ter criado a da mesma
  // semana com ids diferentes, e duas revisões da mesma semana não fazem sentido.
  const semanas = new Set<string>();
  const weeklyReviews = mesclarPorChave<WeeklyReviewNote>(
    local.weeklyReviews,
    base?.weeklyReviews ?? null,
    remoto.weeklyReviews,
    porId,
    padrao
  ).filter((w) => (semanas.has(w.weekStart) ? false : (semanas.add(w.weekStart), true)));

  const dailyFocus = mesclarMapa(local.dailyFocus, base?.dailyFocus ?? null, remoto.dailyFocus, padrao);

  const settings =
    base && igual(local.settings, base.settings)
      ? remoto.settings
      : base && igual(remoto.settings, base.settings)
        ? local.settings
        : padrao(local.settings, remoto.settings);

  return {
    ...local,
    topics,
    tasks,
    groups,
    schedule,
    weeklyReviews,
    dailyFocus,
    settings,
    metas,
    ...(metasDoAno ? { metasDoAno } : {}),
    programacoes,
  };
}
