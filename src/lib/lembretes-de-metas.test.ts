import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { avisosDeMetasDoMinuto } from "./lembretes-de-metas";
import { comUnidade, TODOS_OS_DIAS } from "./metas";
import { passoQueFalta, ritmoDaMeta } from "./metas-do-ano";
import { sincronizarQuadros } from "./sync-merge";
import { migrateBoard } from "./task-migrations";
import { AvisosDeMetas, Board, emptyBoard, Meta, MetaDoAno, Task } from "./types";

/** Relógio de Brasília; o servidor roda em UTC. */
const br = (t: string) => new Date(`${t}:00-03:00`);
const diaria = (id: string, over: Partial<Meta> = {}): Meta => ({
  id, title: "Ler", unit: "páginas", dailyTarget: 10, startDate: "2027-03-01", days: 30, registros: {}, createdAt: "2027-03-01T12:00:00.000Z", ...over,
});
const doAno = (id: string, over: Partial<MetaDoAno> = {}): MetaDoAno => ({
  id, title: "Ler 4 livros", ano: 2027, alvo: 4, feito: 0, createdAt: "2026-12-24T12:00:00.000Z", updatedAt: "2026-12-24T12:00:00.000Z", ...over,
});
const quadro = (metas: Meta[], metasDoAno: MetaDoAno[] = [], avisosDeMetas?: Partial<AvisosDeMetas>): Board => ({
  ...emptyBoard(),
  metas,
  metasDoAno,
  settings: { parallelTimers: false, ...(avisosDeMetas ? { avisosDeMetas: { tarefas: "08:00", faltam: "21:00", semana: true, atraso: true, ...avisosDeMetas } } : {}) },
});
const titulos = (b: Board, t: string) => avisosDeMetasDoMinuto(b, br(t)).map((a) => a.titulo);

describe("lembrete com hora em cada meta", () => {
  const b = quadro([diaria("a", { lembrete: { hora: "21:30", dias: [1, 2, 3, 4, 5] } })]);

  test("toca no minuto certo do relógio da pessoa, só nos dias escolhidos", () => {
    assert.deepEqual(titulos(b, "2027-03-03T21:30"), ["📖 Ler: faltam 10 páginas hoje"]);
    assert.deepEqual(titulos(b, "2027-03-03T21:31"), []);
    assert.deepEqual(titulos(b, "2027-03-06T21:30"), [], "sábado não");
  });

  test("quem já bateu o dia, arquivou ou terminou o prazo não é incomodado", () => {
    const hora = { hora: "21:30", dias: TODOS_OS_DIAS };
    for (const over of [
      { registros: { "2027-03-03": 10 } },
      { archivedAt: "2027-03-02T12:00:00.000Z" },
      { days: 2 },
      { startDate: "2027-03-04" },
    ]) assert.deepEqual(titulos(quadro([diaria("a", { lembrete: hora, ...over })]), "2027-03-03T21:30"), [], JSON.stringify(over));
  });

  test("conta o que já foi feito e os dias seguidos", () => {
    const [a] = avisosDeMetasDoMinuto(
      quadro([diaria("a", { lembrete: { hora: "20:00", dias: TODOS_OS_DIAS }, registros: { "2027-03-01": 10, "2027-03-02": 12, "2027-03-03": 9 } })]),
      br("2027-03-03T20:00")
    );
    assert.equal(a.titulo, "📖 Ler: falta 1 página hoje");
    assert.match(a.corpo, /2 dias seguidos/);
  });

  test("meta do ano também lembra, inclusive antes de o ano começar, e para quando conclui", () => {
    const l = { hora: "21:30", dias: TODOS_OS_DIAS };
    assert.deepEqual(titulos(quadro([], [doAno("x", { lembrete: l })]), "2026-12-26T21:30"), ["📖 Ler 4 livros"]);
    assert.deepEqual(titulos(quadro([], [doAno("x", { lembrete: l, feito: 4 })]), "2027-03-03T21:30"), []);
    assert.deepEqual(titulos(quadro([], [doAno("x", { lembrete: l })]), "2028-01-03T21:30"), []);
  });
});

test("unidade no singular quando é um só", () => {
  for (const [u, um] of [["páginas", "1 página"], ["vezes", "1 vez"], ["flexões", "1 flexão"], ["minutos", "1 minuto"], ["km", "1 km"], ["", "1"]]) {
    assert.equal(comUnidade(1, u), um);
  }
  assert.equal(comUnidade(2, "páginas"), "2 páginas");
});

describe("aviso da noite", () => {
  test("junta num só o que falta, e some se tudo foi feito", () => {
    const b = quadro([diaria("a"), diaria("b", { title: "Correr", unit: "km", dailyTarget: 5 }), diaria("c", { registros: { "2027-03-03": 10 } })]);
    const [a] = avisosDeMetasDoMinuto(b, br("2027-03-03T21:00"));
    assert.equal(a.titulo, "🎯 Faltam 2 metas hoje");
    assert.equal(a.corpo, "📖 Ler: faltam 10 páginas\n🏃 Correr: faltam 5 km");
    assert.deepEqual(titulos(quadro([diaria("c", { registros: { "2027-03-03": 10 } })]), "2027-03-03T21:00"), []);
  });

  test("não repete a meta cujo lembrete é na mesma hora", () => {
    const b = quadro([diaria("a", { lembrete: { hora: "21:00", dias: TODOS_OS_DIAS } })]);
    assert.equal(titulos(b, "2027-03-03T21:00").length, 1);
  });

  test("respeita desligado e outra hora", () => {
    assert.deepEqual(titulos(quadro([diaria("a")], [], { faltam: null }), "2027-03-03T21:00"), []);
    assert.equal(titulos(quadro([diaria("a")], [], { faltam: "23:30" }), "2027-03-03T23:30").length, 1);
  });
});

describe("tarefas do dia", () => {
  const tarefa = (id: string, over: Partial<Task> = {}): Task => ({
    id, topicId: "p", title: id, description: "", status: "todo", priority: "medium", tags: [], checklist: [], dueDate: "2027-03-03",
    createdAt: "2027-03-01T12:00:00.000Z", updatedAt: "2027-03-01T12:00:00.000Z", ...over,
  });
  const com = (tasks: Task[], metas: Meta[] = [], avisos?: Partial<AvisosDeMetas>): Board => ({
    ...quadro(metas, [], avisos), tasks, topics: [{ id: "p", name: "P", color: "#fff", createdAt: "2027-01-01T12:00:00.000Z" }],
  });

  test("de manhã, às 8h, com as atrasadas na frente; sem nada, silêncio", () => {
    const [a] = avisosDeMetasDoMinuto(com([tarefa("Fotos A4"), tarefa("Contrato", { dueDate: "2027-03-01" }), tarefa("Amanhã", { dueDate: "2027-03-04" })]), br("2027-03-03T08:00"));
    assert.equal(a.titulo, "📋 2 tarefas para concluir hoje");
    assert.equal(a.corpo, "Contrato (atrasada)\nFotos A4");
    assert.equal(a.url, "/?tela=schedule");
    assert.deepEqual(titulos(com([tarefa("Fotos A4")]), "2027-03-03T08:00"), ["📋 Para concluir hoje: Fotos A4"]);
    assert.deepEqual(titulos(com([tarefa("Feita", { status: "done" })]), "2027-03-03T08:00"), []);
    assert.deepEqual(titulos(com([tarefa("Fotos A4")], [], { tarefas: null }), "2027-03-03T08:00"), []);
  });

  test("à noite, tarefas e metas num aviso só, sem repetir as atrasadas", () => {
    const [a, ...resto] = avisosDeMetasDoMinuto(com([tarefa("Fotos A4"), tarefa("Velha", { dueDate: "2027-03-01" })], [diaria("m")]), br("2027-03-03T21:00"));
    assert.equal(resto.length, 0);
    assert.equal(a.titulo, "📋 Faltam 1 tarefa e 1 meta hoje");
    assert.equal(a.corpo, "Fotos A4\n📖 Ler: faltam 10 páginas");
    assert.deepEqual(titulos(com([tarefa("Fotos A4")]), "2027-03-03T21:00"), ["📋 Falta hoje: Fotos A4"]);
    assert.deepEqual(titulos(com([tarefa("Velha", { dueDate: "2027-03-01" })]), "2027-03-03T21:00"), []);
  });

  test("quem já tinha avisos salvos antes disto recebe o da manhã ligado", () => {
    const antigo = { ...com([tarefa("Fotos A4")]), settings: { parallelTimers: false, avisosDeMetas: { faltam: null, semana: true, atraso: true } } };
    assert.deepEqual(migrateBoard(antigo).settings.avisosDeMetas, { tarefas: "08:00", faltam: null, semana: true, atraso: true });
  });
});

describe("resumo de domingo", () => {
  test("domingo às 19h, com o que falta primeiro", () => {
    const metas = [doAno("a", { feito: 4 }), doAno("b", { title: "Juntar R$ 10.000", alvo: 10000, feito: 2500 }), doAno("c", { title: "Viajar", alvo: 1 })];
    const [r] = avisosDeMetasDoMinuto(quadro([], metas), br("2027-02-07T19:00"));
    assert.equal(r.titulo, "🎯 Metas 2027: 1 de 3 concluídas");
    assert.equal(r.corpo, "💰 Juntar R$ 10.000: 2.500 de 10.000\n✈️ Viajar: ainda não feita\n📖 Ler 4 livros: concluída");
    assert.deepEqual(titulos(quadro([], metas), "2027-02-08T19:00"), [], "segunda não");
    assert.deepEqual(titulos(quadro([], metas, { semana: false }), "2027-02-07T19:00"), []);
  });

  test("em dezembro, quem só tem meta do ano que vem recebe a contagem", () => {
    assert.deepEqual(titulos(quadro([], [doAno("a")]), "2026-12-27T19:00"), ["🎯 Faltam 5 dias para 2027"]);
    assert.deepEqual(titulos(quadro([]), "2026-12-27T19:00"), []);
  });
});

describe("meta ficando para trás", () => {
  test("primeiro dia do mês, 9h, com o passo que ainda alcança", () => {
    const [a] = avisosDeMetasDoMinuto(quadro([], [doAno("a")]), br("2027-08-01T09:00"));
    assert.equal(a.titulo, "📖 Ler 4 livros: dá tempo de alcançar");
    assert.equal(a.corpo, "No ritmo do ano já seriam 2, e você está em 0. Com 1 a cada 5 semanas você chega.");
    assert.deepEqual(titulos(quadro([], [doAno("a", { feito: 2 })]), "2027-08-01T09:00"), []);
    assert.deepEqual(titulos(quadro([], [doAno("a")]), "2027-08-02T09:00"), []);
    assert.deepEqual(titulos(quadro([], [doAno("a")], { atraso: false }), "2027-08-01T09:00"), []);
  });

  test("meta criada no meio do ano não nasce devendo, e a de marcar só pesa em outubro", () => {
    const julho = doAno("a", { createdAt: "2027-07-01T12:00:00.000Z" });
    assert.equal(ritmoDaMeta(julho, "2027-07-02")!.atrasada, false);
    assert.equal(ritmoDaMeta(julho, "2027-10-02")!.esperado, 2);
    const marcar = doAno("b", { title: "Viajar", alvo: 1 });
    assert.equal(ritmoDaMeta(marcar, "2027-09-30")!.atrasada, false);
    assert.equal(ritmoDaMeta(marcar, "2027-10-01")!.atrasada, true);
    assert.equal(ritmoDaMeta(doAno("c"), "2026-12-30"), null, "o ano dela não começou");
  });

  test("o passo fala em mês, semana ou semanas, e no fim do ano no que resta", () => {
    assert.equal(passoQueFalta(doAno("a", { alvo: 12, feito: 3 }), { esperado: 11, atrasada: true, diasRestantes: 6 }), "9 em 6 dias");
    const m = doAno("a", { alvo: 24 });
    assert.equal(passoQueFalta(m, { esperado: 0, atrasada: true, diasRestantes: 360 }), "2 por mês");
    assert.equal(passoQueFalta(doAno("a", { alvo: 4 }), { esperado: 0, atrasada: true, diasRestantes: 180 }), "1 a cada 6 semanas");
  });
});

describe("guardar e sincronizar", () => {
  test("a migração mantém o lembrete válido e descarta o quebrado", () => {
    const ler = (lembrete: unknown) => migrateBoard({ ...quadro([{ ...diaria("a"), lembrete } as Meta]) }).metas[0].lembrete;
    assert.deepEqual(ler({ hora: "21:30", dias: [1, 1, 5] }), { hora: "21:30", dias: [1, 5] });
    for (const ruim of [{ hora: "25:00", dias: [1] }, { hora: "21:30", dias: [] }, "21:30", null]) assert.equal(ler(ruim), undefined);
    const avisos = { tarefas: "07:30", faltam: null, semana: false, atraso: true, fuso: "America/Manaus" };
    assert.deepEqual(migrateBoard(quadro([], [], avisos)).settings.avisosDeMetas, avisos);
    assert.equal(migrateBoard(quadro([])).settings.avisosDeMetas, undefined);
  });

  test("lembrete posto num aparelho e dia marcado no outro valem os dois", () => {
    const base = quadro([diaria("a")], [doAno("x")]);
    const pc = quadro([diaria("a", { lembrete: { hora: "21:30", dias: [1] } })], [doAno("x", { lembrete: { hora: "08:00", dias: [0] }, updatedAt: "2027-01-02T00:00:00.000Z" })]);
    const celular = quadro([diaria("a", { registros: { "2027-03-03": 4 } })], [doAno("x", { feito: 1, updatedAt: "2027-01-03T00:00:00.000Z" })]);
    for (const r of [sincronizarQuadros(pc, base, celular), sincronizarQuadros(celular, base, pc)]) {
      assert.deepEqual(r.metas[0].lembrete, { hora: "21:30", dias: [1] });
      assert.equal(r.metas[0].registros["2027-03-03"], 4);
      assert.deepEqual(r.metasDoAno![0].lembrete, { hora: "08:00", dias: [0] });
      assert.equal(r.metasDoAno![0].feito, 1);
    }
  });

  test("fuso guardado vale; fuso estragado cai no de Brasília", () => {
    const b = (fuso: string) => quadro([diaria("a")], [], { fuso });
    assert.equal(avisosDeMetasDoMinuto(b("America/Manaus"), new Date("2027-03-04T01:00:00Z")).length, 1);
    assert.equal(avisosDeMetasDoMinuto(b("Lugar/Nenhum"), br("2027-03-03T21:00")).length, 1);
  });
});
