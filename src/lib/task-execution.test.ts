process.env.TZ = "America/Sao_Paulo";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Board, ScheduleBlock, Task, Topic, emptyBoard } from "./types";
import { avisosDeExecucao } from "./avisos";
import { relogioDoBloco } from "./cronograma";
import { autoConcluirBlocos, comTempoAnterior, elapsedMs, isRunning, parkBlock, pauseBlock, tempoAnteriorMs } from "./schedule";
import { migrateBoard } from "./task-migrations";
import {
  concluirBloco,
  concluirTarefa,
  desfazer,
  emCursoAlemDe,
  execucaoDaTarefa,
  execucoesPorTarefa,
  fotografar,
  iniciarBloco,
  iniciarTarefa,
  manterSoUm,
  Momento,
  mudarStatus,
  pararIndisponiveis,
  pararTarefas,
  verboDeInicio,
} from "./task-execution";

const MIN = 60_000;
const HOJE = "2026-12-23";
const ONTEM = "2026-12-22";
const em = (hhmm: string, hoje = HOJE): Momento => ({ agoraMs: new Date(`${hoje}T${hhmm}:00`).getTime(), hoje });
const iso = (hhmm: string, dia = HOJE) => new Date(em(hhmm, dia).agoraMs).toISOString();

const topico = (over: Partial<Topic> = {}): Topic => ({
  id: "p", name: "Projeto", color: "#000", createdAt: iso("08:00", ONTEM), ...over,
});
const tarefa = (id: string, over: Partial<Task> = {}): Task => ({
  id, topicId: "p", title: id, status: "todo", priority: "medium",
  createdAt: iso("08:00", ONTEM), updatedAt: iso("08:00", ONTEM), checklist: [], tags: [], ...over,
} as Task);
const bloco = (id: string, over: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id, date: HOJE, title: id, plannedMinutes: 40, accumulatedMs: 0, order: 0, ...over,
});
const quadro = (over: Partial<Board> = {}): Board => ({
  ...emptyBoard(), topics: [topico()], tasks: [tarefa("A"), tarefa("B")], ...over,
});
const paralelo = { settings: { parallelTimers: true } };
const status = (b: Board, id: string) => b.tasks.find((t) => t.id === id)!.status;
const ativos = (b: Board) => b.schedule.filter(isRunning);
const tempo = (b: Board, id: string, m: Momento) =>
  b.schedule.filter((x) => x.taskId === id).reduce((s, x) => s + elapsedMs(x, m.agoraMs), 0) / MIN;

describe("reabrir volta pra Fazendo com o relógio correndo", () => {
  const feita = () => {
    const b = iniciarTarefa(quadro(), "A", em("10:00")).board;
    return concluirTarefa(b, "A", em("10:10"));
  };

  test("concluir congela tarefa e bloco no mesmo instante", () => {
    const b = feita();
    assert.equal(status(b, "A"), "done");
    assert.equal(ativos(b).length, 0);
    assert.equal(tempo(b, "A", em("10:30")), 10);
  });

  const gestos: [string, (b: Board, m: Momento) => Board][] = [
    ["cartão", (b, m) => iniciarTarefa(b, "A", m).board],
    ["mover de Feito pra Fazendo", (b, m) => mudarStatus(b, "A", "doing", m).board],
    ["bloco do Cronograma", (b, m) => iniciarBloco(b, b.schedule[0].id, m).board],
  ];
  for (const [nome, reabrir] of gestos) {
    test(`pelo gesto "${nome}": mesmo bloco, sem contar a pausa`, () => {
      const antes = feita();
      const b = reabrir(antes, em("10:30"));
      assert.equal(status(b, "A"), "doing");
      assert.equal(b.tasks[0].completedAt, undefined);
      assert.equal(b.schedule.length, 1);
      assert.equal(ativos(b)[0].id, antes.schedule[0].id);
      assert.equal(ativos(b)[0].startedAt, iso("10:30"));
      assert.equal(tempo(b, "A", em("10:35")), 15);
    });
  }

  test("voltar pra A fazer deixa na fila, sem relógio", () => {
    const b = mudarStatus(feita(), "A", "todo", em("10:30")).board;
    assert.equal(status(b, "A"), "todo");
    assert.equal(ativos(b).length, 0);
  });

  test("mover de A fazer pra Fazendo só organiza o quadro", () => {
    const r = mudarStatus(quadro(), "A", "doing", em("10:00"));
    assert.equal(status(r.board, "A"), "doing");
    assert.equal(r.board.schedule.length, 0);
  });

  test("feita ontem: o fechamento de ontem fica, e hoje nasce uma continuação do zero", () => {
    let b = iniciarTarefa(quadro(), "A", em("10:00", ONTEM)).board;
    b = concluirTarefa(b, "A", em("10:20", ONTEM));
    b = iniciarBloco(b, b.schedule[0].id, em("09:00")).board;
    assert.equal(b.schedule.length, 2);
    assert.equal(b.schedule[0].completedAt, iso("10:20", ONTEM));
    const nova = ativos(b)[0];
    assert.equal(nova.date, HOJE);
    assert.equal(nova.continuaDe, b.schedule[0].id);
    assert.equal(elapsedMs(nova, em("09:05").agoraMs), 5 * MIN);
    // Reabrir o de ontem outra vez continua no mesmo bloco de hoje.
    const deNovo = iniciarBloco(concluirTarefa(b, "A", em("09:10")), b.schedule[0].id, em("09:20")).board;
    assert.equal(deNovo.schedule.length, 2);
    assert.equal(ativos(deNovo)[0].id, nova.id);
  });

  test("bloco avulso reabre sem inventar tarefa", () => {
    const b = quadro({ schedule: [bloco("x", { accumulatedMs: 5 * MIN, completedAt: iso("09:00") })] });
    const r = iniciarBloco(b, "x", em("10:00")).board;
    assert.equal(ativos(r)[0].id, "x");
    assert.equal(r.tasks, b.tasks);
  });
});

describe("uma tarefa, uma contagem", () => {
  test("dois toques seguidos em Iniciar: um bloco só e o início do primeiro", () => {
    const um = iniciarTarefa(quadro(), "A", em("10:00"));
    const dois = iniciarTarefa(um.board, "A", em("10:01"));
    assert.equal(dois.jaCorria, true);
    assert.equal(dois.board, um.board);
    assert.equal(ativos(dois.board)[0].startedAt, iso("10:00"));
  });

  test("já correndo num bloco de ontem, iniciar pelo cartão não cria outro", () => {
    const b = quadro({ schedule: [bloco("o", { date: ONTEM, taskId: "A", startedAt: iso("23:50", ONTEM) })] });
    const r = iniciarTarefa(b, "A", em("00:10"));
    assert.equal(r.blocoId, "o");
    assert.equal(r.board.schedule.length, 1);
    assert.equal(status(r.board, "A"), "doing");
  });

  test("dois aparelhos iniciando a mesma tarefa criam o mesmo bloco", () => {
    const [a, b] = [iniciarTarefa(quadro(), "A", em("10:00")), iniciarTarefa(quadro(), "A", em("10:03"))];
    assert.equal(a.blocoId, b.blocoId);
  });

  test("continua no bloco que já tem tempo, sem tomar o que está planejado", () => {
    const b = quadro({
      schedule: [
        bloco("plano", { taskId: "A", order: 0 }),
        bloco("meio", { taskId: "A", order: 1, accumulatedMs: 5 * MIN }),
      ],
    });
    assert.equal(iniciarTarefa(b, "A", em("10:00")).blocoId, "meio");
  });

  test("bloco planejado pra outro dia não é usado hoje", () => {
    const b = quadro({ schedule: [bloco("amanha", { date: "2026-12-24", taskId: "A" })] });
    const r = iniciarTarefa(b, "A", em("10:00")).board;
    assert.equal(r.schedule.length, 2);
    assert.deepEqual(r.schedule[0], b.schedule[0]);
    assert.equal(ativos(r)[0].date, HOJE);
  });
});

describe("guardar e retomar", () => {
  test("guardada hoje e iniciada pelo cartão corre de verdade, no mesmo bloco", () => {
    const b = quadro({
      schedule: [bloco("g", { taskId: "A", accumulatedMs: 10 * MIN, parkedAt: iso("09:00") })],
    });
    const r = iniciarTarefa(b, "A", em("10:00")).board;
    assert.equal(ativos(r)[0].id, "g");
    assert.equal(r.schedule.length, 1);
    assert.equal(tempo(r, "A", em("10:05")), 15);
  });

  test("guardada ontem continua hoje, com o tempo de ontem lá", () => {
    const b = quadro({
      schedule: [bloco("g", { date: ONTEM, taskId: "A", accumulatedMs: 10 * MIN, parkedAt: iso("18:00", ONTEM) })],
    });
    const r = iniciarTarefa(b, "A", em("10:00")).board;
    assert.equal(r.schedule[0].accumulatedMs, 10 * MIN);
    assert.ok(r.schedule[0].resumedAt);
    assert.equal(ativos(r)[0].continuaDe, "g");
    assert.equal(elapsedMs(ativos(r)[0], em("10:05").agoraMs), 5 * MIN);
  });

  test("pausar A não toca em B, e pausar de novo não grava outra sessão", () => {
    let b = iniciarTarefa(quadro(paralelo), "A", em("10:00")).board;
    b = iniciarTarefa(b, "B", em("10:05")).board;
    b = pararTarefas(b, ["A"], em("10:10").agoraMs);
    assert.deepEqual(ativos(b).map((x) => x.taskId), ["B"]);
    assert.equal(ativos(b)[0].startedAt, iso("10:05"));
    assert.equal(pararTarefas(b, ["A"], em("10:20").agoraMs), b);
    assert.equal(b.schedule[0].sessions!.length, 1);
  });
});

describe("duas ao mesmo tempo", () => {
  test("com o modo ligado, reabrir B deixa A intacta", () => {
    let b = iniciarTarefa(quadro(paralelo), "A", em("10:00")).board;
    b = concluirTarefa(iniciarTarefa(b, "B", em("10:00")).board, "B", em("10:05"));
    const antes = execucaoDaTarefa(b.schedule, "A");
    b = iniciarTarefa(b, "B", em("10:10")).board;
    assert.deepEqual(execucaoDaTarefa(b.schedule, "A"), antes);
    assert.equal(ativos(b).length, 2);
  });

  test("Rodar as duas liga o modo e inicia B sem pausar A nem por um instante", () => {
    const b = iniciarTarefa(quadro(), "A", em("10:00")).board;
    assert.deepEqual(emCursoAlemDe(b, { taskId: "B" }).map((x) => x.taskId), ["A"]);
    const r = iniciarTarefa(b, "B", em("10:10"), { rodarJunto: true });
    assert.deepEqual(r.pausados, []);
    assert.equal(r.board.settings.parallelTimers, true);
    assert.equal(execucaoDaTarefa(r.board.schedule, "A")!.startedAt, iso("10:00"));
    assert.equal(execucaoDaTarefa(r.board.schedule, "A")!.sessions, undefined);
  });

  test("uma por vez pausa A de verdade e conta quem parou", () => {
    const b = iniciarTarefa(quadro(), "A", em("10:00")).board;
    const r = iniciarTarefa(b, "B", em("10:10"));
    assert.equal(r.pausados.length, 1);
    assert.deepEqual(ativos(r.board).map((x) => x.taskId), ["B"]);
    assert.equal(status(r.board, "A"), "doing");
    assert.equal(tempo(r.board, "A", em("11:00")), 10);
  });
});

describe("concluir", () => {
  test("não marca como feito o bloco planejado nem o de outro dia", () => {
    const b = quadro({
      schedule: [
        bloco("agora", { taskId: "A", startedAt: iso("10:00") }),
        bloco("tarde", { taskId: "A", order: 1 }),
        bloco("amanha", { date: "2026-12-24", taskId: "A" }),
      ],
    });
    const r = concluirTarefa(b, "A", em("10:10"));
    assert.deepEqual(r.schedule.map((x) => !!x.completedAt), [true, false, false]);
  });

  test("pelo bloco: a tarefa e outra contagem dela fecham juntas; B segue", () => {
    const b = quadro({
      ...paralelo,
      schedule: [
        bloco("a1", { taskId: "A", startedAt: iso("10:00") }),
        bloco("a2", { taskId: "A", startedAt: iso("10:02") }),
        bloco("b1", { taskId: "B", startedAt: iso("10:00") }),
      ],
    });
    const r = concluirBloco(b, "a1", em("10:10"));
    assert.equal(status(r, "A"), "done");
    assert.deepEqual(ativos(r).map((x) => x.id), ["b1"]);
  });

  test("reabrir e concluir de novo não cria outra ocorrência", () => {
    const b = quadro({
      tasks: [tarefa("A", { dueDate: HOJE, recurrence: { frequency: "daily" } })],
    });
    let r = concluirTarefa(iniciarTarefa(b, "A", em("10:00")).board, "A", em("10:10"));
    assert.equal(r.tasks.length, 2);
    r = concluirTarefa(iniciarTarefa(r, "A", em("10:20")).board, "A", em("10:30"));
    assert.equal(r.tasks.length, 2);
  });

  test("dois aparelhos concluindo a recorrente criam a MESMA próxima", () => {
    const b = quadro({
      tasks: [tarefa("A", { dueDate: HOJE, recurrence: { frequency: "daily" } })],
    });
    const ids = [em("10:00"), em("11:00")].map((m) => concluirTarefa(b, "A", m).tasks[1].id);
    assert.equal(ids[0], ids[1]);
  });
});

describe("o que não cronometra", () => {
  const casos: [string, Partial<Board>, string][] = [
    ["lista de desejos", { topics: [topico({ kind: "wishlist" })] }, "lista-de-desejos"],
    ["lixeira", { tasks: [tarefa("A", { deletedAt: iso("09:00") })] }, "tarefa-indisponivel"],
    ["arquivada", { tasks: [tarefa("A", { archivedAt: iso("09:00") })] }, "tarefa-indisponivel"],
    ["inexistente", { tasks: [] }, "nao-encontrado"],
  ];
  for (const [nome, over, motivo] of casos) {
    test(`${nome}: recusa dizendo por quê, sem mexer no quadro`, () => {
      const b = quadro(over);
      const r = iniciarTarefa(b, "A", em("10:00"));
      assert.equal(r.board, b);
      assert.equal(r.blocoId, null);
      assert.equal(r.motivo, motivo);
    });
  }

  test("desejo comprado volta pra Pesquisando sem ganhar relógio", () => {
    const b = quadro({ topics: [topico({ kind: "wishlist" })], tasks: [tarefa("A", { status: "done" })] });
    const r = mudarStatus(b, "A", "doing", em("10:00"));
    assert.equal(status(r.board, "A"), "doing");
    assert.equal(r.board.schedule.length, 0);
  });
});

test("pausar um bloco encerrado não acrescenta tempo", () => {
  const b = bloco("x", { accumulatedMs: MIN, completedAt: iso("09:00") });
  assert.equal(pauseBlock(b, em("10:00").agoraMs).accumulatedMs, MIN);
  assert.equal(autoConcluirBlocos(quadro({ schedule: [b] }), em("10:00").agoraMs).mudou, false);
});

describe("teto de tempo do projeto", () => {
  const comTeto = (over: Partial<Board> = {}) => quadro({ topics: [topico({ autoCompleteMinutes: 30 })], ...over });

  test("app suspenso por horas: fecha no instante do teto, sem o tempo que ninguém trabalhou", () => {
    const b = iniciarTarefa(comTeto(), "A", em("10:00")).board;
    const r = autoConcluirBlocos(b, em("14:00").agoraMs).board;
    assert.equal(r.schedule[0].completedAt, iso("10:30"));
    assert.equal(r.schedule[0].accumulatedMs, 30 * MIN);
    assert.equal(r.tasks[0].completedAt, iso("10:30"));
  });

  test("continuar depois do teto dá uma janela nova, e o total segue inteiro", () => {
    let b = autoConcluirBlocos(iniciarTarefa(comTeto(), "A", em("10:00")).board, em("11:00").agoraMs).board;
    b = iniciarTarefa(b, "A", em("12:00")).board;
    assert.equal(autoConcluirBlocos(b, em("12:29").agoraMs).mudou, false);
    assert.equal(tempo(b, "A", em("12:20")), 50);
    b = autoConcluirBlocos(b, em("13:00").agoraMs).board;
    assert.equal(b.schedule[0].completedAt, iso("12:30"));
    assert.equal(b.schedule[0].accumulatedMs, 60 * MIN);
    assert.equal(b.schedule[0].plannedMinutes, 30);
  });

  test("pausar e continuar não renova a janela", () => {
    let b = iniciarTarefa(comTeto(), "A", em("10:00")).board;
    b = pararTarefas(b, ["A"], em("10:20").agoraMs);
    b = iniciarTarefa(b, "A", em("11:00")).board;
    assert.equal(b.schedule[0].limiteDesdeMs, undefined);
    assert.equal(autoConcluirBlocos(b, em("12:00").agoraMs).board.schedule[0].completedAt, iso("11:10"));
  });

  test("a janela nova sobrevive à leitura do quadro salvo", () => {
    const salvo = migrateBoard({
      ...comTeto(),
      schedule: [bloco("a", { accumulatedMs: 30 * MIN, limiteDesdeMs: 30 * MIN })],
    });
    assert.equal(salvo.schedule[0].limiteDesdeMs, 30 * MIN);
    assert.equal(migrateBoard({ ...comTeto(), schedule: [{ ...bloco("a"), limiteDesdeMs: "x" }] }).schedule[0].limiteDesdeMs, undefined);
  });
});

describe("desfazer não é reabrir", () => {
  test("concluir e desfazer: a contagem segue desde o início original", () => {
    const antes = iniciarTarefa(quadro(), "A", em("10:00")).board;
    const foto = fotografar(antes, { taskId: "A" });
    const b = desfazer(concluirTarefa(antes, "A", em("10:10")), foto, em("10:11"));
    assert.equal(status(b, "A"), "doing");
    assert.equal(ativos(b)[0].startedAt, iso("10:00"));
    assert.equal(tempo(b, "A", em("10:15")), 15);
  });

  test("some a próxima ocorrência que a conclusão tinha criado", () => {
    const antes = quadro({ tasks: [tarefa("A", { dueDate: HOJE, recurrence: { frequency: "daily" } })] });
    const foto = fotografar(antes, { taskId: "A" });
    const feito = concluirTarefa(antes, "A", em("10:10"));
    assert.equal(feito.tasks.length, 2);
    const b = desfazer(feito, foto, em("10:11"));
    assert.equal(b.tasks.length, 1);
    assert.equal(concluirTarefa(b, "A", em("10:20")).tasks.length, 2);
  });

  test("se outra já começou, a desfeita volta pausada onde parou", () => {
    const antes = iniciarTarefa(quadro(), "A", em("10:00")).board;
    const foto = fotografar(antes, { taskId: "A" });
    let b = concluirTarefa(antes, "A", em("10:10"));
    b = desfazer(iniciarTarefa(b, "B", em("10:11")).board, foto, em("10:12"));
    assert.deepEqual(ativos(b).map((x) => x.taskId), ["B"]);
    assert.equal(tempo(b, "A", em("11:00")), 10);
  });
});

test("desligar o modo simultâneo mantém só a escolhida e guarda o tempo da outra", () => {
  let b = iniciarTarefa(quadro(paralelo), "A", em("10:00")).board;
  b = iniciarTarefa(b, "B", em("10:00")).board;
  b = manterSoUm(b, execucaoDaTarefa(b.schedule, "B")!.id, em("10:20").agoraMs);
  assert.equal(b.settings.parallelTimers, false);
  assert.deepEqual(ativos(b).map((x) => x.taskId), ["B"]);
  assert.equal(tempo(b, "A", em("11:00")), 20);
});

describe("o cartão diz o estado real", () => {
  const verbo = (b: Board) => verboDeInicio(b.tasks[0], execucoesPorTarefa(b.schedule).get("A"));
  const estado = (b: Board) => execucoesPorTarefa(b.schedule).get("A")?.estado;

  test("iniciar, pausar, guardar e concluir trocam estado e verbo", () => {
    let b = quadro();
    assert.deepEqual([estado(b), verbo(b)], [undefined, "Iniciar"]);
    b = iniciarTarefa(b, "A", em("10:00")).board;
    assert.equal(estado(b), "correndo");
    b = pararTarefas(b, ["A"], em("10:10").agoraMs);
    assert.deepEqual([estado(b), verbo(b)], ["pausada", "Continuar"]);
    const guardada = { ...b, schedule: b.schedule.map((x) => ({ ...x, parkedAt: iso("10:20") })) };
    assert.deepEqual([estado(guardada), verbo(guardada)], ["guardada", "Retomar"]);
    b = concluirTarefa(b, "A", em("10:30"));
    assert.deepEqual([estado(b), verbo(b)], ["parada", "Reabrir e iniciar"]);
  });
});

describe("sair do quadro para o relógio e guarda o tempo", () => {
  const correndo = iniciarTarefa(quadro(), "A", em("10:00")).board;
  const casos: [string, Partial<Board>][] = [
    ["tarefa na lixeira", { tasks: [tarefa("A", { deletedAt: iso("10:10") })] }],
    ["tarefa arquivada", { tasks: [tarefa("A", { archivedAt: iso("10:10") })] }],
    ["projeto arquivado", { topics: [topico({ archivedAt: iso("10:10") })] }],
    ["projeto que virou lista de desejos", { topics: [topico({ kind: "wishlist" })] }],
  ];
  for (const [nome, over] of casos) {
    test(nome, () => {
      const b = pararIndisponiveis({ ...correndo, ...over }, em("10:10").agoraMs);
      assert.equal(ativos(b).length, 0);
      assert.equal(b.schedule[0].accumulatedMs, 10 * MIN);
      assert.equal(b.schedule[0].completedAt, undefined);
    });
  }
});

describe("despausar depois da meia-noite não zera o relógio", () => {
  const AMANHA = "2026-12-24";
  /** Começou às 21h40, parou às 22h15: 35 min feitos no dia 23. */
  const pausada = (over: Partial<ScheduleBlock> = {}) => {
    const b = quadro({ schedule: [bloco("f", { taskId: "A", plannedMinutes: 60, startedAt: iso("21:40"), ...over })] });
    return { ...b, schedule: b.schedule.map((x) => pauseBlock(x, em("22:15").agoraMs)) };
  };
  const naTela = (b: Board, m: Momento) => relogioDoBloco(comTempoAnterior(b.schedule, ativos(b)[0]), m.agoraMs);

  test("temporizada segue do que faltava; livre segue do que já tinha", () => {
    const b = iniciarTarefa(pausada(), "A", em("00:04", AMANHA)).board;
    assert.equal(naTela(b, em("00:04", AMANHA)).texto, "25:00");
    assert.equal(naTela(b, em("00:09", AMANHA)).texto, "20:00");
    assert.equal(naTela(b, em("00:34", AMANHA)).texto, "+05:00");
    const livre = iniciarBloco(pausada({ openEnded: true }), "f", em("00:04", AMANHA)).board;
    assert.equal(naTela(livre, em("00:09", AMANHA)).texto, "40:00");
  });

  test("cada dia guarda só o próprio tempo", () => {
    const antes = pausada();
    const b = iniciarTarefa(antes, "A", em("00:04", AMANHA)).board;
    assert.equal(b.schedule[0], antes.schedule[0]);
    assert.equal(ativos(b)[0].date, AMANHA);
    assert.equal(elapsedMs(ativos(b)[0], em("00:09", AMANHA).agoraMs), 5 * MIN);
    assert.equal(tempo(b, "A", em("00:09", AMANHA)), 40);
  });

  test("vale o combinado do bloco, com o que foi esticado, e não a estimativa da tarefa", () => {
    const b = { ...pausada({ plannedMinutes: 75 }), tasks: [tarefa("A", { estimatedMinutes: 60 })] };
    assert.equal(naTela(iniciarTarefa(b, "A", em("00:04", AMANHA)).board, em("00:04", AMANHA)).texto, "40:00");
  });

  test("o alarme do fim toca na hora que a tela promete", () => {
    const b = iniciarTarefa(pausada(), "A", em("00:04", AMANHA)).board;
    assert.equal(avisosDeExecucao(b.schedule)[0].fimMs, em("00:29", AMANHA).agoraMs);
  });

  test("pausar e continuar por vários dias soma a cadeia inteira", () => {
    let b = iniciarTarefa(pausada(), "A", em("00:04", AMANHA)).board;
    b = pararTarefas(b, ["A"], em("00:14", AMANHA).agoraMs);
    b = iniciarTarefa(b, "A", em("09:00", "2026-12-25")).board;
    assert.equal(tempoAnteriorMs(b.schedule, ativos(b)[0]), 45 * MIN);
  });

  test("concluída depois da virada e reaberta na mesma noite continua do mesmo ponto", () => {
    const correndo = quadro({ schedule: [bloco("f", { taskId: "A", plannedMinutes: 60, startedAt: iso("23:40") })] });
    const feita = concluirTarefa(correndo, "A", em("00:20", AMANHA));
    const b = iniciarBloco(feita, "f", em("00:30", AMANHA)).board;
    assert.equal(naTela(b, em("00:30", AMANHA)).texto, "20:00");
  });

  test("feita num dia e reaberta no outro é rodada nova", () => {
    const feita = concluirTarefa(pausada(), "A", em("22:20"));
    const b = iniciarBloco(feita, "f", em("09:00", AMANHA)).board;
    assert.equal(tempoAnteriorMs(b.schedule, ativos(b)[0]), 0);
  });

  test("guardar a continuação e retomar depois desconta tudo que já foi feito", () => {
    let b = iniciarTarefa(pausada(), "A", em("00:04", AMANHA)).board;
    b = { ...b, schedule: b.schedule.map((x) => (isRunning(x) ? parkBlock(x, iso("00:14", AMANHA)) : x)) };
    b = iniciarTarefa(b, "A", em("09:00", "2026-12-25")).board;
    assert.equal(ativos(b)[0].plannedMinutes, 15);
  });

  test("bloco adiantado hoje não herda o tempo do compromisso de amanhã", () => {
    const b = iniciarBloco(quadro({ schedule: [bloco("am", { date: AMANHA })] }), "am", em("10:00")).board;
    const comTempo = b.schedule.map((x) => (x.id === "am" ? { ...x, accumulatedMs: 9 * MIN } : x));
    assert.equal(tempoAnteriorMs(comTempo, comTempo[1]), 0);
  });
});

describe("bloco de outro dia não ganha o tempo de agora", () => {
  test("pausado ontem continua hoje pelo cartão e pelo bloco, no mesmo lugar", () => {
    const b = quadro({ schedule: [bloco("o", { date: ONTEM, taskId: "A", accumulatedMs: 10 * MIN })] });
    const [pelaTarefa, peloBloco] = [iniciarTarefa(b, "A", em("10:00")), iniciarBloco(b, "o", em("10:00"))];
    assert.deepEqual(pelaTarefa.board, peloBloco.board);
    assert.equal(pelaTarefa.board.schedule[0], b.schedule[0]);
    assert.equal(ativos(pelaTarefa.board)[0].date, HOJE);
  });

  test("planejado pra amanhã e começado hoje: o compromisso de amanhã fica", () => {
    const b = quadro({ schedule: [bloco("am", { date: "2026-12-24" })] });
    const r = iniciarBloco(b, "am", em("10:00")).board;
    assert.deepEqual(r.schedule[0], b.schedule[0]);
    assert.equal(ativos(r)[0].date, HOJE);
  });

  test("bloco avulso continuado dia após dia não acumula nome no id", () => {
    let b = quadro({ schedule: [bloco("x", { date: "2026-12-21", accumulatedMs: MIN, parkedAt: iso("10:00", "2026-12-21") })] });
    for (const dia of ["2026-12-22", "2026-12-23"]) {
      b = iniciarBloco(b, b.schedule[b.schedule.length - 1].id, em("10:00", dia)).board;
      b = { ...b, schedule: b.schedule.map((x) => (isRunning(x) ? pauseBlock(x, em("10:05", dia).agoraMs) : x)) };
    }
    assert.deepEqual(b.schedule.map((x) => x.id), ["x", "cont-x-2026-12-22", "cont-x-2026-12-23"]);
  });
});
