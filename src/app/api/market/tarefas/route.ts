import { NextResponse } from "next/server";
import { exigirDono, falha } from "@/lib/dono-servidor";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Leva as tarefas do projeto espelhado até o ZXP Market e traz de volta como
 * ficou a lista lá.
 *
 * Existe pra o segredo da ponte nunca ir pro navegador. De QUEM são as tarefas
 * quem decide é o Market (`ZXP_PONTE_EMAIL` lá), não este pedido.
 */
export async function POST(request: Request) {
  const dono = await exigirDono(request);
  if (dono instanceof NextResponse) return dono;

  const base = process.env.ZXP_MARKET_URL?.replace(/\/+$/, "");
  const segredo = process.env.ZXP_PONTE_SEGREDO;
  if (!base || !segredo) return falha("Faltam ZXP_MARKET_URL e ZXP_PONTE_SEGREDO na Vercel do ZXP Tasks.", 501);

  let resposta: Response;
  try {
    resposta = await fetch(`${base}/api/ponte/tarefas`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${segredo}` },
      body: await request.text(),
      cache: "no-store",
      // Um redirecionamento levaria o segredo pra outro endereço.
      redirect: "error",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (e) {
    console.error("[ponte] market", e);
    return falha("O ZXP Market não respondeu. Tento de novo em instantes.", 502);
  }

  if (resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    return corpo ? NextResponse.json(corpo) : falha("O ZXP Market respondeu algo inesperado.", 502);
  }
  console.error("[ponte] market", resposta.status);
  if (resposta.status === 501) return falha("Falta configurar a união na Vercel do ZXP Market.", 501);
  if (resposta.status === 401) return falha("O segredo da união está diferente nos dois apps.", 502);
  if (resposta.status === 403) return falha("O e-mail da união não tem acesso ao ZXP Market.", 502);
  return falha("O ZXP Market recusou a sincronização.", 502);
}
