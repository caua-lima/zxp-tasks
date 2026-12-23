import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DESTINOS, lerTecla, LISTA_DE_ATALHOS, PREFIXO_VALE_MS, teclaDoDestino } from "./navegacao";

const LIVRE = { digitando: false, camadaAberta: false, prefixoMs: null, agoraMs: 1000 };
/** Aperta em sequência, 100 ms entre uma e outra. */
const apertar = (teclas: string[], ctx = {}) => {
  let r: ReturnType<typeof lerTecla> = { acao: null, prefixoMs: null };
  teclas.forEach((key, i) => {
    r = lerTecla({ key }, { ...LIVRE, ...ctx, prefixoMs: r.prefixoMs, agoraMs: 1000 + i * 100 });
  });
  return r.acao;
};

describe("atalhos", () => {
  test("G P abre Projetos, e G O continua valendo", () => {
    assert.deepEqual(apertar(["g", "p"]), { ir: "goals" });
    assert.deepEqual(apertar(["g", "o"]), { ir: "goals" });
  });

  test("todo atalho anunciado funciona, inclusive com Caps Lock", () => {
    for (const d of DESTINOS.filter((x) => x.teclas)) {
      assert.deepEqual(apertar(teclaDoDestino(d)!.split(" ")), { ir: d.view }, d.rotulo);
      assert.ok(LISTA_DE_ATALHOS.some((a) => a.descricao === `Ir para ${d.rotulo}`));
    }
    assert.equal(apertar(["N"]), "nova");
    assert.equal(apertar(["/"]), "buscar");
    assert.equal(apertar(["Shift", "?"]), "ajuda");
  });

  test("nenhuma tecla leva a dois lugares", () => {
    const todas = DESTINOS.flatMap((d) => d.teclas ?? []);
    assert.equal(new Set(todas).size, todas.length);
  });

  test("o G expira, e tecla desconhecida o cancela", () => {
    const tarde = lerTecla({ key: "h" }, { ...LIVRE, prefixoMs: 0, agoraMs: PREFIXO_VALE_MS + 1 });
    assert.equal(tarde.acao, null);
    assert.equal(apertar(["g", "x", "h"]), null);
  });

  test("não age digitando, montando acento ou com algo aberto por cima", () => {
    assert.equal(apertar(["n"], { digitando: true }), null);
    assert.equal(apertar(["n"], { camadaAberta: true }), null);
    assert.equal(lerTecla({ key: "n", isComposing: true }, LIVRE).acao, null);
    assert.equal(lerTecla({ key: "k", metaKey: true }, { ...LIVRE, camadaAberta: true }).acao, null);
  });

  test("Ctrl/Cmd+K busca até com o cursor num campo; outras combinações são do navegador", () => {
    assert.equal(lerTecla({ key: "k", ctrlKey: true }, { ...LIVRE, digitando: true }).acao, "buscar");
    assert.equal(lerTecla({ key: "n", metaKey: true }, LIVRE).acao, null);
  });
});
