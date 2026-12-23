import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/mark/lib/db";

/**
 * Sessão dos marcos.
 *
 * O login do app é o do Supabase, que mora no navegador. Estas telas são
 * montadas no servidor e precisam saber quem é antes de responder — por isso
 * `/api/mark/sessao` troca o token do Supabase, já conferido, por este cookie.
 */
const COOKIE = "zxp_marcos";
const DIAS = 14;

function segredo(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET ausente ou curto demais.");
  return new TextEncoder().encode(s);
}

/** `conta` é o id no Supabase: a tela confere se ainda é quem está logado. */
export async function criarSessao(userId: string, conta: string) {
  const token = await new SignJWT({ sub: userId, conta })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${DIAS}d`)
    .sign(segredo());

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DIAS * 24 * 60 * 60,
  });
}

export async function encerrarSessao() {
  (await cookies()).delete(COOKIE);
}

async function lerCookie(): Promise<{ id: string; conta: string } | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, segredo());
    return typeof payload.sub === "string" && typeof payload.conta === "string"
      ? { id: payload.sub, conta: payload.conta }
      : null;
  } catch {
    return null;
  }
}

/** Id do usuário logado, ou null. */
export async function usuarioId(): Promise<string | null> {
  return (await lerCookie())?.id ?? null;
}

/** Para páginas: sem sessão, vai refazer a conexão em vez de quebrar. */
export async function exigirSessao(): Promise<string> {
  const id = await usuarioId();
  if (!id) redirect("/conectar");
  return id;
}

/**
 * Sessão de alguém **que ainda existe no banco**: o cookie sobrevive a um
 * acesso excluído, e quem decide se deixa entrar precisa desta aqui.
 */
export async function sessaoCompleta(): Promise<{ id: string; conta: string } | null> {
  const s = await lerCookie();
  if (!s) return null;
  const existe = await prisma.user.findUnique({ where: { id: s.id }, select: { id: true } });
  return existe ? s : null;
}

export async function sessaoValida(): Promise<string | null> {
  return (await sessaoCompleta())?.id ?? null;
}

/** Usuário logado completo, ou null. */
export async function usuarioAtual() {
  const id = await usuarioId();
  if (!id) return null;
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      nome: true,
      timezone: true,
      notifMarcos: true,
      notifResumoDiario: true,
      notifNoite: true,
      notifFoco: true,
      horaFoco: true,
      horaResumo: true,
      horaNoite: true,
    },
  });
}
