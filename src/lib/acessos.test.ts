import { test } from "node:test";
import assert from "node:assert/strict";
import { ehDono, lerId, validarEdicao, validarNovoAcesso } from "./acessos";

test("dono sai só do app_metadata — o user_metadata a própria pessoa altera", () => {
  assert.equal(ehDono({ app_metadata: { papel: "dono" } }), true);
  assert.equal(ehDono({ app_metadata: {}, user_metadata: { papel: "dono" } } as never), false);
  assert.equal(ehDono(null), false);
});

test("novo acesso exige e-mail válido e senha mínima", () => {
  assert.deepEqual(validarNovoAcesso({ email: " Ana@X.com ", senha: "123456" }), {
    ok: true,
    dados: { email: "ana@x.com", senha: "123456" },
  });
  assert.equal(validarNovoAcesso({ email: "ana", senha: "123456" }).ok, false);
  assert.equal(validarNovoAcesso({ email: "ana@x.com", senha: "123" }).ok, false);
  assert.equal(validarNovoAcesso(null).ok, false);
});

test("edição só leva o que foi preenchido", () => {
  assert.deepEqual(validarEdicao({ email: "b@x.com", senha: "" }), {
    ok: true,
    dados: { email: "b@x.com" },
  });
  assert.deepEqual(validarEdicao({ senha: "abcdef" }), { ok: true, dados: { senha: "abcdef" } });
  assert.equal(validarEdicao({}).ok, false);
  assert.equal(validarEdicao({ senha: "abc" }).ok, false);
});

test("id precisa ter cara de UUID", () => {
  assert.equal(lerId({ id: "../admin" }), null);
  assert.equal(lerId([]), null);
  assert.ok(lerId({ id: "11111111-1111-4111-8111-111111111111" }));
});
