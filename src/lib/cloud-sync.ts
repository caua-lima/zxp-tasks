import { criarQuadroDaAba } from "./quadro-da-aba";
import { criarSincronia, Linha, TabelaDeQuadros, VersaoDaNuvem } from "./sincronia";
import { supabase } from "./supabase";

const TABLE = "boards";

function exigeSupabase() {
  if (!supabase) throw new Error("Supabase não está configurado.");
  return supabase;
}

const tabela: TabelaDeQuadros = {
  async ler(uid) {
    const { data, error } = await exigeSupabase()
      .from(TABLE)
      .select("data, updated_at")
      .eq("user_id", uid)
      .maybeSingle();
    if (error) throw error;
    return data as Linha | null;
  },
  async trocar(uid, linha, carimbo) {
    const { data, error } = await exigeSupabase()
      .from(TABLE)
      .update(linha)
      .eq("user_id", uid)
      .eq("updated_at", carimbo)
      .select("updated_at");
    if (error) throw error;
    return (data[0]?.updated_at as string | undefined) ?? null;
  },
  async criar(uid, linha) {
    const { data, error } = await exigeSupabase()
      .from(TABLE)
      .upsert({ user_id: uid, ...linha }, { onConflict: "user_id", ignoreDuplicates: true })
      .select("updated_at");
    if (error) throw error;
    return (data[0]?.updated_at as string | undefined) ?? null;
  },
};

/** O quadro e a base desta aba, e a conversa dela com a nuvem. */
export const aba = criarQuadroDaAba(Math.random().toString(36).slice(2));
export const sincronia = criarSincronia(tabela, aba);

/**
 * Lê o board da nuvem e fica ouvindo mudanças.
 *
 * `onChange` recebe `"empty"` quando o usuário ainda não tem linha na tabela
 * (conta nova, nunca sincronizou). Devolve a função que cancela a assinatura.
 *
 * O socket cai o tempo todo no celular, por isso quem chama também relê com
 * `sincronia.ler` ao voltar pro app.
 */
export function subscribeToCloudBoard(
  uid: string,
  onChange: (versao: VersaoDaNuvem | "empty") => void,
  onError: (error: unknown) => void
): () => void {
  if (!supabase) {
    onError(new Error("Supabase não está configurado."));
    return () => {};
  }

  const client = supabase;
  let cancelled = false;

  sincronia
    .ler(uid)
    .then((versao) => {
      if (!cancelled) onChange(versao ?? "empty");
    })
    .catch((erro) => {
      if (!cancelled) onError(erro);
    });

  const channel = client
    .channel(`boards:${uid}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: TABLE, filter: `user_id=eq.${uid}` },
      (payload) => {
        if (cancelled) return;
        const linha = payload.new as Partial<Linha> | null;
        if (!linha?.data || !linha.updated_at) return;
        const versao = sincronia.recebida(linha as Linha);
        if (versao) onChange(versao);
      }
    )
    .subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        onError(new Error(`Realtime: ${status}`));
      }
    });

  return () => {
    cancelled = true;
    sincronia.encerrar();
    client.removeChannel(channel);
  };
}
