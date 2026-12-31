import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  desempenhoDoDia,
  diaParaAbrir,
  horasTrabalhadas,
  linhaDoDia,
  melhoresHorarios,
  nomeDaNota,
  notaAnterior,
  quadroDoProjeto,
  SEM_PROJETO,
} from "./desempenho";
import { montarRelatorio } from "./report";
import { Board, emptyBoard, Meta, ScheduleBlock, Task } from "./types";

const DIA = "2026-12-23";
const MIN = 60_000;
/** Hora local do dia: o teste vale em qualquer fuso. */
const em = (hora: string, dia = DIA) => new Date(`${dia}T${hora}:00`);
const AGORA = em("23:59").getTime();

let serial = 0;
function bloco(de: string, ate: string, over: Partial<ScheduleBlock> = {}, dia = DIA): ScheduleBlock {
  const [start, end] = [em(de, dia), em(ate, dia)];
  const ms = end.getTime() - start.getTime();
  return {
    id: `b${++serial}`, date: dia, title: "Bloco", plannedMinutes: ms / MIN, accumulatedMs: ms, order: 0,
    sessions: [{ start: start.toISOString(), end: end.toISOString() }], completedAt: end.toISOString(), ...over,
  };
}
const parado = (minutos: number, over: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id: `p${++serial}`, date: DIA, title: "Parado", plannedMinutes: minutos, accumulatedMs: 0, order: 0, ...over,
});
const meta = (id: string, feito: number, over: Partial<Meta> = {}): Meta => ({
  id, title: "Ler", unit: "páginas", dailyTarget: 10, startDate: "2026-12-01", days: 60, registros: { [DIA]: feito }, createdAt: "2026-12-01T12:00:00.000Z", ...over,
});
const quadro = (schedule: ScheduleBlock[], over: Partial<Board> = {}): Board => ({ ...emptyBoard(), schedule, ...over });

describe("nota do dia", () => {
  test("é o combinado contra o feito, com o tempo pesando o dobro", () => {
    // 6h de 7h, 5 de 6 blocos, 3 de 4 metas.
    const blocos = [...Array.from({ length: 4 }, (_, i) => bloco(`${10 + i}:00`, `${11 + i}:00`)), bloco("15:00", "17:00"), parado(60)];
    const d = desempenhoDoDia(quadro(blocos, { metas: [meta("a", 10), meta("b", 12), meta("c", 10), meta("d", 4)] }), DIA, AGORA);
    assert.deepEqual(d.partes.map((p) => [p.id, p.feito, p.total]), [["plano", 360 * MIN, 420 * MIN], ["blocos", 5, 6], ["metas", 3, 4]]);
    assert.equal(d.nota, 82);
    assert.equal(nomeDaNota(82), "Dia forte");
  });

  test("terminar antes cumpre o bloco; passar do tempo num não paga o outro", () => {
    const rapido = bloco("10:00", "10:20", { plannedMinutes: 60 });
    assert.equal(desempenhoDoDia(quadro([rapido]), DIA, AGORA).nota, 100);
    const estourou = bloco("10:00", "13:00", { plannedMinutes: 60 });
    assert.equal(desempenhoDoDia(quadro([estourou, parado(60)]), DIA, AGORA).nota, 50);
  });

  test("sem nada combinado não há nota; intervalo e bloco sem tempo combinado não entram no plano", () => {
    assert.equal(desempenhoDoDia(quadro([]), DIA, AGORA).nota, null);
    assert.equal(desempenhoDoDia(quadro([bloco("12:00", "13:00", { isBreak: true })]), DIA, AGORA).nota, null);
    const livre = desempenhoDoDia(quadro([bloco("10:00", "12:00", { openEnded: true })]), DIA, AGORA);
    assert.deepEqual(livre.partes.map((p) => p.id), ["blocos"]);
  });

  test("meta fora do prazo ou arquivada antes não pesa, e com filtro de projeto nenhuma pesa", () => {
    const metas = [meta("a", 0, { days: 5 }), meta("b", 0, { archivedAt: em("10:00", "2026-12-10").toISOString() })];
    assert.equal(desempenhoDoDia(quadro([], { metas }), DIA, AGORA).nota, null);
    assert.equal(desempenhoDoDia(quadro([], { metas: [meta("c", 0)] }), DIA, AGORA, false).nota, null);
  });

  test("tarefa que vencia no dia entra na nota com o mesmo peso do tempo", () => {
    const t = (id: string, over: Partial<Task> = {}) => ({ id, topicId: "a", status: "todo", dueDate: DIA, createdAt: "", ...over }) as Task;
    const b = quadro([bloco("10:00", "11:00")], {
      topics: [{ id: "a" }] as Board["topics"],
      tasks: [t("1", { status: "done", completedAt: em("18:00").toISOString() }), t("2"), t("3", { dueDate: "2026-12-24" })],
    });
    const d = desempenhoDoDia(b, DIA, AGORA);
    assert.deepEqual(d.partes.map((p) => [p.id, p.fracao]), [["plano", 1], ["tarefas", 0.5], ["blocos", 1]]);
    assert.equal(d.nota, 80);
  });

  test("compara com o último dia que teve nota, pulando a folga", () => {
    const b = quadro([bloco("10:00", "11:00", {}, "2026-12-20"), bloco("10:00", "11:00")]);
    assert.deepEqual(notaAnterior(b, DIA, AGORA), { dia: "2026-12-20", nota: 100 });
    assert.equal(notaAnterior(b, "2026-12-20", AGORA), null);
  });
});

describe("hora a hora", () => {
  test("parte na hora cheia, junta simultâneos e mostra a pausa", () => {
    const b = [bloco("09:30", "10:15"), bloco("10:00", "10:30"), bloco("12:00", "12:30")];
    const linha = linhaDoDia(horasTrabalhadas(b, DIA, DIA, AGORA));
    assert.deepEqual(linha.map((h) => [new Date(h.inicio).getHours(), h.ms / MIN]), [[9, 30], [10, 30], [11, 0], [12, 30]]);
  });

  test("o que passa da meia-noite segue na linha do mesmo dia", () => {
    const inicio = em("23:40");
    const fim = new Date(inicio.getTime() + 40 * MIN);
    const b = bloco("23:40", "23:50", { sessions: [{ start: inicio.toISOString(), end: fim.toISOString() }], accumulatedMs: 40 * MIN });
    const linha = linhaDoDia(horasTrabalhadas([b], DIA, DIA, fim.getTime()));
    assert.deepEqual(linha.map((h) => [new Date(h.inicio).getHours(), h.ms / MIN]), [[23, 20], [0, 20]]);
  });

  test("melhor faixa e melhor dia da semana, só com registro suficiente", () => {
    const dias = ["2026-12-14", "2026-12-15", "2026-12-21"];
    const b = quadro(dias.flatMap((d, i) => [bloco("21:00", "23:00", {}, d), ...(i === 1 ? [] : [bloco("09:00", "10:00", {}, d)])]));
    const r = montarRelatorio(b, "2026-12-01", DIA, AGORA);
    const m = melhoresHorarios(horasTrabalhadas(b.schedule, "2026-12-01", DIA, AGORA), r.dias)!;
    assert.deepEqual(m.faixa, { de: 21, ate: 23 });
    assert.equal(m.melhorDiaDaSemana, 1, "segunda: 3h nas duas; terça: 2h numa e nada na outra");
    assert.equal(m.semana.find((s) => s.dia === 2)!.mediaMs, 60 * MIN);
    const pouco = quadro([bloco("21:00", "23:00")]);
    assert.equal(melhoresHorarios(horasTrabalhadas(pouco.schedule, DIA, DIA, AGORA), montarRelatorio(pouco, DIA, DIA, AGORA).dias), null);
  });
});

describe("filtro e abertura", () => {
  test("um projeto só: tempo do principal, tarefa também dos extras", () => {
    const tarefa = (id: string, topicId: string, extraTopicIds?: string[]) => ({ id, topicId, extraTopicIds }) as Task;
    const b = quadro([bloco("09:00", "10:00", { topicId: "a" }), bloco("10:00", "11:00", { topicId: "b" }), bloco("11:00", "12:00"), bloco("13:00", "14:00", { topicId: "apagado" })], {
      topics: [{ id: "a" }, { id: "b" }] as Board["topics"],
      tasks: [tarefa("1", "a"), tarefa("2", "b", ["a"]), tarefa("3", "b")],
    });
    assert.equal(quadroDoProjeto(b, null), b);
    assert.equal(quadroDoProjeto(b, "a").schedule.length, 1);
    assert.deepEqual(quadroDoProjeto(b, "a").tasks.map((t) => t.id), ["1", "2"]);
    assert.equal(quadroDoProjeto(b, SEM_PROJETO).schedule.length, 2);
  });

  test("de madrugada abre no dia que acabou de terminar", () => {
    const b = quadro([bloco("21:00", "23:00"), parado(60, { date: "2026-12-24" })]);
    assert.equal(diaParaAbrir(b, "2026-12-24"), DIA);
    assert.equal(diaParaAbrir(b, DIA), DIA);
    assert.equal(diaParaAbrir(quadro([]), "2026-12-24"), "2026-12-24");
  });
});
