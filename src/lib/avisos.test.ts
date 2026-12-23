process.env.TZ = "America/Sao_Paulo";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { avisosDeExecucao, mudancasDeAviso } from "./avisos";
import { extendBlock, pauseBlock } from "./schedule";
import { ScheduleBlock } from "./types";

const INICIO = "2026-12-23T13:00:00.000Z";
const T0 = Date.parse(INICIO);
const MIN = 60_000;
const bloco = (id: string, over: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id, date: "2026-12-23", title: id, plannedMinutes: 40, accumulatedMs: 0, order: 0, startedAt: INICIO, ...over,
});

describe("cada bloco cuida do próprio aviso", () => {
  test("o fim desconta o que já foi feito; tempo livre não promete hora", () => {
    const [a, b] = avisosDeExecucao([bloco("a", { accumulatedMs: 10 * MIN }), bloco("b", { openEnded: true })]);
    assert.equal(a.fimMs, T0 + 30 * MIN);
    assert.equal(b.fimMs, null);
  });

  test("parar A cancela só o de A", () => {
    const [a, b] = [bloco("a"), bloco("b")];
    const m = mudancasDeAviso(avisosDeExecucao([a, b]), avisosDeExecucao([pauseBlock(a, T0 + MIN), b]));
    assert.deepEqual(m, { encerrados: ["a"], agendar: [] });
  });

  test("+5 e troca de nome reagendam; nada mudou, nada acontece", () => {
    const a = bloco("a");
    const antes = avisosDeExecucao([a]);
    assert.equal(mudancasDeAviso(antes, avisosDeExecucao([extendBlock(a, 5)])).agendar[0].fimMs, T0 + 45 * MIN);
    assert.equal(mudancasDeAviso(antes, avisosDeExecucao([{ ...a, title: "x" }])).agendar.length, 1);
    assert.deepEqual(mudancasDeAviso(antes, avisosDeExecucao([{ ...a }])), { encerrados: [], agendar: [] });
  });

  test("virar tempo livre reagenda sem hora de fim; reabrir é outra execução", () => {
    const antes = avisosDeExecucao([bloco("a")]);
    assert.equal(mudancasDeAviso(antes, avisosDeExecucao([bloco("a", { openEnded: true })])).agendar[0].fimMs, null);
    const depois = avisosDeExecucao([bloco("a", { startedAt: "2026-12-23T14:00:00.000Z" })]);
    assert.notEqual(depois[0].execucao, antes[0].execucao);
  });
});
