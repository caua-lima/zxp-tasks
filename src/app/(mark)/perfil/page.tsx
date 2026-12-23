import { redirect } from "next/navigation";
import { usuarioAtual } from "@/mark/lib/auth";
import { Perfil } from "@/mark/components/Perfil";
import { provedorAtivo } from "@/mark/lib/ia/provedores";
import { prisma } from "@/mark/lib/db";
import { lerPreferenciaSaude } from "@/mark/lib/servicos/preferencias";

export const dynamic = "force-dynamic";
export const metadata = { title: "Avisos" };

export default async function PaginaPerfil() {
  const u = await usuarioAtual();
  if (!u) redirect("/conectar");

  const ia = provedorAtivo();
  const saude = await lerPreferenciaSaude(prisma, u.id);

  return (
    <Perfil
      motor={{ id: ia.id, rotulo: ia.rotulo, modelo: ia.modelo, gratuito: ia.gratuito }}
      assistenteUsaSaude={saude.assistenteUsaSaude}
      inicial={{
        nome: u.nome,
        timezone: u.timezone,
        notifMarcos: u.notifMarcos,
        notifResumoDiario: u.notifResumoDiario,
        notifNoite: u.notifNoite,
        notifFoco: u.notifFoco,
        horaFoco: u.horaFoco,
        horaResumo: u.horaResumo,
        horaNoite: u.horaNoite,
      }}
    />
  );
}
