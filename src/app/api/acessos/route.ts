import { NextResponse } from "next/server";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { Acesso, ehDono, lerId, validarEdicao, validarNovoAcesso } from "@/lib/acessos";
import { COMECAR_ZERADO } from "@/lib/quadro-inicial";
import { prisma } from "@/mark/lib/db";
import { apagarDadosDaConta, marcosConfigurados } from "@/mark/lib/vinculo";

/**
 * Gerenciar acessos: listar, criar, editar e excluir contas.
 *
 * Mexer na conta de OUTRA pessoa exige a chave `service_role`, que ignora o
 * RLS — por isso ela só é usada depois de o Supabase confirmar, com o token de
 * quem chama, que é o dono. Esconder a tela no menu não protege nada: quem
 * protege é o `exigirDono` no começo de cada método.
 */

const URL_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const CHAVE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const CHAVE_SERVICO = process.env.SUPABASE_SERVICE_ROLE_KEY;

const SEM_SESSAO = { auth: { persistSession: false, autoRefreshToken: false } };

const falha = (erro: string, status: number) => NextResponse.json({ erro }, { status });

async function exigirDono(
  request: Request
): Promise<{ admin: SupabaseClient; meuId: string } | NextResponse> {
  if (!URL_SUPABASE || !CHAVE_ANON) return falha("Supabase não configurado.", 501);

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return falha("Entre na sua conta de novo.", 401);

  // `getUser` pergunta ao Supabase agora, em vez de confiar no que está escrito
  // no token: quem deixou de ser dono perde o acesso na hora.
  const { data } = await createClient(URL_SUPABASE, CHAVE_ANON, SEM_SESSAO).auth.getUser(token);
  if (!data.user) return falha("Entre na sua conta de novo.", 401);
  if (!ehDono(data.user)) return falha("Só o dono gerencia acessos.", 403);

  if (!CHAVE_SERVICO) return falha("Falta SUPABASE_SERVICE_ROLE_KEY na Vercel.", 501);
  return { admin: createClient(URL_SUPABASE, CHAVE_SERVICO, SEM_SESSAO), meuId: data.user.id };
}

const lerCorpo = (request: Request): Promise<unknown> => request.json().catch(() => null);

export async function GET(request: Request) {
  const acesso = await exigirDono(request);
  if (acesso instanceof NextResponse) return acesso;

  const { data, error } = await acesso.admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) return falha(error.message, 502);

  const acessos: Acesso[] = data.users.map((u) => ({
    id: u.id,
    email: u.email ?? "",
    criadoEm: u.created_at,
    ultimoLogin: u.last_sign_in_at ?? null,
    dono: ehDono(u),
  }));
  return NextResponse.json({ acessos });
}

export async function POST(request: Request) {
  const acesso = await exigirDono(request);
  if (acesso instanceof NextResponse) return acesso;

  const novo = validarNovoAcesso(await lerCorpo(request));
  if (!novo.ok) return falha(novo.erro, 400);

  const { error } = await acesso.admin.auth.admin.createUser({
    email: novo.dados.email,
    password: novo.dados.senha,
    // Quem cria é o dono: não faz sentido esperar código por e-mail.
    email_confirm: true,
    user_metadata: { [COMECAR_ZERADO]: true },
  });
  if (error) return falha(error.message, 400);
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function PATCH(request: Request) {
  const acesso = await exigirDono(request);
  if (acesso instanceof NextResponse) return acesso;

  const corpo = await lerCorpo(request);
  const id = lerId(corpo);
  if (!id) return falha("Acesso inválido.", 400);
  const edicao = validarEdicao(corpo);
  if (!edicao.ok) return falha(edicao.erro, 400);

  const { email, senha } = edicao.dados;
  const { error } = await acesso.admin.auth.admin.updateUserById(id, {
    ...(email ? { email, email_confirm: true } : {}),
    ...(senha ? { password: senha } : {}),
  });
  if (error) return falha(error.message, 400);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const acesso = await exigirDono(request);
  if (acesso instanceof NextResponse) return acesso;

  const id = lerId(await lerCorpo(request));
  if (!id) return falha("Acesso inválido.", 400);
  // Excluir a si mesmo trancaria o dono pra fora e levaria o quadro junto.
  if (id === acesso.meuId) return falha("Você não pode excluir o próprio acesso.", 400);

  // Marcos primeiro: se falhar, a conta continua e dá pra tentar de novo. Na
  // ordem inversa sobraria histórico de saúde sem dono e sem como apagar.
  if (marcosConfigurados()) {
    try {
      await apagarDadosDaConta(prisma, id);
    } catch (e) {
      console.error("[acessos] marcos", e);
      return falha("Não consegui apagar os marcos dessa conta. Tente de novo.", 502);
    }
  }

  const { error } = await acesso.admin.auth.admin.deleteUser(id);
  if (error) return falha(error.message, 400);
  return NextResponse.json({ ok: true });
}
