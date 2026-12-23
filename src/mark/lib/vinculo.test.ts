import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { abrirBanco, TESTE_DB_LIGADO } from "./servicos/teste-db.ts";
import { apagarDadosDaConta, usuarioDaConta } from "./vinculo.ts";

/**
 * Só em banco local: este teste cria administradores, e num banco com o dono de
 * verdade o vínculo pegaria a conta dele.
 */
const LOCAL = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");

describe("vínculo da conta do Tasks com os marcos", { skip: !TESTE_DB_LIGADO || !LOCAL }, () => {
  let db: PrismaClient;
  const contas: string[] = [];
  const conta = (dono: boolean) => {
    const id = `vinculo-${Math.random().toString(36).slice(2)}`;
    contas.push(id);
    return { id, email: `${id}@exemplo.com`, dono };
  };

  before(() => {
    db = abrirBanco();
  });
  after(async () => {
    for (const id of contas) await apagarDadosDaConta(db, id);
    await db.$disconnect();
  });

  it("dono usa o administrador que já existia; os outros começam vazios", async () => {
    await db.user.updateMany({ data: { admin: false } });
    const antigo = await db.user.create({
      data: { email: `teste-antigo-${Date.now()}@zxpmark.local`, nome: "Antigo", senhaHash: "x", admin: true },
    });
    try {
      // Mesmo com o e-mail antigo, quem não é dono não recebe o histórico.
      const c = { ...conta(false), email: antigo.email };
      assert.equal(await usuarioDaConta(db, c), c.id);
      // Virou dono depois de já ter entrado: passa a ver o histórico.
      assert.equal(await usuarioDaConta(db, { ...c, dono: true }), antigo.id);
      // Excluir um acesso nunca alcança o histórico do administrador.
      await apagarDadosDaConta(db, c.id);
      assert.equal(await db.user.count({ where: { id: antigo.id } }), 1);

      const segundo = await db.user.create({
        data: { email: `teste-outro-${Date.now()}@zxpmark.local`, nome: "Outro", senhaHash: "x", admin: true },
      });
      const d = conta(true);
      assert.equal(await usuarioDaConta(db, d), d.id, "na dúvida entre dois, não escolhe nenhum");
      await db.user.delete({ where: { id: segundo.id } });
    } finally {
      await db.user.delete({ where: { id: antigo.id } });
    }
  });

  it("duas abas abrindo juntas criam um usuário só", async () => {
    const c = conta(false);
    const ids = await Promise.all([usuarioDaConta(db, c), usuarioDaConta(db, c), usuarioDaConta(db, c)]);
    assert.equal(new Set(ids).size, 1);
  });

  it("excluir o acesso apaga os marcos daquela conta e só dela", async () => {
    const [a, b] = [conta(false), conta(false)];
    const [ida, idb] = [await usuarioDaConta(db, a), await usuarioDaConta(db, b)];
    await db.marco.create({ data: { userId: ida, titulo: "x", preset: "cigarro", inicio: new Date(), cicloInicio: new Date() } });
    await apagarDadosDaConta(db, a.id);
    assert.equal(await db.user.count({ where: { id: ida } }), 0);
    assert.equal(await db.marco.count({ where: { userId: ida } }), 0);
    assert.equal(await db.user.count({ where: { id: idb } }), 1);
  });
});
