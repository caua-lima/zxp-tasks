import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  anoPadrao,
  anosDasMetas,
  metaConcluida,
  mudarMetaDoAno,
  novaMetaDoAno,
  numeroDaMeta,
  percentualDaMeta,
} from "./metas-do-ano";
import { sincronizarQuadros } from "./sync-merge";
import { mergeImportedData, validateBackup } from "./task-backup";
import { migrateBoard } from "./task-migrations";
import { Board, emptyBoard, MetaDoAno } from "./types";

const T = (n: number) => `2026-12-24T10:00:0${n}.000Z`;
const meta = (id: string, over: Partial<MetaDoAno> = {}): MetaDoAno => ({
  id, title: "Ler 4 livros", ano: 2027, alvo: 4, feito: 0, createdAt: T(0), updatedAt: T(0), ...over,
});
const quadro = (...metasDoAno: MetaDoAno[]): Board => ({ ...emptyBoard(), metasDoAno });

describe("meta do ano", () => {
  test("o número sai do texto; ano e horário não são quantidade", () => {
    const casos: [string, number | null][] = [
      ["Ler 4 livros", 4],
      ["Correr 10km", 10],
      ["Estudar 100 horas", 100],
      ["Juntar R$ 10.000", 10000],
      ["Juntar R$ 1.250.000,50 no ano", 1250000],
      ["Viajar em 2027", null],
      ["Em 2027, ler 12 livros", 12],
      ["Acordar às 6h", null],
      ["Acordar 6:30", null],
      ["Aprender inglês", null],
      ["Ler 0 livros", null],
      ["", null],
    ];
    for (const [texto, esperado] of casos) assert.equal(numeroDaMeta(texto, 2027), esperado, texto);
  });

  test("nasce zerada, e alvo inválido vira 1", () => {
    const m = novaMetaDoAno({ title: "  Ler 4 livros ", ano: 2027, alvo: 4 }, "a", T(1));
    assert.deepEqual([m.title, m.alvo, m.feito, metaConcluida(m)], ["Ler 4 livros", 4, 0, false]);
    assert.equal(novaMetaDoAno({ title: "x", ano: 2027, alvo: NaN }, "a", T(1)).alvo, 1);
  });

  test("somar chega ao fim, pode passar e nunca fica negativa", () => {
    const quase = meta("a", { feito: 3 });
    assert.equal(percentualDaMeta(quase), 75);
    const feita = mudarMetaDoAno(quase, { feito: 4 }, T(1));
    assert.equal(metaConcluida(feita), true);
    assert.equal(feita.updatedAt, T(1));
    assert.equal(percentualDaMeta(mudarMetaDoAno(feita, { feito: 6 }, T(2))), 100);
    assert.equal(mudarMetaDoAno(meta("a"), { feito: -1 }, T(1)).feito, 0);
    assert.equal(mudarMetaDoAno(quase, { title: "  " }, T(1)), quase);
  });

  test("no fim do ano abre no próximo; quem já tem meta no ano fica nele", () => {
    assert.equal(anoPadrao([], "2026-12-24"), 2027);
    assert.equal(anoPadrao([meta("a")], "2026-12-24"), 2027);
    assert.equal(anoPadrao([meta("a")], "2027-01-01"), 2027);
    // Dezembro de 2027: as de 2027 não podem sumir da tela antes de o ano acabar.
    assert.equal(anoPadrao([meta("a")], "2027-12-24"), 2027);
    assert.deepEqual(anosDasMetas([meta("a")], "2027-12-24"), [2027, 2028]);
    assert.deepEqual(anosDasMetas([], "2026-12-24"), [2027]);
    assert.deepEqual(anosDasMetas([meta("a")], "2028-02-01"), [2027, 2028]);
  });
});

describe("metas do ano entre aparelhos", () => {
  test("app antigo regrava o quadro sem a lista: as metas ficam", () => {
    const comMetas = quadro(meta("a", { feito: 2 }));
    const doAntigo = migrateBoard(emptyBoard());
    assert.equal("metasDoAno" in doAntigo, false);
    assert.deepEqual(sincronizarQuadros(comMetas, comMetas, doAntigo).metasDoAno, comMetas.metasDoAno);
    assert.deepEqual(sincronizarQuadros(doAntigo, doAntigo, comMetas).metasDoAno, comMetas.metasDoAno);
  });

  test("excluir num aparelho vale no outro", () => {
    const base = quadro(meta("a"), meta("b"));
    const ids = sincronizarQuadros(quadro(meta("a")), base, base).metasDoAno!.map((m) => m.id);
    assert.deepEqual(ids, ["a"]);
    assert.deepEqual(sincronizarQuadros(base, base, quadro()).metasDoAno, []);
  });

  test("somar num e renomear no outro: valem os dois; somar nos dois não inventa", () => {
    const base = quadro(meta("a"));
    const somou = quadro(meta("a", { feito: 1, updatedAt: T(1) }));
    const renomeou = quadro(meta("a", { title: "Ler 5 livros", alvo: 5, updatedAt: T(2) }));
    for (const [l, r] of [[somou, renomeou], [renomeou, somou]]) {
      const [m] = sincronizarQuadros(l, base, r).metasDoAno!;
      assert.deepEqual([m.title, m.alvo, m.feito], ["Ler 5 livros", 5, 1]);
    }
    const outro = quadro(meta("a", { feito: 2, updatedAt: T(3) }));
    assert.equal(sincronizarQuadros(somou, base, outro).metasDoAno![0].feito, 2);
  });
});

describe("metas do ano no backup", () => {
  test("vão e voltam, e mesclar não repete nem rebaixa", () => {
    const b = quadro(meta("a", { feito: 1 }), meta("b"));
    const json = JSON.stringify(b);
    assert.equal(validateBackup(json).metas, 2);
    assert.deepEqual(migrateBoard(JSON.parse(json)).metasDoAno, b.metasDoAno);
    const r = mergeImportedData(quadro(meta("a", { feito: 3 })), b);
    assert.deepEqual(r.board.metasDoAno!.map((m) => [m.id, m.feito]), [["a", 3], ["b", 0]]);
    assert.equal(r.report.metasAdded, 1);
  });

  test("registro estragado não derruba o quadro", () => {
    const lidas = migrateBoard({ ...emptyBoard(), metasDoAno: [null, { title: "x" }, { id: "c", title: "y", ano: 2027, alvo: -2, feito: "3" }] });
    assert.deepEqual(lidas.metasDoAno!.map((m) => [m.id, m.alvo, m.feito]), [["c", 1, 0]]);
  });
});
