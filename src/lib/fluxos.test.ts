process.env.TZ = "America/Sao_Paulo";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Board, emptyBoard, Meta, Task } from "./types";
import { elapsedMs, isRunning } from "./schedule";
import { concluirTarefa, desfazer, fotografar, iniciarTarefa, Momento } from "./task-execution";
import { resumoDoDia, tempoDosProjetos } from "./tempo";

const MIN = 60_000;
const HOJE = "2026-12-23";
const em = (hhmm: string, hoje = HOJE): Momento => ({ agoraMs: new Date(`${hoje}T${hhmm}:00`).getTime(), hoje });
const ANTES = "2026-12-20T12:00:00.000Z";

const tarefa = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id, topicId: "p", title: id, status: "todo", priority: "medium",
    createdAt: ANTES, updatedAt: ANTES, checklist: [], tags: [], ...over,
  }) as Task;
const meta = (over: Partial<Meta> = {}): Meta => ({
  id: "m", title: "Ler", unit: "páginas", dailyTarget: 2, startDate: "2026-12-01", days: 60,
  registros: {}, createdAt: ANTES, ...over,
});
const quadro = (over: Partial<Board> = {}): Board => ({
  ...emptyBoard(),
  topics: ["p", "q"].map((id) => ({ id, name: id, color: "#000", createdAt: ANTES })),
  tasks: [tarefa("A"), tarefa("B")],
  ...over,
});
const minutos = (b: Board, id: string, m: Momento) =>
  b.schedule.filter((x) => x.taskId === id).reduce((s, x) => s + elapsedMs(x, m.agoraMs), 0) / MIN;
const doDia = (b: Board, m: Momento) =>
  resumoDoDia(b.schedule.filter((x) => x.date === m.hoje), b.schedule, m.hoje, m.agoraMs).relogioMs / MIN;
const correndo = (b: Board) => b.schedule.filter(isRunning).map((x) => x.taskId).sort();

test("uma manhã com dois cronômetros: concluir A, seguir em B, reabrir A", () => {
  let b = quadro({ settings: { ...emptyBoard().settings, parallelTimers: true } });
  b = iniciarTarefa(b, "A", em("09:00")).board;
  b = iniciarTarefa(b, "B", em("09:00")).board;
  assert.deepEqual(correndo(b), ["A", "B"]);

  b = concluirTarefa(b, "A", em("09:10"));
  assert.deepEqual(correndo(b), ["B"]);
  assert.deepEqual([minutos(b, "A", em("09:30")), minutos(b, "B", em("09:30")), doDia(b, em("09:30"))], [10, 30, 30]);

  b = iniciarTarefa(b, "A", em("09:30")).board;
  assert.equal(b.tasks.find((t) => t.id === "A")!.status, "doing");
  assert.equal(minutos(b, "A", em("09:35")), 15);

  b = concluirTarefa(b, "A", em("09:35"));
  const fim = em("10:00");
  assert.deepEqual([minutos(b, "A", fim), minutos(b, "B", fim), doDia(b, fim)], [15, 60, 60]);
  assert.equal(b.schedule.filter((x) => x.taskId === "A").length, 1);
  const { projetos } = tempoDosProjetos(b.schedule, HOJE, HOJE, fim.agoraMs);
  assert.deepEqual(projetos.map((p) => [p.topicId, p.relogioMs / MIN]), [["p", 60]]);
});

describe("recorrente em dois projetos, ligada a uma meta", () => {
  const comMeta = (registros: Record<string, number> = {}) =>
    quadro({
      tasks: [tarefa("A", {
        extraTopicIds: ["q"], metaIds: ["m"], dueDate: HOJE, recurrence: { frequency: "daily" },
      } as Partial<Task>)],
      metas: [meta({ registros })],
    });
  const concluirDuasVezes = (inicio: Board) => {
    let b = concluirTarefa(iniciarTarefa(inicio, "A", em("10:00")).board, "A", em("10:10"));
    b = iniciarTarefa(b, "A", em("10:30")).board;
    return concluirTarefa(b, "A", em("10:40"));
  };

  test("concluir, reabrir e concluir: uma próxima e um crédito", () => {
    const b = concluirDuasVezes(comMeta());
    assert.equal(b.tasks.length, 2);
    assert.equal(b.tasks.filter((t) => t.status === "done").length, 1);
    assert.deepEqual(b.metas[0].registros, { [HOJE]: 2 });
    assert.equal(minutos(b, "A", em("11:00")), 20);
  });

  test("o que foi anotado à mão, acima da meta, continua valendo", () => {
    assert.deepEqual(concluirDuasVezes(comMeta({ [HOJE]: 7 })).metas[0].registros, { [HOJE]: 7 });
  });

  test("desfazer devolve a contagem e some com a próxima", () => {
    const b = iniciarTarefa(comMeta(), "A", em("10:00")).board;
    const foto = fotografar(b, { taskId: "A" });
    const volta = desfazer(concluirTarefa(b, "A", em("10:10")), foto, em("10:11"));
    assert.equal(volta.tasks.length, 1);
    assert.deepEqual(correndo(volta), ["A"]);
    assert.equal(minutos(volta, "A", em("10:15")), 15);
  });
});

test("relógio do aparelho atrasado não gera tempo negativo", () => {
  const b = iniciarTarefa(quadro(), "A", em("10:00")).board;
  assert.equal(minutos(b, "A", em("09:50")), 0);
  assert.equal(doDia(b, em("09:50")), 0);
  assert.equal(minutos(concluirTarefa(b, "A", em("09:50")), "A", em("11:00")), 0);
});
