process.env.TZ = "America/Sao_Paulo";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ScheduleBlock } from "./types";
import { elapsedMs, tempoPorConcorrencia, wallClockMs } from "./schedule";

const MIN = 60_000;
const DIA = "2026-12-23";
/** Instante local "HH:MM" (ou "DD HH:MM" de dezembro) em ISO. */
const hora = (h: string) => {
  const [dia, hhmm] = h.includes(" ") ? h.split(" ") : ["23", h];
  return new Date(`2026-12-${dia}T${hhmm}:00`).toISOString();
};
const ms = (h: string) => new Date(hora(h)).getTime();

/** Bloco com os trechos dados. O último sem fim = rodando. */
function bloco(id: string, trechos: [string, string?][], over: Partial<ScheduleBlock> = {}): ScheduleBlock {
  const fechados = trechos.filter((t): t is [string, string] => !!t[1]);
  const aberto = trechos.find((t) => !t[1]);
  return {
    id, date: DIA, title: id, plannedMinutes: 40, order: 0,
    accumulatedMs: fechados.reduce((s, [a, b]) => s + ms(b) - ms(a), 0),
    sessions: fechados.map(([a, b]) => ({ start: hora(a), end: hora(b) })),
    startedAt: aberto && hora(aberto[0]),
    ...over,
  };
}
const niveis = (blocos: ScheduleBlock[], agora: number) =>
  Object.fromEntries(tempoPorConcorrencia(blocos, agora).map((f) => [f.nivel, f.ms / MIN]));

describe("um minuto de trabalho entra uma vez só", () => {
  const FIM = ms("12:00");

  test("A e B juntas: 1h em cada cartão, 1h no dia", () => {
    const [a, b] = [bloco("a", [["09:00", "10:00"]]), bloco("b", [["09:00", "10:00"]])];
    assert.deepEqual([elapsedMs(a, FIM), elapsedMs(b, FIM), wallClockMs([a, b], FIM)], [60 * MIN, 60 * MIN, 60 * MIN]);
  });

  test("sobreposição parcial: 10h–10h30 e 10h20–10h50 dão 50 min, 10 simultâneos", () => {
    const blocos = [bloco("a", [["10:00", "10:30"]]), bloco("b", [["10:20", "10:50"]])];
    assert.equal(wallClockMs(blocos, FIM), 50 * MIN);
    assert.deepEqual(niveis(blocos, FIM), { 1: 40, 2: 10 });
  });

  test("encostadas não são simultâneas nem perdem a fronteira", () => {
    const blocos = [bloco("a", [["09:00", "09:30"]]), bloco("b", [["09:30", "10:00"]])];
    assert.equal(wallClockMs(blocos, FIM), 60 * MIN);
    assert.deepEqual(niveis(blocos, FIM), { 1: 60 });
  });

  test("três aninhadas: 60 min únicos em 30, 20 e 10", () => {
    const blocos = [bloco("a", [["09:00", "10:00"]]), bloco("b", [["09:10", "09:40"]]), bloco("c", [["09:20", "09:30"]])];
    assert.equal(wallClockMs(blocos, FIM), 60 * MIN);
    assert.deepEqual(niveis(blocos, FIM), { 1: 30, 2: 20, 3: 10 });
  });

  test("com pausa no meio: A 50, B 35, únicos 60, simultâneos 25", () => {
    const a = bloco("a", [["09:00", "09:20"], ["09:30", "10:00"]]);
    const b = bloco("b", [["09:10", "09:45"]]);
    assert.deepEqual([elapsedMs(a, FIM), elapsedMs(b, FIM)], [50 * MIN, 35 * MIN]);
    assert.equal(wallClockMs([a, b], FIM), 60 * MIN);
    assert.deepEqual(niveis([a, b], FIM), { 1: 35, 2: 25 });
  });

  test("o trecho aberto conta até o instante de referência, e o intervalo fica fora", () => {
    const blocos = [bloco("a", [["09:00"]]), bloco("cafe", [["09:10", "09:20"]], { isBreak: true })];
    assert.equal(wallClockMs(blocos, ms("09:35")), 35 * MIN);
  });
});
