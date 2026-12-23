import { prisma } from "@/mark/lib/db";
import { exigirSessao } from "@/mark/lib/auth";
import { fusoDoUsuario } from "@/mark/lib/usuario";
import { textoLocal } from "@/mark/lib/datas";
import { carregarSono } from "@/mark/lib/servicos/sono";
import { resolverReferencia } from "@/mark/lib/servicos/progresso";
import { montarPainel } from "@/mark/lib/painel-progresso";
import { diasDesdeUltimoRegistro, duracaoMs, sugestaoDeHorarios } from "@/mark/lib/sono";
import { Sono, type RegistroSono } from "@/mark/components/Sono";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sono" };

export default async function PaginaSono() {
  const uid = await exigirSessao();
  const agora = Date.now();
  const fuso = await fusoDoUsuario(uid);

  const { historico, resumo } = await carregarSono(prisma, uid, fuso, agora);

  const registros: RegistroSono[] = historico.map((s) => ({
    id: s.id,
    dormiuTexto: textoLocal(s.dormiuEm, fuso),
    acordouTexto: textoLocal(s.acordouEm, fuso),
    duracaoMs: duracaoMs(s),
    qualidade: s.qualidade,
    nota: s.nota,
  }));

  const ref = await resolverReferencia(prisma, uid, "sono", uid, agora);
  const trilha = ref
    ? await montarPainel(prisma, uid, ref, {
        diasSemRegistro: diasDesdeUltimoRegistro(historico, fuso, agora),
      })
    : null;

  return (
    <Sono
      registros={registros}
      resumo={resumo}
      trilha={trilha}
      sugestao={sugestaoDeHorarios(fuso, agora)}
      fuso={fuso}
    />
  );
}
