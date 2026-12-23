import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { ehDono } from "@/lib/acessos";
import { criarSessao, encerrarSessao } from "@/mark/lib/auth";
import { prisma } from "@/mark/lib/db";
import { marcosConfigurados, usuarioDaConta } from "@/mark/lib/vinculo";

export const runtime = "nodejs";

const URL_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const CHAVE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Troca o login do Supabase pela sessão das telas de marcos. */
export async function POST(request: Request) {
  if (!URL_SUPABASE || !CHAVE_ANON || !marcosConfigurados()) {
    return NextResponse.json(
      { erro: "Os marcos ainda não foram configurados: faltam DATABASE_URL e AUTH_SECRET na Vercel." },
      { status: 501 }
    );
  }
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ erro: "Entre na sua conta de novo." }, { status: 401 });

  const { data } = await createClient(URL_SUPABASE, CHAVE_ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.getUser(token);
  if (!data.user) return NextResponse.json({ erro: "Entre na sua conta de novo." }, { status: 401 });

  try {
    const id = await usuarioDaConta(prisma, {
      id: data.user.id,
      email: data.user.email ?? "",
      dono: ehDono(data.user),
    });
    await criarSessao(id, data.user.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[marcos] sessão", e);
    return NextResponse.json({ erro: "Não consegui abrir seus marcos agora. Tente de novo." }, { status: 502 });
  }
}

export async function DELETE() {
  await encerrarSessao();
  return NextResponse.json({ ok: true });
}
