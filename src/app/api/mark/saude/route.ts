import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/mark/lib/db";
import { provedorAtivo } from "@/mark/lib/ia/provedores";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Diagnóstico de deploy: diz o que está configurado e o que falta, sem
 * expor nenhum valor. Protegido pelo CRON_SECRET:
 *
 *   GET /api/saude?chave=<CRON_SECRET>
 */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  const chave = new URL(req.url).searchParams.get("chave");
  const auth = req.headers.get("authorization");

  if (!segredo || (chave !== segredo && auth !== `Bearer ${segredo}`)) {
    return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  }

  const definido = (v?: string) => Boolean(v && v.length > 8);

  let banco: { ok: boolean; detalhe: string; usuarios?: number; inscricoes?: number };

  const url = process.env.DATABASE_URL ?? "";
  let host = "(nao definida)";
  let usuarioBanco = "(nao definida)";
  let senhaImpressao = "(nao definida)";
  let parametros: string[] = [];

  try {
    const u = new URL(url);
    host = u.hostname;
    usuarioBanco = decodeURIComponent(u.username);
    parametros = [...u.searchParams.keys()];
    // Impressão digital da senha: permite comparar o que está aqui com o que
    // está na máquina de quem configurou, sem expor a senha em lugar nenhum.
    senhaImpressao = createHash("sha256")
      .update(decodeURIComponent(u.password))
      .digest("hex")
      .slice(0, 12);
  } catch {}

  const transporte = host.endsWith(".neon.tech") ? "WebSocket (adapter Neon)" : "TCP 5432";
  try {
    const [usuarios, inscricoes] = await Promise.all([
      prisma.user.count(),
      prisma.inscricao.count(),
    ]);
    banco = { ok: true, detalhe: "conectado", usuarios, inscricoes };
  } catch (e) {
    // Mensagem inteira: truncar aqui ja escondeu a causa de um erro real.
    banco = { ok: false, detalhe: (e as Error).message.replace(/\s+/g, " ").trim().slice(0, 700) };
  }

  const ambiente = {
    DATABASE_URL: definido(process.env.DATABASE_URL),
    AUTH_SECRET: definido(process.env.AUTH_SECRET),
    VAPID_PUBLIC_KEY: definido(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
    VAPID_PRIVATE_KEY: definido(process.env.VAPID_PRIVATE_KEY),
    VAPID_SUBJECT: definido(process.env.VAPID_SUBJECT),
    GROQ_API_KEY: definido(process.env.GROQ_API_KEY),
    GEMINI_API_KEY: definido(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    OPENROUTER_API_KEY: definido(process.env.OPENROUTER_API_KEY),
    ANTHROPIC_API_KEY: definido(process.env.ANTHROPIC_API_KEY),
    CRON_SECRET: definido(process.env.CRON_SECRET),
  };

  const OPCIONAIS = new Set(["GROQ_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY"]);
  const faltando = Object.entries(ambiente)
    .filter(([k, ok]) => !ok && !OPCIONAIS.has(k))
    .map(([k]) => k);

  const ia = provedorAtivo();

  return NextResponse.json({
    ok: banco.ok && faltando.length === 0,
    banco,
    conexao: {
      host,
      usuario: usuarioBanco,
      senhaImpressao,
      parametros,
      transporte,
      regiaoDaFuncao: process.env.VERCEL_REGION ?? "local",
    },
    // Responde "o redeploy aconteceu?" sem depender de olhar o painel.
    deploy: {
      ambiente: process.env.VERCEL_ENV ?? "local",
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
      mensagem: process.env.VERCEL_GIT_COMMIT_MESSAGE?.split("\n")[0]?.slice(0, 80) ?? null,
      id: process.env.VERCEL_DEPLOYMENT_ID ?? null,
    },
    ambiente,
    faltando,
    recursos: {
      notificacoes: ambiente.VAPID_PUBLIC_KEY && ambiente.VAPID_PRIVATE_KEY,
      chat: { motor: ia.id, rotulo: ia.rotulo, modelo: ia.modelo, gratuito: ia.gratuito },
      cron: ambiente.CRON_SECRET,
    },
    agora: new Date().toISOString(),
  });
}
