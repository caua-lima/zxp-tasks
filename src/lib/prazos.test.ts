import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { paraConcluir, prazosCumpridos, tarefasSemPrazo } from "./prazos";
import { emptyBoard, Task, Topic } from "./types";

const HOJE = "2026-12-31";
const local = (dia: string, hora: string) => new Date(`${dia}T${hora}:00`).toISOString();
const topico = (id: string, x: Partial<Topic> = {}): Topic => ({ id, name: id, color: "#fff", createdAt: local("2026-01-01", "09:00"), ...x });
const tarefa = (id: string, x: Partial<Task> = {}): Task => ({
  id, topicId: "p", title: id, description: "", status: "todo", priority: "medium", tags: [], checklist: [],
  dueDate: HOJE, createdAt: local("2026-12-01", "09:00"), updatedAt: local("2026-12-01", "09:00"), ...x,
});
const feita = (id: string, quando: string, x: Partial<Task> = {}) => tarefa(id, { status: "done", completedAt: quando, ...x });
const quadro = (...tasks: Task[]) => ({
  ...emptyBoard(), tasks,
  topics: [topico("p"), topico("desejos", { kind: "wishlist" }), topico("velho", { archivedAt: local("2026-02-01", "09:00") }), topico("lixo", { deletedAt: local("2026-02-01", "09:00") })],
});
const ids = (l: Task[]) => l.map((t) => t.id);

describe("para concluir no dia", () => {
  test("hoje junta as atrasadas, da mais antiga pra mais nova, e a prioridade desempata", () => {
    const b = quadro(tarefa("media"), tarefa("critica", { priority: "critical" }), tarefa("ontem", { dueDate: "2026-12-30" }), tarefa("antiga", { dueDate: "2026-11-02" }), tarefa("amanha", { dueDate: "2027-01-01" }));
    const r = paraConcluir(b, HOJE, HOJE);
    assert.deepEqual(ids(r.atrasadas), ["antiga", "ontem"]);
    assert.deepEqual(ids(r.doDia), ["critica", "media"]);
    assert.deepEqual(r.feitas, []);
  });

  test("outro dia mostra só o que vence nele", () => {
    const b = quadro(tarefa("hoje"), tarefa("amanha", { dueDate: "2027-01-01" }), tarefa("ontem", { dueDate: "2026-12-30" }));
    assert.deepEqual(paraConcluir(b, "2027-01-01", HOJE), { atrasadas: [], doDia: [b.tasks[1]], feitas: [] });
    assert.deepEqual(ids(paraConcluir(b, "2026-12-30", HOJE).doDia), ["ontem"]);
  });

  test("feitas: as do dia, mesmo adiantadas, e a atrasada resolvida hoje; a resolvida antes não volta", () => {
    const b = quadro(
      feita("adiantada", local("2026-12-29", "10:00")),
      feita("atrasada-hoje", local(HOJE, "10:00"), { dueDate: "2026-12-20" }),
      feita("atrasada-antes", local("2026-12-29", "10:00"), { dueDate: "2026-12-20" })
    );
    assert.deepEqual(ids(paraConcluir(b, HOJE, HOJE).feitas), ["atrasada-hoje", "adiantada"]);
  });

  test("desejo, projeto arquivado, lixeira e tarefa arquivada não cobram", () => {
    const b = quadro(
      tarefa("d", { topicId: "desejos" }), tarefa("v", { topicId: "velho" }), tarefa("l", { topicId: "lixo" }),
      tarefa("arq", { archivedAt: local(HOJE, "09:00") }), tarefa("del", { deletedAt: local(HOJE, "09:00") }),
      tarefa("d2", { topicId: "desejos", dueDate: undefined })
    );
    assert.deepEqual(paraConcluir(b, HOJE, HOJE), { atrasadas: [], doDia: [], feitas: [] });
    assert.deepEqual(tarefasSemPrazo(b), []);
  });

  test("sem prazo: só as que ainda estão em aberto", () => {
    const b = quadro(tarefa("sem", { dueDate: undefined }), feita("feita-sem", local(HOJE, "10:00"), { dueDate: undefined }), tarefa("com"));
    assert.deepEqual(ids(tarefasSemPrazo(b)), ["sem"]);
  });
});

test("prazo cumprido: no dia, antes, ou na madrugada seguinte; depois disso não", () => {
  const b = quadro(
    feita("antes", local("2026-12-29", "10:00")), feita("no-dia", local(HOJE, "22:00")), feita("madrugada", local("2027-01-01", "00:40")),
    feita("tarde-demais", local("2027-01-01", "09:00")), tarefa("aberta"), tarefa("outro-dia", { dueDate: "2027-01-01" })
  );
  assert.deepEqual(prazosCumpridos(b, HOJE), { feitas: 3, total: 5 });
  assert.deepEqual(prazosCumpridos(b, "2026-12-01"), { feitas: 0, total: 0 });
});
