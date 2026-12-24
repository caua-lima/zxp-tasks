process.env.TZ = "America/Sao_Paulo";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  apagarDeVez,
  aplicarResposta,
  chaveDePendencias,
  espelharProjeto,
  lerResposta,
  montarPedido,
  RespostaDaPonte,
  uniaoNoProjetoCerto,
} from "./ponte-market";
import { createRecurringTask } from "./recurrence";
import { isRunning } from "./schedule";
import { sincronizarQuadros } from "./sync-merge";
import { iniciarTarefa, reconciliarExecucoes } from "./task-execution";
import { migrateBoard } from "./task-migrations";
import { Board, emptyBoard, EspelhoMarket, Task } from "./types";

const T0 = "2026-12-20T12:00:00.000Z";
const AGORA = "2026-12-23T12:00:00.000Z";
const DIA = "2026-12-23";

const espelho = (over: Partial<EspelhoMarket> = {}): EspelhoMarket => ({
  title: "Etiquetas", description: "", status: "todo", priority: "medium", dueDate: null, ...over,
});
const tarefa = (over: Partial<Task> = {}): Task => ({
  id: "a", topicId: "vaz", title: "Etiquetas", description: "", status: "todo", priority: "medium",
  tags: [], checklist: [], createdAt: T0, updatedAt: T0, ...over,
});
const quadro = (...tasks: Task[]): Board => ({
  ...emptyBoard(),
  topics: [
    { id: "vaz", name: "VaZXPress", color: "#123456", createdAt: T0, market: { ignorar: [] } },
    { id: "pro", name: "Pronix", color: "#654321", createdAt: T0 },
  ],
  tasks,
});
const sincronizar = (b: Board, resposta: Partial<RespostaDaPonte>, durante: Board = b) =>
  aplicarResposta(durante, montarPedido(b)!, { tarefas: [], ausentes: [], ...resposta }, AGORA, DIA);

describe("ponte com o Market: o que vai", () => {
  test("só o projeto espelhado atravessa", () => {
    const p = montarPedido(quadro(tarefa(), tarefa({ id: "b", topicId: "pro" }), tarefa({ id: "c", topicId: "pro", extraTopicIds: ["vaz"] })))!;
    assert.deepEqual(p.corpo.enviar.map((e) => [e.id, e.nova]), [["a", true], ["c", true]]);
    assert.equal(montarPedido({ ...quadro(tarefa()), topics: [] }), null);
  });

  test("tarefa ligada manda só o campo que mudou, com a prioridade traduzida", () => {
    const p = montarPedido(quadro(tarefa({ priority: "critical", market: espelho() })))!;
    assert.deepEqual(p.corpo.enviar, [{ id: "a", nova: false, campos: { priority: "critica" } }]);
  });

  test("sem nada pendente a chave é vazia, e aberta é só conferida", () => {
    const b = quadro(tarefa({ market: espelho() }));
    assert.equal(chaveDePendencias(b), "");
    assert.deepEqual(montarPedido(b)!.corpo, { enviar: [], excluir: [], retirar: [], conferir: ["a"] });
  });

  test("lixeira exclui lá; outro projeto só retira", () => {
    const p = montarPedido(quadro(
      tarefa({ market: espelho(), deletedAt: T0 }),
      tarefa({ id: "b", topicId: "pro", market: espelho() }),
      tarefa({ id: "c", deletedAt: T0 }),
    ))!;
    assert.deepEqual([p.corpo.excluir, p.corpo.retirar], [["a"], ["b"]]);
  });

  test("excluir o projeto inteiro não apaga nada no Market", () => {
    const b = quadro(tarefa({ market: espelho(), deletedAt: T0 }));
    b.topics[0].deletedAt = T0;
    assert.equal(montarPedido(b), null);
  });

  test("ligação que foi parar em outro projeto não manda nada e volta pro VaZXPress", () => {
    const b = quadro(
      tarefa(),
      tarefa({ id: "b", topicId: "pro", market: espelho() }),
      tarefa({ id: "c", topicId: "pro", market: espelho(), deletedAt: T0 }),
      tarefa({ id: "d", topicId: "pro" }),
    );
    b.topics = [{ ...b.topics[0], market: undefined }, { ...b.topics[1], market: { ignorar: [] } }];
    assert.equal(montarPedido(b), null);

    const certo = uniaoNoProjetoCerto(b);
    assert.deepEqual(certo.topics.map((t) => !!t.market), [true, false]);
    const { corpo } = montarPedido(certo)!;
    assert.deepEqual(corpo.enviar.map((e) => e.id), ["a"]);
    // A do outro projeto sai de lá se fui eu que criei; nada é excluído pro time.
    assert.deepEqual([corpo.excluir, corpo.retirar], [[], ["b"]]);
    assert.equal(uniaoNoProjetoCerto(certo), certo);
  });

  test("união desligada de propósito, ou sem VaZXPress, fica como está", () => {
    const desligada = espelharProjeto(quadro(tarefa()), "vaz", false);
    assert.equal(uniaoNoProjetoCerto(desligada), desligada);
    const semVaz = { ...quadro(), topics: [{ ...quadro().topics[1], market: { ignorar: [] } }] };
    assert.equal(uniaoNoProjetoCerto(semVaz), semVaz);
    assert.equal(montarPedido(semVaz), null);
  });

  test("texto maior que o limite do Market não vira diferença eterna", () => {
    const titulo = "x".repeat(400);
    const b = sincronizar(quadro(), { tarefas: [{ id: "m", ...espelho({ title: titulo }) }] });
    assert.equal(b.tasks[0].title, titulo);
    assert.equal(chaveDePendencias(b), "");
  });

  test("concluída antiga só é conferida na abertura, e só a recente", () => {
    const b = quadro(
      tarefa({ status: "done", completedAt: "2026-12-22T12:00:00.000Z", market: espelho({ status: "done" }) }),
      tarefa({ id: "velha", status: "done", completedAt: "2026-01-01T12:00:00.000Z", market: espelho({ status: "done" }) }),
    );
    const agora = Date.parse(AGORA);
    assert.deepEqual(montarPedido(b, { agora })!.corpo.conferir, []);
    assert.deepEqual(montarPedido(b, { agora, completo: true })!.corpo.conferir, ["a"]);
  });
});

describe("ponte com o Market: o que volta", () => {
  test("tarefa criada no Market entra no projeto espelhado", () => {
    const b = sincronizar(quadro(), { tarefas: [{ id: "m", ...espelho({ title: "Da Gabriela", priority: "high", dueDate: "2026-12-24" }) }] });
    assert.equal(b.tasks.length, 1);
    assert.deepEqual(
      [b.tasks[0].id, b.tasks[0].topicId, b.tasks[0].title, b.tasks[0].priority, b.tasks[0].dueDate],
      ["m", "vaz", "Da Gabriela", "high", "2026-12-24"]
    );
    assert.equal(chaveDePendencias(b), "");
  });

  test("mudou uma coisa aqui e outra lá: ficam as duas", () => {
    const b = quadro(tarefa({ title: "Novo nome", market: espelho() }));
    const r = sincronizar(b, { tarefas: [{ id: "a", ...espelho({ title: "Novo nome", status: "doing" }) }] });
    assert.equal(r.tasks[0].title, "Novo nome");
    assert.equal(r.tasks[0].status, "doing");
    assert.equal(chaveDePendencias(r), "");
  });

  test("o que a pessoa editou DURANTE o envio não é desfeito e sobe depois", () => {
    const b = quadro(tarefa({ market: espelho() }));
    const durante = quadro(tarefa({ title: "Digitei agora", market: espelho() }));
    const r = sincronizar(b, { tarefas: [{ id: "a", ...espelho() }] }, durante);
    assert.equal(r.tasks[0].title, "Digitei agora");
    assert.deepEqual(montarPedido(r)!.corpo.enviar[0].campos, { title: "Digitei agora" });
  });

  test("concluir no Market conclui aqui com a regra de sempre, e os dois aparelhos geram a MESMA próxima", () => {
    const b = quadro(tarefa({ recurrence: { frequency: "daily" }, dueDate: "2026-12-23", market: espelho({ dueDate: "2026-12-23" }) }));
    const la = { tarefas: [{ id: "a", ...espelho({ status: "done", dueDate: "2026-12-23" }) }] };
    const [pc, celular] = [sincronizar(b, la), sincronizar(b, la)];
    assert.equal(pc.tasks[0].status, "done");
    assert.equal(pc.tasks[0].completedAt, AGORA);
    assert.equal(pc.tasks.length, 2);
    assert.equal(pc.tasks[1].id, celular.tasks[1].id);
    assert.equal(pc.tasks[1].market, undefined);
    assert.equal(montarPedido(pc)!.corpo.enviar[0].nova, true);
  });

  test("reabrir no Market reabre aqui", () => {
    const b = quadro(tarefa({ status: "done", completedAt: T0, market: espelho({ status: "done" }) }));
    const r = sincronizar(b, { tarefas: [{ id: "a", ...espelho() }] });
    // Não foi citada no pedido, mas voltou pra lista de abertas.
    assert.equal(r.tasks[0].status, "todo");
    assert.equal(r.tasks[0].completedAt, undefined);
  });

  test("apagada no Market vai pra lixeira daqui, sem ligação; restaurar recria lá", () => {
    const r = sincronizar(quadro(tarefa({ market: espelho() })), { ausentes: ["a"] });
    assert.equal(r.tasks[0].deletedAt, AGORA);
    assert.equal(chaveDePendencias(r), "");
    assert.equal(migrateBoard(JSON.parse(JSON.stringify(r))).tasks[0].market, "saiu");
    const restaurada = { ...r, tasks: [{ ...r.tasks[0], deletedAt: undefined }] };
    assert.equal(montarPedido(restaurada)!.corpo.enviar[0].nova, true);
  });

  test("passaram pra outra pessoa e devolveram: sai da lixeira sozinha", () => {
    const b = sincronizar(quadro(tarefa({ market: espelho() })), { ausentes: ["a"] });
    const r = sincronizar(b, { tarefas: [{ id: "a", ...espelho({ title: "Voltou" }) }] });
    assert.deepEqual([r.tasks[0].deletedAt, r.tasks[0].title], [undefined, "Voltou"]);
    assert.equal(chaveDePendencias(r), "");
  });

  test("renomear no celular enquanto o PC liga a tarefa não perde nem o nome nem a ligação", () => {
    const base = quadro(tarefa());
    const pc = quadro(tarefa({ market: espelho() }));
    const celular = quadro(tarefa({ title: "Nome do celular", updatedAt: AGORA }));
    for (const junto of [sincronizarQuadros(pc, base, celular), sincronizarQuadros(celular, base, pc)]) {
      assert.equal(junto.tasks[0].title, "Nome do celular");
      assert.deepEqual(junto.tasks[0].market, espelho());
    }
  });

  test("o que outra pessoa pediu e eu levei pra outro projeto não volta sozinho", () => {
    const daGabi = { tarefas: [{ id: "a", ...espelho() }] };
    let b = sincronizar(quadro(tarefa({ topicId: "pro", market: espelho() })), daGabi);
    assert.deepEqual(b.topics[0].market, { ignorar: ["a"], excluir: [] });
    b = sincronizar({ ...b, tasks: [] }, daGabi);
    assert.equal(b.tasks.length, 0);
  });

  test("apagada de vez antes de o Market saber: exclui lá e não volta", () => {
    let b = apagarDeVez(quadro(tarefa({ market: espelho(), deletedAt: T0 })), (t) => !!t.deletedAt);
    assert.notEqual(chaveDePendencias(b), "");
    assert.deepEqual(montarPedido(b)!.corpo.excluir, ["a"]);
    b = sincronizar(b, { tarefas: [{ id: "a", ...espelho() }] });
    assert.deepEqual([b.tasks.length, b.topics[0].market], [0, { ignorar: [], excluir: [] }]);
    assert.equal(chaveDePendencias(b), "");
  });

  test("tarefa que saiu pelo Market nunca vira pedido de exclusão ao juntar aparelhos", () => {
    const base = quadro(tarefa({ market: "saiu", deletedAt: T0 }));
    const pc = quadro(tarefa({ market: "saiu", deletedAt: T0, title: "Mexi aqui", updatedAt: "2026-12-22T12:00:00.000Z" }));
    const celular = quadro(tarefa({ market: espelho(), updatedAt: "2026-12-21T12:00:00.000Z" }));
    for (const junto of [sincronizarQuadros(pc, base, celular), sincronizarQuadros(celular, base, pc)]) {
      assert.deepEqual([junto.tasks[0].title, montarPedido(junto)!.corpo.excluir], ["Mexi aqui", []]);
    }
  });

  test("o recado de exclusão sobrevive a dois aparelhos mexendo no projeto", () => {
    const base = quadro(tarefa({ market: espelho(), deletedAt: T0 }));
    const celular = apagarDeVez(base, (t) => !!t.deletedAt);
    const pc = { ...base, topics: base.topics.map((t) => ({ ...t, name: `${t.name}!` })) };
    for (const junto of [sincronizarQuadros(celular, base, pc), sincronizarQuadros(pc, base, celular)]) {
      assert.deepEqual(montarPedido(junto)!.corpo.excluir, ["a"]);
    }
  });

  test("id que lá é de outra pessoa fica só aqui, sem insistir", () => {
    const r = sincronizar(quadro(tarefa()), { ausentes: ["a"] });
    assert.equal(r.tasks[0].deletedAt, undefined);
    assert.equal(r.tasks[0].market, "fora");
    assert.equal(chaveDePendencias(r), "");
  });

  test("jogar na lixeira durante o envio tira de lá no envio seguinte", () => {
    const b = quadro(tarefa());
    const r = sincronizar(b, { tarefas: [{ id: "a", ...espelho() }] }, quadro(tarefa({ deletedAt: AGORA })));
    assert.deepEqual(montarPedido(r)!.corpo.excluir, ["a"]);
  });

  test("desligar o espelho no meio do caminho descarta a resposta", () => {
    const b = quadro(tarefa());
    const desligado = espelharProjeto(b, "vaz", false);
    assert.equal(sincronizar(b, { ausentes: ["a"] }, desligado), desligado);
  });
});

describe("ponte com o Market: guardar e ler", () => {
  test("a ligação sobrevive a salvar e recarregar; pela metade é descartada", () => {
    const b = quadro(tarefa({ market: espelho({ dueDate: "2026-12-24" }) }), tarefa({ id: "b", market: "fora" }));
    b.topics[0].market = { ignorar: ["x"] };
    const lido = migrateBoard(JSON.parse(JSON.stringify(b)));
    assert.deepEqual(lido.tasks.map((t) => t.market), [espelho({ dueDate: "2026-12-24" }), "fora"]);
    assert.deepEqual(lido.topics.map((t) => t.market), [{ ignorar: ["x"], excluir: [] }, undefined]);
    const torto = migrateBoard({ ...b, tasks: [{ ...tarefa(), market: { title: "só isso" } }] });
    assert.equal(torto.tasks[0].market, undefined);
  });

  test("a próxima ocorrência nasce sem a ligação da anterior", () => {
    const t = createRecurringTask(tarefa({ recurrence: { frequency: "daily" }, market: espelho() }), "nova", AGORA);
    assert.equal(t?.market, undefined);
  });

  test("só o VaZXPress pode ser unido ao Market", () => {
    const b = quadro();
    assert.equal(espelharProjeto(b, "pro", true), b);
    assert.deepEqual(b.topics.map((t) => !!t.market), [true, false]);
  });

  test("resposta fora do formato é recusada", () => {
    const ok = { tarefas: [{ id: "a", ...espelho(), priority: "alta" }], ausentes: [] };
    assert.equal(lerResposta(ok)?.tarefas[0].priority, "high");
    for (const ruim of [null, {}, { tarefas: [], ausentes: [1] }, { tarefas: [{ id: "a" }], ausentes: [] },
      { tarefas: [{ id: "a", ...espelho(), priority: "high" }], ausentes: [] }]) {
      assert.equal(lerResposta(ruim), null);
    }
  });
});

describe("ponte com o Market: o cronômetro acompanha", () => {
  const INICIO = "2026-12-23T11:00:00.000Z";
  const correndo = () =>
    iniciarTarefa(quadro(tarefa({ market: espelho() })), "a", { agoraMs: Date.parse(INICIO), hoje: DIA }).board;
  const chegou = (b: Board, status: Task["status"]) => {
    const r = sincronizar(b, { tarefas: [{ id: "a", ...espelho({ status }) }] });
    return reconciliarExecucoes(r, Date.parse(AGORA));
  };

  test("concluída por lá para a contagem daqui no mesmo passo", () => {
    const antes = { ...correndo(), tasks: correndo().tasks.map((t) => ({ ...t, market: espelho({ status: "doing" }) })) };
    const r = chegou(antes, "done");
    assert.equal(r.tasks[0].status, "done");
    assert.equal(r.schedule.filter(isRunning).length, 0);
    assert.equal(r.schedule[0].accumulatedMs, Date.parse(AGORA) - Date.parse(INICIO));
  });

  test("“Fazendo” vindo de lá não liga cronômetro nenhum", () => {
    const r = chegou(quadro(tarefa({ market: espelho() })), "doing");
    assert.equal(r.tasks[0].status, "doing");
    assert.equal(r.schedule.length, 0);
  });
});
