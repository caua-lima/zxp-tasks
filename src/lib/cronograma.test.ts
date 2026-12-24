import { test } from "node:test";
import assert from "node:assert/strict";
import {
  comVindosDeAntes,
  dividirFila,
  duracaoPorExtenso,
  escolherDestaque,
  naoConcluidos,
  origemDoBloco,
  relogioDoBloco,
  vindosDeAntes,
} from "./cronograma";
import { alternarFoco, MAXIMO_DE_FOCOS, tarefasDoDia } from "./hoje";
import { textoDoProgresso } from "./percurso";
import { visibleTasks } from "./task-utils";
import { ScheduleBlock, Task } from "./types";

const DIA = "2026-09-02";
const as = (h: string) => new Date(`${DIA}T${h}:00`).toISOString();
const ms = (h: string) => Date.parse(as(h));
const bloco = (p: Partial<ScheduleBlock> & { id: string }): ScheduleBlock => ({
  date: DIA,
  title: p.id,
  plannedMinutes: 40,
  accumulatedMs: 0,
  order: 0,
  ...p,
});
const MIN = 60_000;
const tarefa = (p: Partial<Task> & { id: string }): Task => ({
  description: "",
  tags: [],
  checklist: [],
  topicId: "p",
  title: p.id,
  status: "todo",
  priority: "medium",
  createdAt: as("08:00"),
  updatedAt: as("08:00"),
  ...p,
});

test("relógio: livre conta pra cima; temporizado mostra o que resta e depois o excedente", () => {
  const livre = bloco({ id: "l", openEnded: true, startedAt: as("10:00") });
  const curto = bloco({ id: "c", plannedMinutes: 20, startedAt: as("10:00") });
  assert.deepEqual(relogioDoBloco(livre, ms("10:30")), { texto: "30:00", legenda: "decorridos", tom: "ativo", percentual: null });
  assert.deepEqual(relogioDoBloco(curto, ms("10:12")), { texto: "08:00", legenda: "restantes", tom: "ativo", percentual: 60 });
  assert.deepEqual(relogioDoBloco(curto, ms("10:30")), { texto: "+10:00", legenda: "além do previsto", tom: "risco", percentual: 100 });
});

test("relógio: pausado guarda o tempo; concluído mostra o usado, nunca o que sobrou", () => {
  const pausado = bloco({ id: "p", accumulatedMs: 12 * MIN });
  assert.equal(relogioDoBloco(pausado, ms("15:00")).texto, "28:00");
  assert.equal(relogioDoBloco(pausado, ms("15:00")).legenda, "restantes, pausado");
  const feito = relogioDoBloco(bloco({ id: "f", accumulatedMs: 12 * MIN, completedAt: as("10:12") }), ms("15:00"));
  assert.deepEqual([feito.texto, feito.legenda, feito.percentual], ["12:00", "usados", null]);
  assert.equal(relogioDoBloco(bloco({ id: "s", completedAt: as("10:12") }), ms("15:00")).texto, "");
});

test("relógio: pulado e guardado nunca se passam por concluídos", () => {
  const pulado = relogioDoBloco(bloco({ id: "x", accumulatedMs: 5 * MIN, skippedAt: as("11:00") }), ms("12:00"));
  assert.deepEqual([pulado.texto, pulado.legenda, pulado.tom], ["05:00", "não feito", "neutro"]);
  assert.equal(relogioDoBloco(bloco({ id: "g", programacaoId: "k", skippedAt: as("11:00") }), ms("12:00")).legenda, "não aconteceu");
  assert.equal(relogioDoBloco(bloco({ id: "e", parkedAt: as("11:00") }), ms("12:00")).legenda, "guardado pra depois");
});

test("destaque: quem corre vence, a escolha vale entre os que correm e o intervalo nunca entra", () => {
  const a = bloco({ id: "a" });
  const b = bloco({ id: "b", startedAt: as("10:00") });
  const c = bloco({ id: "c", startedAt: as("10:00") });
  const pausa = bloco({ id: "i", isBreak: true, startedAt: as("10:00") });
  assert.equal(escolherDestaque([pausa, a, b, c], null)?.id, "b");
  assert.equal(escolherDestaque([pausa, a, b, c], "c")?.id, "c");
  assert.equal(escolherDestaque([pausa, a, b, c], "a")?.id, "b");
  assert.equal(escolherDestaque([pausa, a], null)?.id, "a");
  assert.equal(escolherDestaque([pausa], null), null);
});

test("destaque: pausar mantém o cartão no lugar; concluir passa pro primeiro aberto", () => {
  const a = bloco({ id: "a" });
  const b = bloco({ id: "b", accumulatedMs: MIN });
  assert.equal(escolherDestaque([a, b], "b")?.id, "b");
  assert.equal(escolherDestaque([a, { ...b, completedAt: as("10:00") }], "b")?.id, "a");
});

test("fila: cada bloco aparece uma vez, no lugar certo, e o destaque não se repete", () => {
  const blocos = [
    bloco({ id: "destaque", startedAt: as("10:00") }),
    bloco({ id: "junto", startedAt: as("10:00") }),
    bloco({ id: "pausa", isBreak: true, startedAt: as("10:00") }),
    bloco({ id: "proximo" }),
    bloco({ id: "guardado", parkedAt: as("09:00") }),
    bloco({ id: "retomado", parkedAt: as("09:00") }),
    bloco({ id: "feito", completedAt: as("09:00") }),
    bloco({ id: "pulado", skippedAt: as("09:00") }),
  ];
  const f = dividirFila(blocos, "destaque", [...blocos, bloco({ id: "cont", date: "2026-09-03", continuaDe: "retomado" })]);
  const ids = (l: ScheduleBlock[]) => l.map((x) => x.id);
  assert.deepEqual(ids(f.tambemCorrendo), ["junto", "pausa"]);
  assert.deepEqual(ids(f.proximos), ["proximo"]);
  assert.deepEqual(ids(f.emEspera), ["guardado"]);
  assert.deepEqual(ids(f.historico), ["retomado", "feito", "pulado"]);
  assert.equal(naoConcluidos(blocos), "2 guardados · 1 não feito");
  assert.equal(naoConcluidos([blocos[0]]), "");
});

test("duração por extenso", () => {
  assert.deepEqual([0, 47, 66, 180].map((m) => duracaoPorExtenso(m * MIN)), ["0min", "47min", "1h\u00a006min", "3h"]);
  assert.equal(duracaoPorExtenso(-5), "0min");
});

test("Hoje: a régua do dia não muda com filtro, não duplica e não abre uma quarta vaga", () => {
  const tasks = [
    tarefa({ id: "A", status: "done", completedAt: as("09:00") }),
    tarefa({ id: "B" }),
    tarefa({ id: "C", priority: "high", dueDate: DIA }),
  ];
  const r = tarefasDoDia(tasks, ["A", "B", "C"], DIA);
  assert.deepEqual([r.feitas, r.total, r.focosFeitos, r.vagas], [1, 3, 1, 0]);
  // Filtrar é da tela: o conjunto que entra aqui é sempre o inteiro.
  assert.equal(visibleTasks(tasks).filter((t) => t.priority === "high").length, 1);
  assert.equal(r.focos.length, MAXIMO_DE_FOCOS);
});

test("Hoje: foco apagado não ocupa vaga; reaberta deixa de contar como feita", () => {
  const tasks = [
    tarefa({ id: "A", deletedAt: as("09:00") }),
    tarefa({ id: "B", status: "doing", completedAt: as("09:00") }),
  ];
  const r = tarefasDoDia(tasks, ["A", "B", "sumiu", "B"], DIA);
  assert.deepEqual([r.focos.map((t) => t.id), r.vagas, r.feitas, r.total], [["B"], 2, 0, 1]);
  assert.deepEqual(tarefasDoDia([], [], DIA).total, 0);
});

test("Hoje: a vaga de um foco apagado volta a ficar livre, e a quarta escolha não entra", () => {
  const tasks = ["A", "B", "C", "D"].map((id) => tarefa({ id }));
  const comApagadas = [...tasks, tarefa({ id: "X", deletedAt: as("09:00") }), tarefa({ id: "Y", archivedAt: as("09:00") })];
  assert.deepEqual(alternarFoco(comApagadas, ["X", "Y", "A"], "B"), ["A", "B"]);
  assert.deepEqual(alternarFoco(tasks, ["A", "B", "C"], "D"), ["A", "B", "C"]);
  assert.deepEqual(alternarFoco(tasks, ["A", "B", "C"], "B"), ["A", "C"]);
  assert.deepEqual(alternarFoco(tasks, [], "sumiu"), []);
});

// ---- depois da meia-noite ----
const VIRADA = "2026-09-03";
const amanha = (h: string) => new Date(`${VIRADA}T${h}:00`).toISOString();
const trecho = (start: string, end: string) => ({
  sessions: [{ start, end }],
  accumulatedMs: Date.parse(end) - Date.parse(start),
});
const ids = (blocos: ScheduleBlock[]) => blocos.map((b) => b.id);

test("virada: o que corre e o que foi pausado à noite continuam na lista de hoje", () => {
  const schedule = [
    bloco({ id: "correndo", startedAt: as("22:20") }),
    bloco({ id: "pausado", taskId: "a", ...trecho(as("21:40"), as("22:15")) }),
    bloco({ id: "nem-comecou" }),
    bloco({ id: "feito", ...trecho(as("20:00"), as("20:30")), completedAt: as("20:30") }),
    bloco({ id: "guardado", ...trecho(as("20:00"), as("20:30")), parkedAt: as("20:30") }),
    bloco({ id: "hoje", date: VIRADA }),
  ];
  assert.deepEqual(ids(vindosDeAntes(schedule, [tarefa({ id: "a", status: "doing" })], VIRADA)), ["correndo", "pausado"]);
  // Visto no próprio dia, nada muda.
  assert.deepEqual(vindosDeAntes(schedule, [], DIA), []);
});

test("virada: correndo aparece de qualquer dia; pausado some depois de um dia parado", () => {
  const schedule = [
    bloco({ id: "esquecido", date: "2026-08-30", startedAt: as("10:00") }),
    bloco({ id: "velho", date: "2026-08-30", ...trecho("2026-08-30T13:00:00.000Z", "2026-08-30T14:00:00.000Z") }),
    // De três dias atrás, mas só parou ontem: pausar não pode fazer sumir.
    bloco({ id: "parou-ontem", date: "2026-08-30", ...trecho(as("10:00"), as("11:00")) }),
  ];
  assert.deepEqual(ids(vindosDeAntes(schedule, [], VIRADA)), ["esquecido", "parou-ontem"]);
});

test("virada: concluir depois da meia-noite vai pro histórico de hoje, e “Já fiz” não", () => {
  const schedule = [
    bloco({ id: "fechado", ...trecho(as("23:40"), amanha("00:20")), completedAt: amanha("00:20") }),
    bloco({ id: "ja-fiz", accumulatedMs: 40 * MIN, completedAt: amanha("09:00") }),
  ];
  assert.deepEqual(ids(vindosDeAntes(schedule, [], VIRADA)), ["fechado"]);
});

test("virada: não repete o que já continua hoje nem ressuscita tarefa encerrada", () => {
  const pausado = (id: string, taskId: string) => bloco({ id, taskId, ...trecho(as("21:40"), as("22:15")) });
  const schedule = [
    pausado("continuado", "a"),
    bloco({ id: "cont", date: VIRADA, taskId: "a", continuaDe: "continuado", startedAt: amanha("00:04") }),
    pausado("replanejado", "b"),
    bloco({ id: "plano", date: VIRADA, taskId: "b" }),
    pausado("feita", "c"),
    pausado("lixeira", "d"),
  ];
  const tasks = [
    tarefa({ id: "a", status: "doing" }),
    tarefa({ id: "b", status: "doing" }),
    tarefa({ id: "c", status: "done", completedAt: as("22:30") }),
    tarefa({ id: "d", status: "doing", deletedAt: as("22:30") }),
  ];
  assert.deepEqual(vindosDeAntes(schedule, tasks, VIRADA), []);
});

test("virada: na lista, o de hoje vem antes, e o encerrado vai pro fim", () => {
  const [hoje, feitoHoje] = [bloco({ id: "hoje" }), bloco({ id: "feito-hoje", completedAt: amanha("00:10") })];
  const [antes, feitoAntes] = [bloco({ id: "antes" }), bloco({ id: "feito-antes", completedAt: amanha("00:20") })];
  assert.deepEqual(ids(comVindosDeAntes([hoje, feitoHoje], [feitoAntes, antes])), [
    "hoje", "antes", "feito-hoje", "feito-antes",
  ]);
});

test("virada: cada bloco diz de onde veio", () => {
  const ontem = bloco({ id: "f", ...trecho(as("21:40"), as("22:15")) });
  const cont = bloco({ id: "c", date: VIRADA, continuaDe: "f", startedAt: amanha("00:04") });
  const todos = [ontem, cont];
  assert.equal(origemDoBloco(todos, ontem, VIRADA), "começou ontem");
  assert.equal(origemDoBloco(todos, ontem, DIA), undefined);
  assert.equal(origemDoBloco(todos, cont, VIRADA), "inclui 35min de ontem");
  assert.match(origemDoBloco(todos, ontem, "2026-09-05")!, /^começou em 2 de set/);
  assert.equal(textoDoProgresso({ feitos: 0, total: 0 }, 2), "2 blocos de antes em aberto");
  assert.equal(textoDoProgresso({ feitos: 0, total: 0 }), "Nenhum bloco de trabalho");
});
