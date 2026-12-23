import { supabase } from "./supabase";

/** Abre a sessão das telas de marcos pra conta logada. Lança com o motivo. */
export async function abrirSessaoDosMarcos(): Promise<void> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const r = await fetch("/api/mark/sessao", {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
  });
  if (r.ok) return;
  const { erro } = await r.json().catch(() => ({ erro: null }));
  throw new Error(erro ?? "Não consegui abrir seus marcos agora. Tente de novo.");
}

/** Ao sair: derruba a sessão e as páginas guardadas, que têm dado de saúde. */
export async function fecharSessaoDosMarcos(): Promise<void> {
  try {
    navigator.serviceWorker?.controller?.postMessage({ tipo: "limpar-paginas" });
    await fetch("/api/mark/sessao", { method: "DELETE" });
  } catch {
    // Sair da conta não pode travar por causa disso.
  }
}
