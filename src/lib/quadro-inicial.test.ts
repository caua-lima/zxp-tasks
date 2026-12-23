import { test } from "node:test";
import assert from "node:assert/strict";
import { quadroLocalFicaDeFora } from "./quadro-inicial";

test("quadro da própria conta nunca é descartado, mesmo em conta que nasceu zerada", () => {
  assert.equal(quadroLocalFicaDeFora("a", "a", false), false);
  assert.equal(quadroLocalFicaDeFora("a", "a", true), false);
});

test("quadro de outra conta não entra na que acabou de logar", () => {
  assert.equal(quadroLocalFicaDeFora("antiga", "nova", false), true);
  assert.equal(quadroLocalFicaDeFora("antiga", "nova", true), true);
});

test("quadro sem dono entra na conta comum e fica fora da conta zerada", () => {
  assert.equal(quadroLocalFicaDeFora(null, "nova", false), false);
  assert.equal(quadroLocalFicaDeFora(null, "nova", true), true);
});
