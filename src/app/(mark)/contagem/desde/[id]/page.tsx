import { notFound } from "next/navigation";
import { prisma } from "@/mark/lib/db";
import { exigirSessao } from "@/mark/lib/auth";
import { fusoDoUsuario } from "@/mark/lib/usuario";
import { textoLocal } from "@/mark/lib/datas";
import { obterAcompanhamento } from "@/mark/lib/servicos/acompanhamentos";
import { resolverReferencia } from "@/mark/lib/servicos/progresso";
import { montarPainel } from "@/mark/lib/painel-progresso";
import { DetalheAcompanhamento } from "@/mark/components/DetalheAcompanhamento";

export const dynamic = "force-dynamic";

export default async function PaginaAcompanhamento({ params }: { params: Promise<{ id: string }> }) {
  const uid = await exigirSessao();
  const { id } = await params;

  const a = await obterAcompanhamento(prisma, uid, id);
  if (!a) notFound();

  const agora = Date.now();
  const fuso = await fusoDoUsuario(uid);
  const ref = await resolverReferencia(prisma, uid, "acompanhamento", id, agora);
  if (!ref) notFound();
  const trilha = await montarPainel(prisma, uid, ref, { categoria: a.categoria });

  return (
    <DetalheAcompanhamento
      agora={agora}
      fuso={fuso}
      trilha={trilha}
      dados={{
        id: a.id,
        titulo: a.titulo,
        categoria: a.categoria,
        emoji: a.emoji,
        tom: a.tom,
        descricao: a.descricao,
        inicio: a.inicio.toISOString(),
        inicioTexto: textoLocal(a.inicio, fuso),
        arquivadoEm: a.arquivadoEm?.toISOString() ?? null,
      }}
    />
  );
}
