import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDaHoraDificil, avisoDoDesde, avisosDoMarco, emSilencio, horaDificil, MarcoDoAviso } from "./avisos-marcos.ts";
import { DIA_MS, HORA_MS } from "./datas.ts";

const TZ = "America/Sao_Paulo";
/** Relógio de Brasília (UTC-3). */
const br = (texto: string) => new Date(`${texto}:00-03:00`);
const marco = (m: Partial<MarcoDoAviso> = {}): MarcoDoAviso => ({
  id: "m1", titulo: "Roer Unhas", emoji: "💅", preset: "unhas", cicloInicio: br("2026-12-01T10:00"), melhorMs: 0, ...m,
});
const tocam = (lista: { mudo: boolean; chave: string }[]) => lista.filter((a) => !a.mudo).map((a) => a.chave);
const nada = new Set<string>();

test("marco batido avisa na hora, com o símbolo certo", () => {
  const [a] = avisosDoMarco(marco(), nada, br("2026-12-02T10:02"), TZ);
  assert.equal(a.chave, "1d");
  assert.equal(a.mudo, false);
  assert.equal(a.titulo, "✋ 1 dia sem roer");
});

test("de madrugada espera as 7h, e às 7h toca mesmo tendo vencido à 1h", () => {
  const m = marco({ cicloInicio: br("2026-12-01T01:05") });
  assert.deepEqual(avisosDoMarco(m, nada, br("2026-12-02T01:10"), TZ), []);
  assert.deepEqual(avisosDoMarco(m, nada, br("2026-12-02T06:55"), TZ), []);
  assert.deepEqual(tocam(avisosDoMarco(m, nada, br("2026-12-02T07:00"), TZ)), ["1d"]);
  // Meia-noite e meia ainda é horário de quem trabalha até tarde.
  assert.equal(emSilencio(0), false);
  assert.deepEqual(tocam(avisosDoMarco(marco({ cicloInicio: br("2026-12-01T00:20") }), nada, br("2026-12-02T00:25"), TZ)), ["1d"]);
});

test("hábito antigo cadastrado agora não dispara uma rajada", () => {
  const lista = avisosDoMarco(marco({ cicloInicio: br("2026-11-01T10:00") }), nada, br("2026-12-10T10:00"), TZ);
  assert.ok(lista.length > 3);
  assert.deepEqual(tocam(lista), []);
});

test("o que já foi enviado não volta", () => {
  assert.deepEqual(avisosDoMarco(marco(), new Set(["1d"]), br("2026-12-02T10:30"), TZ), []);
});

test("véspera: só na noite anterior a marco de uma semana ou mais, uma vez", () => {
  const ja = new Set(["1d", "3d"]);
  const noite = avisosDoMarco(marco(), ja, br("2026-12-07T19:00"), TZ);
  assert.deepEqual(tocam(noite), ["vespera-7d"]);
  assert.match(noite[0].titulo, /É amanhã/);
  assert.match(noite[0].corpo, /6 dias e 9 horas sem roer/);
  assert.deepEqual(avisosDoMarco(marco(), new Set([...ja, "vespera-7d"]), br("2026-12-07T20:00"), TZ), []);
  assert.deepEqual(avisosDoMarco(marco(), ja, br("2026-12-07T15:00"), TZ), [], "de tarde ainda não");
  assert.deepEqual(avisosDoMarco(marco(), new Set(["1d"]), br("2026-12-03T19:00"), TZ), [], "3 dias não é marco grande");
});

test("recorde toca quando passa a melhor sequência, e só se ela tinha pelo menos um dia", () => {
  const ja = new Set(["1d", "3d"]);
  const agora = br("2026-12-05T10:05");
  assert.deepEqual(tocam(avisosDoMarco(marco({ melhorMs: 4 * DIA_MS }), ja, agora, TZ)), ["recorde"]);
  assert.deepEqual(avisosDoMarco(marco({ melhorMs: 4 * DIA_MS + HORA_MS }), ja, agora, TZ), []);
  assert.deepEqual(avisosDoMarco(marco({ melhorMs: 5 * HORA_MS }), ja, agora, TZ), []);
  assert.deepEqual(tocam(avisosDoMarco(marco({ melhorMs: 2 * DIA_MS }), ja, agora, TZ)), [], "recorde de anteontem não toca hoje");
});

test("hábito sem tipo próprio diz de qual hábito está falando", () => {
  const [a] = avisosDoMarco(marco({ preset: "personalizado", titulo: "Procrastinar", emoji: "🔥" }), new Set(["1h", "3h", "6h", "12h"]), br("2026-12-02T10:00"), TZ);
  assert.equal(a.titulo, "⏳ Procrastinar: 24 horas firme");
});

test("hora difícil precisa de um padrão de verdade", () => {
  const agora = br("2026-12-20T12:00");
  const noite = [br("2026-12-01T22:10"), br("2026-12-05T22:40"), br("2026-12-09T23:15")];
  assert.deepEqual(horaDificil(noite, agora, TZ), { de: 22, ate: 0 });
  assert.deepEqual(horaDificil(Array(3).fill(noite[0]), agora, TZ), { de: 22, ate: 0 });
  assert.equal(horaDificil(noite.slice(1), agora, TZ), null, "duas vezes é pouco");
  const espalhado = [3, 7, 11, 14, 17, 20].map((h) => br(`2026-12-10T${String(h).padStart(2, "0")}:00`));
  assert.equal(horaDificil([...espalhado, ...espalhado], agora, TZ), null);
  assert.equal(horaDificil(noite, br("2027-08-01T12:00"), TZ), null, "histórico velho não conta");
});

test("hora difícil avisa na meia hora antes, nunca depois nem de madrugada", () => {
  const noite = [br("2026-12-01T22:10"), br("2026-12-05T22:40"), br("2026-12-09T23:15")];
  const m = marco({ cicloInicio: br("2026-12-09T23:15") });
  assert.match(avisoDaHoraDificil(m, noite, br("2026-12-20T21:35"), TZ)!.corpo, /Entre 22h e 0h/);
  assert.equal(avisoDaHoraDificil(m, noite, br("2026-12-20T21:20"), TZ), null);
  assert.equal(avisoDaHoraDificil(m, noite, br("2026-12-20T22:00"), TZ), null);
  const madruga = ["01", "05", "09"].map((d) => br(`2026-12-${d}T03:10`));
  assert.equal(avisoDaHoraDificil(m, madruga, br("2026-12-20T02:45"), TZ), null);
});

test("contagem desde: semana, mês e aniversário no dia certo do calendário", () => {
  const a = { titulo: "Mentoria nova", categoria: "projeto", emoji: "🎯", inicio: br("2026-01-10T23:30") };
  const chave = (dia: string) => avisoDoDesde(a, br(`${dia}T09:00`), TZ)?.chave ?? null;
  assert.equal(chave("2026-01-13"), null, "3 dias não avisa");
  assert.equal(chave("2026-01-17"), "desde-7d");
  assert.equal(chave("2026-02-09"), "desde-30d");
  assert.equal(chave("2027-01-10"), "desde-1a");
  assert.equal(chave("2028-01-10"), "desde-2a");
  assert.equal(chave("2027-01-11"), null);
});

test("tratamento não põe o nome na tela bloqueada", () => {
  const r = avisoDoDesde({ titulo: "Escitalopram", categoria: "tratamento", emoji: "💊", inicio: br("2026-12-01T00:00") }, br("2026-12-08T09:00"), TZ)!;
  assert.equal(r.neutro, true);
  assert.doesNotMatch(r.titulo + r.corpo, /escitalopram|tratamento|💊/i);
});
