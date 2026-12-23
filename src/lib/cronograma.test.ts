import { test } from "node:test";
import assert from "node:assert/strict";
import { dividirFila, duracaoPorExtenso, escolherDestaque, naoConcluidos, relogioDoBloco } from "./cronograma";
import { alternarFoco, MAXIMO_DE_FOCOS, tarefasDoDia } from "./hoje";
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
