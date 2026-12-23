import { redirect } from "next/navigation";
import { CascaMarcos } from "@/components/marcos/CascaMarcos";
import { sessaoCompleta } from "@/mark/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Marcos — ZXP Tasks", template: "%s — ZXP Tasks" } };

export default async function LayoutMarcos({ children }: { children: React.ReactNode }) {
  const sessao = await sessaoCompleta();
  if (!sessao) redirect("/conectar");
  return <CascaMarcos conta={sessao.conta}>{children}</CascaMarcos>;
}
