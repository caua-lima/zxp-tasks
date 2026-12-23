import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FUNDO, MARCA_AZUL } from "./marca";
import { PRIORITY_COLOR } from "./priority";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
/** Valor do token no `:root` (ou nos aliases de Marcos), seguindo `var()`. */
function cor(token: string): string {
  const valor = css.match(new RegExp(`--${token}:\\s*([^;]+);`))?.[1].trim();
  assert.ok(valor, `token --${token} não existe`);
  const alias = valor.match(/^var\(--([\w-]+)\)$/)?.[1];
  return alias ? cor(alias) : valor;
}
const luz = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const confere = (nome: string, frente: string, fundo: string, minimo: number) => {
  const c = contraste(frente, fundo);
  assert.ok(c >= minimo, `${nome}: ${c.toFixed(2)}, precisa de ${minimo}`);
};
const SUPERFICIES = ["background", "sidebar", "surface", "surface2", "surface3"];

describe("contraste do tema", () => {
  test("todo texto é lido em qualquer superfície (4,5:1)", () => {
    const textos = [
      "foreground", "muted", "accent", "gelo", "success", "warning", "danger", "planning",
      "color-tinta", "color-suave", "color-apagado", "color-fantasma", "color-perigo", "color-info",
    ];
    for (const t of textos) for (const f of SUPERFICIES) confere(`${t} em ${f}`, cor(t), cor(f), 4.5);
  });

  test("texto dentro de botão preenchido (4,5:1)", () => {
    confere("ação", cor("accent-ink"), cor("accent"), 4.5);
    confere("ação com o mouse em cima", cor("accent-ink"), cor("accent-dark"), 4.5);
    confere("exclusão", cor("danger-ink"), cor("danger"), 4.5);
  });

  test("contorno de campo e símbolo da marca se destacam do fundo (3:1)", () => {
    for (const f of ["background", "sidebar", "surface", "surface2"]) {
      confere(`borda-forte em ${f}`, cor("borda-forte"), cor(f), 3);
      confere(`marca em ${f}`, cor("marca"), cor(f), 3);
    }
  });

  test("prioridade é legível e não usa a cor de ação", () => {
    for (const [p, c] of Object.entries(PRIORITY_COLOR)) {
      for (const f of SUPERFICIES) confere(`prioridade ${p} em ${f}`, c, cor(f), 4.5);
      assert.notEqual(c.toLowerCase(), cor("accent"));
    }
  });

  test("as cópias em TypeScript acompanham o CSS", () => {
    assert.equal(FUNDO.toLowerCase(), cor("background"));
    assert.equal(MARCA_AZUL.toLowerCase(), cor("marca"));
  });
});
