import type { PrismaClient } from "@prisma/client";

/**
 * Descobre de quem são os marcos da conta que logou no ZXP Tasks.
 *
 * Os dados vieram do ZXP Mark, que tinha login próprio. O dono do app usa a
 * conta de administrador que já existia lá; qualquer outra usa um registro com
 * o próprio id do Supabase, que nasce vazio. Casar por e-mail entregaria
 * histórico de saúde a quem apenas digitasse o e-mail certo.
 *
 * Nada fica gravado sobre a ligação: quem vira dono depois de já ter entrado
 * passa a ver o histórico na próxima vez, sem ajuste no banco.
 */
export async function usuarioDaConta(
  db: PrismaClient,
  conta: { id: string; email: string; dono: boolean }
): Promise<string> {
  if (conta.dono) {
    const admins = await db.user.findMany({ where: { admin: true }, select: { id: true }, take: 2 });
    if (admins.length === 1) return admins[0].id;
  }
  // `skipDuplicates`: duas abas abrindo juntas não podem derrubar uma à outra.
  await db.user.createMany({
    data: {
      id: conta.id,
      // O e-mail de verdade mora no Supabase; aqui a coluna só precisa ser única.
      email: `${conta.id}@tasks.local`,
      nome: conta.email.split("@")[0] || "Você",
      senhaHash: "",
    },
    skipDuplicates: true,
  });
  return conta.id;
}

/** Acesso excluído no Tasks leva junto os marcos daquela conta (em cascata). */
export async function apagarDadosDaConta(db: PrismaClient, contaId: string): Promise<void> {
  await db.user.deleteMany({ where: { id: contaId } });
}

export function marcosConfigurados(): boolean {
  return !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;
}
