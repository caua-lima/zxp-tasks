/** Regra do próprio Supabase — validar antes evita ida e volta ao servidor. */
export const SENHA_MINIMA = 6;

export interface Acesso {
  id: string;
  email: string;
  criadoEm: string;
  ultimoLogin: string | null;
  dono: boolean;
}

/**
 * Quem pode gerenciar acessos.
 *
 * Lê `app_metadata`, nunca `user_metadata`: o segundo o próprio usuário
 * altera pelo navegador, e bastaria isso pra qualquer conta virar dona.
 */
export function ehDono(
  usuario: { app_metadata?: Record<string, unknown> } | null | undefined
): boolean {
  return usuario?.app_metadata?.papel === "dono";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Validado<T> = { ok: true; dados: T } | { ok: false; erro: string };

function objeto(corpo: unknown): Record<string, unknown> {
  return corpo && typeof corpo === "object" && !Array.isArray(corpo)
    ? (corpo as Record<string, unknown>)
    : {};
}

const lerEmail = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const ERRO_EMAIL = "Esse e-mail não parece válido.";
const ERRO_SENHA = `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;

export function validarNovoAcesso(corpo: unknown): Validado<{ email: string; senha: string }> {
  const { email: bruto, senha } = objeto(corpo);
  const email = lerEmail(bruto);
  if (!EMAIL.test(email)) return { ok: false, erro: ERRO_EMAIL };
  if (typeof senha !== "string" || senha.length < SENHA_MINIMA) return { ok: false, erro: ERRO_SENHA };
  return { ok: true, dados: { email, senha } };
}

/** Campo ausente ou vazio = não mexe nele. */
export function validarEdicao(corpo: unknown): Validado<{ email?: string; senha?: string }> {
  const { email: bruto, senha } = objeto(corpo);
  const dados: { email?: string; senha?: string } = {};
  const email = lerEmail(bruto);
  if (email) {
    if (!EMAIL.test(email)) return { ok: false, erro: ERRO_EMAIL };
    dados.email = email;
  }
  if (typeof senha === "string" && senha) {
    if (senha.length < SENHA_MINIMA) return { ok: false, erro: ERRO_SENHA };
    dados.senha = senha;
  }
  if (!dados.email && !dados.senha) return { ok: false, erro: "Nada para alterar." };
  return { ok: true, dados };
}

export function lerId(corpo: unknown): string | null {
  const { id } = objeto(corpo);
  return typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}
