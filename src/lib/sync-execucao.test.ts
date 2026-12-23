process.env.TZ = "America/Sao_Paulo";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isRunning, pauseBlock } from "./schedule";
import { assinatura, sincronizarQuadros } from "./sync-merge";
import { pararRelogiosImportados } from "./task-backup";
import {
  concluirTarefa,
  iniciarTarefa,
  Momento,
  mudarStatus,
  pararTarefas,
  reconciliarExecucoes,
} from "./task-execution";
import { wallClockMs } from "./tempo";
import { Board, emptyBoard, ScheduleBlock, Task } from "./types";

const MIN = 60_000;
const HOJE = "2026-12-23";
const em = (hhmm: string): Momento => ({ agoraMs: new Date(`${HOJE}T${hhmm}:00`).getTime(), hoje: HOJE });
const iso = (hhmm: string) => new Date(em(hhmm).agoraMs).toISOString();

const tarefa = (id: string): Task => ({
  id, topicId: "p", title: id, description: "", status: "todo", priority: "medium",
  tags: [], checklist: [], createdAt: iso("07:00"), updatedAt: iso("07:00"),
});
const quadro = (over: Partial<Board> = {}): Board => ({
  ...emptyBoard(),
  topics: [{ id: "p", name: "Projeto", color: "#000", createdAt: iso("07:00") }],
  tasks: [tarefa("A"), tarefa("B")],
  ...over,
});
const inicia = (b: Board, id: string, hora: string) => iniciarTarefa(b, id, em(hora)).board;
const editar = (b: Board, id: string, mudanca: Partial<Task>): Board => ({
  ...b, tasks: b.tasks.map((t) => (t.id === id ? { ...t, ...mudanca } : t)),
});
const mexerNoBloco = (b: Board, mudar: (x: ScheduleBlock) => ScheduleBlock): Board => ({
  ...b, schedule: b.schedule.map(mudar),
});
const ativos = (b: Board) => b.schedule.filter(isRunning);
const status = (b: Board, id: string) => b.tasks.find((t) => t.id === id)!.status;

/**
 * Os dois aparelhos saíram da mesma base, mexeram sem internet e depois
 * receberam o quadro um do outro. Confere que chegam ao MESMO resultado e que
 * receber de novo não muda mais nada.
 */
function encontro(base: Board, a: Board, b: Board, hora: string): Board {
  const { agoraMs } = em(hora);
  const emA = reconciliarExecucoes(sincronizarQuadros(a, base, b), agoraMs);
  const emB = reconciliarExecucoes(sincronizarQuadros(b, base, a), agoraMs);
  const canonico = (x: Board) =>
    assinatura({
      tasks: [...x.tasks].sort((p, q) => (p.id < q.id ? -1 : 1)),
      schedule: [...x.schedule].sort((p, q) => (p.id < q.id ? -1 : 1)),
    });
  assert.equal(canonico(emA), canonico(emB), "os dois aparelhos precisam concordar");
  assert.equal(canonico(reconciliarExecucoes(sincronizarQuadros(emA, emA, emB), agoraMs)), canonico(emA), "receber de novo não muda nada");
  return emA;
}

describe("dois aparelhos sem internet", () => {
  test("a mesma tarefa iniciada nos dois vira uma contagem só, desde o primeiro início", () => {
    const base = quadro();
    const r = encontro(base, inicia(base, "A", "10:00"), inicia(base, "A", "10:10"), "10:30");
    assert.equal(ativos(r).length, 1);
    assert.equal(ativos(r)[0].startedAt, iso("10:00"));
    assert.equal(wallClockMs(r.schedule, em("10:30").agoraMs), 30 * MIN);
    assert.equal(status(r, "A"), "doing");
  });

  test("blocos diferentes da mesma tarefa: fica o que começou antes, e o trecho fechado do outro não se perde", () => {
    const planejado = (id: string, order: number): ScheduleBlock => ({
      id, date: HOJE, title: "A", taskId: "A", plannedMinutes: 40, accumulatedMs: 0, order,
    });
    const base = quadro({ schedule: [planejado("manha", 0), planejado("tarde", 1)] });
    const liga = (b: Board, id: string, sessoes: ScheduleBlock["sessions"], desde: string) => {
      const ligado = mexerNoBloco(b, (x) =>
        x.id === id
          ? { ...x, startedAt: iso(desde), sessions: sessoes, accumulatedMs: sessoes ? 10 * MIN : 0 }
          : x
      );
      return editar(ligado, "A", { status: "doing", updatedAt: iso(desde) });
    };
    const a = liga(base, "manha", undefined, "10:00");
    const b = liga(base, "tarde", [{ start: iso("09:00"), end: iso("09:10") }], "10:05");
    const r = encontro(base, a, b, "10:30");
    assert.deepEqual(ativos(r).map((x) => x.id), ["manha"]);
    assert.equal(r.schedule.length, 2);
    assert.equal(wallClockMs(r.schedule, em("10:30").agoraMs), 40 * MIN);
  });

  test("concluída no celular enquanto corria no PC: para no instante da conclusão", () => {
    const base = inicia(quadro(), "A", "10:00");
    const r = encontro(base, base, concluirTarefa(base, "A", em("10:20")), "11:00");
    assert.equal(ativos(r).length, 0);
    assert.equal(status(r, "A"), "done");
    assert.equal(wallClockMs(r.schedule, em("11:00").agoraMs), 20 * MIN);
  });

  test("um conclui e o outro renomeia depois: valem as duas coisas", () => {
    const base = inicia(quadro(), "A", "10:00");
    const r = encontro(
      base,
      editar(base, "A", { title: "Nome novo", updatedAt: iso("10:25") }),
      concluirTarefa(base, "A", em("10:20")),
      "11:00"
    );
    assert.equal(status(r, "A"), "done");
    assert.equal(r.tasks.find((t) => t.id === "A")!.title, "Nome novo");
    assert.equal(ativos(r).length, 0);
  });

  test("um pausa e o outro troca o nome do bloco: o relógio para e o nome fica", () => {
    const base = inicia(quadro(), "A", "10:00");
    const pausado = mexerNoBloco(base, (x) => pauseBlock(x, em("10:15").agoraMs));
    const r = encontro(base, pausado, mexerNoBloco(base, (x) => ({ ...x, title: "Nome do bloco" })), "10:40");
    assert.equal(ativos(r).length, 0);
    assert.equal(r.schedule[0].title, "Nome do bloco");
    assert.equal(wallClockMs(r.schedule, em("10:40").agoraMs), 15 * MIN);
  });

  test("devolvida pra A fazer no celular: o PC pausa, sem perder o que já correu", () => {
    const base = inicia(quadro(), "A", "10:00");
    const r = encontro(base, base, mudarStatus(base, "A", "todo", em("10:12")).board, "10:50");
    assert.equal(ativos(r).length, 0);
    assert.equal(status(r, "A"), "todo");
    assert.equal(wallClockMs(r.schedule, em("10:50").agoraMs), 12 * MIN);
  });

  test("jogada na lixeira de um lado: não sobra cronômetro correndo do outro", () => {
    const base = inicia(quadro(), "A", "10:00");
    const naLixeira = editar(pararTarefas(base, ["A"], em("10:20").agoraMs), "A", {
      deletedAt: iso("10:20"), updatedAt: iso("10:20"),
    });
    const r = encontro(base, base, naLixeira, "11:00");
    assert.equal(ativos(r).length, 0);
    assert.equal(wallClockMs(r.schedule, em("11:00").agoraMs), 20 * MIN);
  });

  test("tarefas diferentes, uma em cada aparelho: as duas seguem, e o minuto conta uma vez", () => {
    const base = quadro();
    const r = encontro(base, inicia(base, "A", "10:00"), inicia(base, "B", "10:10"), "10:30");
    assert.equal(ativos(r).length, 2);
    assert.equal(wallClockMs(r.schedule, em("10:30").agoraMs), 30 * MIN);
  });
});

describe("acertar tarefa e cronômetro", () => {
  test("nada fora do lugar devolve o mesmo quadro, sem gravar à toa", () => {
    const b = inicia(quadro(), "A", "10:00");
    assert.equal(reconciliarExecucoes(b, em("10:30").agoraMs), b);
    assert.equal(reconciliarExecucoes(quadro(), em("10:30").agoraMs).schedule.length, 0);
  });

  test("começou depois de concluída: a vontade mais nova é trabalhar nela", () => {
    const b = editar(inicia(quadro(), "A", "10:30"), "A", {
      status: "done", completedAt: iso("10:00"), updatedAt: iso("10:00"),
    });
    const r = reconciliarExecucoes(b, em("10:40").agoraMs);
    assert.equal(status(r, "A"), "doing");
    assert.equal(r.tasks[0].completedAt, undefined);
    assert.equal(ativos(r).length, 1);
  });

  test("intervalo e bloco sem tarefa ficam como estão", () => {
    const solto = { id: "x", date: HOJE, title: "x", plannedMinutes: 10, accumulatedMs: 0, order: 0, startedAt: iso("10:00") };
    const b = quadro({ schedule: [solto, { ...solto, id: "y", isBreak: true, taskId: "A" }] });
    assert.equal(reconciliarExecucoes(b, em("10:30").agoraMs), b);
  });

  test("backup com cronômetro ligado entra pausado: os dias no meio não são trabalho", () => {
    const r = pararRelogiosImportados(inicia(quadro(), "A", "10:00"));
    assert.equal(ativos(r).length, 0);
    assert.equal(r.schedule[0].accumulatedMs, 0);
  });
});
