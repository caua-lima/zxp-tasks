import { prisma } from "@/mark/lib/db";
import { comSessao, resposta } from "@/mark/lib/api-saude";
import { removerEfeito } from "@/mark/lib/servicos/tratamento";

export const runtime = "nodejs";

export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return comSessao(async ({ uid }) => {
    const { id } = await ctx.params;
    return resposta(await removerEfeito(prisma, uid, id), () => ({}));
  });
}
