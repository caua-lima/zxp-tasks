process.env.TZ = "America/Sao_Paulo";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { emptyBoard, ScheduleBlock } from "./types";
import { elapsedMs } from "./schedule";
import { montarRelatorio } from "./report";
import { migrateBoard } from "./task-migrations";
import {
  corrigirTempo,
  resumoDoDia,
  blocosDoPeriodo,
  tempoDoBloco,
  tempoDoPeriodo,
  tempoDosProjetos,
  tempoPorConcorrencia,
  wallClockMs,
} from "./tempo";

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

describe("dias que se cruzam", () => {
  // 23h40–00h20 no bloco do dia 23 e 00h00–00h30 no do dia 24.
  const blocos = [
    bloco("a", [["23:40", "24 00:20"]]),
    bloco("b", [["24 00:00", "24 00:30"]], { date: "2026-12-24" }),
  ];
  const FIM = ms("24 08:00");
  const min = (de: string, ate: string) => tempoDoPeriodo(blocos, de, ate, FIM).relogioMs / MIN;

  test("o trecho dividido fica com quem começou antes: 40 num dia, 10 no outro", () => {
    assert.equal(min("2026-12-23", "2026-12-23"), 40);
    assert.equal(min("2026-12-24", "2026-12-24"), 10);
    assert.equal(min("2026-12-23", "2026-12-24"), 50);
  });

  test("o relatório fecha: total, dias e faixas dão o mesmo número", () => {
    const r = montarRelatorio({ ...emptyBoard(), schedule: blocos }, "2026-12-22", "2026-12-24", FIM);
    assert.equal(r.totalRelogioMs, 50 * MIN);
    assert.equal(r.dias.reduce((s, d) => s + d.relogioMs, 0), 50 * MIN);
    assert.equal(r.concorrencia.reduce((s, f) => s + f.ms, 0), 50 * MIN);
    assert.equal(r.melhorDia!.date, "2026-12-23");
  });

  test("a ordem em que os blocos estão guardados não muda nada", () => {
    const ida = tempoDoPeriodo(blocos, "2026-12-23", "2026-12-24", FIM);
    assert.deepEqual(tempoDoPeriodo([...blocos].reverse(), "2026-12-23", "2026-12-24", FIM).porDia, new Map([...ida.porDia]));
  });

  test("Hoje e Cronograma usam o mesmo resumo, só com os vizinhos que importam", () => {
    const longe = bloco("longe", [["20 10:00", "20 11:00"]], { date: "2026-12-20" });
    const medir = blocosDoPeriodo([...blocos, longe], "2026-12-24", "2026-12-24");
    assert.deepEqual(medir.map((b) => b.id), ["b", "a"]);
    assert.equal(resumoDoDia([blocos[1]], medir, "2026-12-24", FIM).relogioMs, 10 * MIN);
  });
});

describe("projetos juntos", () => {
  const blocos = [
    bloco("a", [["10:00", "10:30"]], { topicId: "p" }),
    bloco("b", [["10:00", "10:30"]], { topicId: "p" }),
    bloco("c", [["10:20", "11:00"]], { topicId: "q" }),
    bloco("d", [["11:00", "11:10"]]),
    bloco("cafe", [["10:00", "11:00"]], { topicId: "q", isBreak: true }),
  ];
  const t = tempoDosProjetos(blocos, DIA, DIA, ms("12:00"));

  test("duas tarefas do mesmo projeto não dobram o projeto", () => {
    assert.deepEqual(
      t.projetos.map((p) => [p.topicId, p.relogioMs / MIN, p.compartilhadoMs / MIN]),
      [["q", 40, 10], ["p", 30, 10], [null, 10, 0]]
    );
  });

  test("as faixas exclusivas mais a compartilhada fecham o relógio do dia", () => {
    const exclusivo = [...t.exclusivoMs.values()].reduce((s, v) => s + v, 0);
    assert.equal(t.compartilhadoMs, 10 * MIN);
    assert.equal(exclusivo + t.compartilhadoMs, wallClockMs(blocos, ms("12:00")));
  });
});

describe("registro incompleto ou estragado", () => {
  const FIM = ms("12:00");

  test("a mesma sessão repetida no bloco não vira simultaneidade", () => {
    const b = bloco("a", [["09:00", "09:30"], ["09:00", "09:30"]], { accumulatedMs: 30 * MIN });
    assert.equal(wallClockMs([b], FIM), 30 * MIN);
    assert.deepEqual(niveis([b], FIM), { 1: 30 });
  });

  test("tempo sem nenhuma referência fica à parte, sem horário inventado", () => {
    const t = tempoDoBloco(bloco("a", [], { accumulatedMs: 30 * MIN }), FIM);
    assert.deepEqual(t, { trechos: [], estimadoMs: 0, semHorarioMs: 30 * MIN });
  });

  test("“Já fiz” não rouba o tempo do que estava correndo na mesma hora", () => {
    const fiz = bloco("fiz", [], { plannedMinutes: 40, accumulatedMs: 40 * MIN, completedAt: hora("11:00") });
    const r = resumoDoDia([], [fiz, bloco("a", [["10:20", "11:00"]])], DIA, FIM);
    assert.deepEqual([r.relogioMs, r.semHorarioMs, r.concorrencia.length], [40 * MIN, 40 * MIN, 1]);
  });

  test("registrado hoje num bloco de ontem continua sendo de ontem", () => {
    const b = bloco("a", [], { date: "2026-12-22", accumulatedMs: 25 * MIN, completedAt: hora("09:00") });
    assert.equal(tempoDoPeriodo([b], DIA, DIA, FIM).semHorarioMs, 0);
    assert.equal(tempoDoPeriodo([b], "2026-12-22", "2026-12-22", FIM).semHorarioMs, 25 * MIN);
  });

  test("bloco antigo que parou num horário conhecido é reconstruído e marcado como estimado", () => {
    const t = tempoDoBloco(bloco("a", [], { accumulatedMs: 25 * MIN, parkedAt: hora("09:00") }), FIM);
    assert.deepEqual(t.trechos, [{ inicio: ms("08:35"), fim: ms("09:00") }]);
    assert.equal(t.estimadoMs, 25 * MIN);
  });

  test("início ilegível não contamina o total, nem ao carregar nem ao medir", () => {
    const ruim = bloco("a", [], { startedAt: "ontem", accumulatedMs: 5 * MIN });
    assert.equal(elapsedMs(ruim, FIM), 5 * MIN);
    assert.equal(migrateBoard({ topics: [], tasks: [], schedule: [ruim] }).schedule[0].startedAt, undefined);
  });

  test("sessão em outro fuso é comparada como instante, não como texto", () => {
    const b = migrateBoard({
      topics: [], tasks: [],
      schedule: [{ ...bloco("a", []), sessions: [{ start: "2026-12-23T09:00:00-03:00", end: "2026-12-23T12:30:00Z" }] }],
    }).schedule[0];
    assert.deepEqual(b.sessions, [{ start: "2026-12-23T12:00:00.000Z", end: "2026-12-23T12:30:00.000Z" }]);
  });

  test("corrigir o tempo pra menos corta o fim, que é onde esqueceram de parar", () => {
    const b = corrigirTempo(bloco("a", [["09:00", "09:20"], ["10:00", "13:00"]]), 40 * MIN);
    assert.deepEqual(b.sessions, [
      { start: hora("09:00"), end: hora("09:20") },
      { start: hora("10:00"), end: hora("10:20") },
    ]);
    assert.equal(wallClockMs([b], ms("14:00")), 40 * MIN);
  });
});

describe("intervalos sorteados contra uma conta independente", () => {
  /** Sorteio repetível: a mesma semente dá sempre os mesmos casos. */
  const sorteador = (semente: number) => () => {
    semente = (Math.imul(semente, 1664525) + 1013904223) >>> 0;
    return semente / 2 ** 32;
  };
  const BASE = ms("08:00");
  const JANELA = 6 * 60 * MIN;

  /** Blocos com trechos fora de ordem; cortes em minuto cheio criam encostados e aninhados. */
  function sortear(rnd: () => number) {
    const passo = rnd() < 0.5 ? 5 * MIN : 1;
    return Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, i) => {
      const cortes = [...new Set(Array.from({ length: 2 + 2 * Math.floor(rnd() * 4) }, () =>
        BASE + Math.floor((rnd() * JANELA) / passo) * passo))].sort((a, b) => a - b);
      const trechos: [number, number][] = [];
      for (let c = 0; c + 1 < cortes.length; c += 2) trechos.push([cortes[c], cortes[c + 1]]);
      return { id: `b${i}`, trechos: trechos.sort(() => rnd() - 0.5) };
    });
  }

  /** Percorre cada par de fronteiras vizinhas e pergunta quem estava ligado ali. */
  function referencia(blocos: { trechos: [number, number][] }[]) {
    const pontos = [...new Set(blocos.flatMap((b) => b.trechos.flat()))].sort((a, b) => a - b);
    const porNivel: Record<number, number> = {};
    pontos.slice(1).forEach((fim, i) => {
      const inicio = pontos[i];
      const n = blocos.filter((b) => b.trechos.some(([a, z]) => a <= inicio && z >= fim)).length;
      if (n) porNivel[n] = (porNivel[n] ?? 0) + fim - inicio;
    });
    return porNivel;
  }

  test("400 casos batem em milissegundos, por nível e no total", () => {
    const rnd = sorteador(20261223);
    for (let caso = 0; caso < 400; caso++) {
      const sorteados = sortear(rnd);
      const esperado = referencia(sorteados);
      const blocos = sorteados.map(({ id, trechos }): ScheduleBlock => ({
        id, date: DIA, title: id, plannedMinutes: 40, order: 0,
        accumulatedMs: trechos.reduce((s, [a, z]) => s + z - a, 0),
        sessions: trechos.map(([a, z]) => ({ start: new Date(a).toISOString(), end: new Date(z).toISOString() })),
      }));
      const fim = BASE + JANELA;
      const real = Object.fromEntries(tempoPorConcorrencia(blocos, fim).map((f) => [f.nivel, f.ms]));
      assert.deepEqual(real, esperado, `caso ${caso}`);
      assert.equal(wallClockMs(blocos, fim), Object.values(esperado).reduce((s, x) => s + x, 0), `caso ${caso}`);
      assert.equal(
        Object.entries(esperado).reduce((s, [n, x]) => s + Number(n) * x, 0),
        blocos.reduce((s, b) => s + elapsedMs(b, fim), 0),
        `caso ${caso}`
      );
    }
  });
});
