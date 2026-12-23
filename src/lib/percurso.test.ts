import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ARTE, Formato, fracaoDoDia, marcas, percorrer, Ponto, textoDoProgresso } from "./percurso";

const FORMATOS: Formato[] = ["ampla", "compacta"];
const comprimento = (p: Ponto[]) =>
  p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0);
const perto = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

describe("trilha do dia", () => {
  for (const f of FORMATOS) {
    const { largura, altura, rota } = ARTE[f];
    const pontoDaRota = ([x, y]: readonly [number, number]) => ({ x: x * largura, y: y * altura });

    test(`${f}: 0% fica na largada, 100% na bandeira`, () => {
      const inicio = pontoDaRota(rota[0]);
      const cume = pontoDaRota(rota[rota.length - 1]);
      for (const [fracao, alvo] of [[0, inicio], [1, cume]] as const) {
        const { atual } = percorrer(f, fracao);
        perto(atual.x, alvo.x);
        perto(atual.y, alvo.y);
      }
      perto(comprimento(percorrer(f, 0).vencido), 0);
      perto(comprimento(percorrer(f, 1).restante), 0);
    });

    test(`${f}: 40% é 2/5 do comprimento, e os dois traços se encontram no marcador`, () => {
      const inteiro = comprimento(percorrer(f, 1).vencido);
      for (const fracao of [0.1, 0.4, 0.5, 0.93]) {
        const p = percorrer(f, fracao);
        perto(comprimento(p.vencido), inteiro * fracao);
        perto(comprimento(p.restante), inteiro * (1 - fracao));
        assert.deepEqual(p.vencido.at(-1), p.atual);
        assert.deepEqual(p.restante[0], p.atual);
      }
    });

    test(`${f}: a segunda marca de cinco é onde o marcador para com 2 de 5`, () => {
      assert.deepEqual(marcas(f, 5)[1], percorrer(f, 2 / 5).atual);
      assert.equal(marcas(f, 5).length, 4);
      assert.equal(marcas(f, 24).length, 0);
    });
  }

  test("valor impossível não tira o marcador da rota", () => {
    for (const ruim of [NaN, -1, -Infinity]) assert.deepEqual(percorrer("ampla", ruim), percorrer("ampla", 0));
    assert.deepEqual(percorrer("ampla", 7), percorrer("ampla", 1));
  });

  test("dia vazio não é 0/0, 100% nem vitória", () => {
    assert.equal(fracaoDoDia({ feitos: 0, total: 0 }), null);
    assert.equal(textoDoProgresso({ feitos: 0, total: 0 }), "Nenhum bloco de trabalho");
    assert.equal(fracaoDoDia({ feitos: 1, total: 5 }), 0.2);
    assert.equal(textoDoProgresso({ feitos: 2, total: 5 }), "2 de 5 blocos concluídos");
    assert.equal(textoDoProgresso({ feitos: 5, total: 5 }), "Todos os blocos concluídos");
  });
});
