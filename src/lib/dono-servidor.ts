import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { ehDono } from "./acessos";

const SEM_SESSAO = { auth: { persistSession: false, autoRefreshToken: false } };

export const falha = (erro: string, status: number) => NextResponse.json({ erro }, { status });

/**
 * Confirma, no servidor, que quem chamou é o dono do app.
 *
 * Esconder a tela no menu não protege nada: quem protege é isto, no começo de
 * cada rota que só o dono usa.
 */
export async function exigirDono(request: Request): Promise<{ meuId: string } | NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return falha("Supabase não configurado.", 501);

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return falha("Entre na sua conta de novo.", 401);

  // `getUser` pergunta ao Supabase agora, em vez de confiar no que está escrito
  // no token: quem deixou de ser dono perde o acesso na hora.
  const { data } = await createClient(url, anon, SEM_SESSAO).auth.getUser(token);
  if (!data.user) return falha("Entre na sua conta de novo.", 401);
  if (!ehDono(data.user)) return falha("Só o dono pode fazer isso.", 403);
  return { meuId: data.user.id };
}
