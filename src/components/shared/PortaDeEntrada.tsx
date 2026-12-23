"use client";

import { FormEvent, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { traduzErroAuth } from "@/lib/auth-errors";
import { Serra } from "../altitude/Serra";
import { ZxpMark } from "../ZxpMark";

/**
 * A porta de entrada do app: sem login, nada é mostrado.
 *
 * Antes o login era opcional — o app funcionava só com `localStorage`. Isso
 * criava dois problemas ao mesmo tempo, e eles eram o MESMO problema:
 *
 * 1. Quem abrisse o endereço entrava direto. Não via dados de ninguém (o RLS
 *    do banco cuida disso), mas usava o app como se fosse dono dele.
 * 2. Sem login não existe nuvem, e sem nuvem cada aparelho guarda o seu
 *    próprio quadro. Criar tarefa no PC e não achar no celular não era um
 *    defeito de sincronização: era a ausência dela.
 *
 * O quadro que já existia neste navegador não se perde: é unido ao da nuvem
 * no primeiro login, ou guardado como backup local se for de outra conta
 * (ver `quadro-inicial.ts`).
 */
export function PortaDeEntrada({ children }: { children: React.ReactNode }) {
  const { user, loading, syncAvailable } = useAuth();

  if (loading) {
    return (
      <Moldura>
        <p role="status" className="text-[15px] text-[var(--muted)]">Verificando sua sessão…</p>
      </Moldura>
    );
  }

  /**
   * Sem Supabase configurado o app não tem como autenticar ninguém. Deixar
   * passar seria abrir a porta justamente quando não há fechadura — melhor
   * dizer o que falta do que fingir que está tudo bem.
   */
  if (!syncAvailable) {
    return (
      <Moldura>
        <p className="text-sm font-medium text-[var(--foreground)]">
          Este ambiente está sem as chaves de sincronização.
        </p>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Faltam <code className="text-[var(--accent)]">NEXT_PUBLIC_SUPABASE_URL</code> e{" "}
          <code className="text-[var(--accent)]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>. Sem
          elas não há como verificar quem está entrando.
        </p>
      </Moldura>
    );
  }

  if (!user) return <TelaDeLogin />;

  return <>{children}</>;
}

/** A serra ocupa a própria área; os campos ficam em fundo liso, sempre legíveis. */
function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh w-full grid-rows-[clamp(120px,24dvh,220px)_1fr] bg-[var(--background)] lg:grid-cols-[1.15fr_1fr] lg:grid-rows-1">
      <div aria-hidden="true" className="relative border-b border-[var(--border)] lg:border-b-0 lg:border-r">
        <div className="absolute inset-0 lg:hidden">
          <Serra versao="compacta" />
        </div>
        <div className="absolute inset-0 hidden lg:block">
          <Serra versao="ampla" />
        </div>
      </div>
      <main className="flex justify-center p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:items-center">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-3">
            <ZxpMark size={44} />
            <div>
              <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold leading-tight text-[var(--foreground)]">
                ZXP Tasks
              </h1>
              <p className="text-sm text-[var(--muted)]">Seu dia, um bloco de cada vez.</p>
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

const botao = "botao botao-primario w-full";

/** Regra do próprio Supabase — validar aqui evita ida e volta ao servidor. */
const SENHA_MINIMA = 6;

function Erro({ children }: { children: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm text-[var(--danger)]">
      {children}
    </p>
  );
}

/**
 * Entrar ou criar acesso.
 *
 * A aba de criar não abre o app pra qualquer um por si só: quem decide se
 * cadastro novo é aceito é o Supabase (Authentication → Sign In / Providers →
 * Allow new users to sign up). Criados os acessos necessários, é lá que se
 * tranca. E cada conta só enxerga o próprio quadro (RLS).
 */
function TelaDeLogin() {
  const [aba, setAba] = useState<"entrar" | "criar">("entrar");

  return (
    <Moldura>
      <div role="group" aria-label="Entrar ou criar acesso" className="mb-5 grid grid-cols-2 gap-1.5">
        {(["entrar", "criar"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setAba(k)}
            aria-pressed={aba === k}
            className="botao"
          >
            {k === "entrar" ? "Entrar" : "Criar acesso"}
          </button>
        ))}
      </div>

      {aba === "entrar" ? <FormEntrar /> : <FormCriar />}

      <p className="mt-5 text-sm text-[var(--muted)]">
        {aba === "entrar"
          ? "Seus dados ficam na sua conta e acompanham você em qualquer aparelho."
          : "O acesso novo começa vazio, sem as tarefas de outra conta."}
      </p>
    </Moldura>
  );
}

function FormEntrar() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      await login(email, senha);
    } catch (falha) {
      setErro(traduzErroAuth(falha));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={entrar} className="space-y-4">
      <div>
        <label htmlFor="porta-email" className="rotulo">
          E-mail
        </label>
        <input
          id="porta-email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="campo"
        />
      </div>
      <div>
        <label htmlFor="porta-senha" className="rotulo">
          Senha
        </label>
        <input
          id="porta-senha"
          type="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          className="campo"
        />
      </div>
      <Erro>{erro}</Erro>
      <button type="submit" disabled={enviando || !email.trim() || !senha} className={botao}>
        {enviando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}

function FormCriar() {
  const { signUp } = useAuth();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aguardandoCodigo, setAguardandoCodigo] = useState(false);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (senha.length < SENHA_MINIMA) {
      setErro(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`);
      return;
    }
    if (senha !== repetir) {
      setErro("As duas senhas não são iguais.");
      return;
    }
    setEnviando(true);
    try {
      // Sem confirmação ligada no Supabase já volta logado, e esta tela some.
      const { precisaConfirmarEmail } = await signUp(email, senha);
      setAguardandoCodigo(precisaConfirmarEmail);
    } catch (falha) {
      setErro(traduzErroAuth(falha));
    } finally {
      setEnviando(false);
    }
  }

  if (aguardandoCodigo) {
    return <FormCodigo email={email.trim()} onVoltar={() => setAguardandoCodigo(false)} />;
  }

  return (
    <form onSubmit={criar} className="space-y-4">
      <div>
        <label htmlFor="criar-email" className="rotulo">
          E-mail
        </label>
        <input
          id="criar-email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="campo"
        />
      </div>
      <div>
        <label htmlFor="criar-senha" className="rotulo">
          Senha (mínimo {SENHA_MINIMA} caracteres)
        </label>
        <input
          id="criar-senha"
          type="password"
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          className="campo"
        />
      </div>
      <div>
        <label htmlFor="criar-repetir" className="rotulo">
          Repita a senha
        </label>
        <input
          id="criar-repetir"
          type="password"
          autoComplete="new-password"
          value={repetir}
          onChange={(e) => setRepetir(e.target.value)}
          className="campo"
        />
      </div>
      <Erro>{erro}</Erro>
      <button
        type="submit"
        disabled={enviando || !email.trim() || !senha || !repetir}
        className={botao}
      >
        {enviando ? "Criando…" : "Criar acesso"}
      </button>
    </form>
  );
}

function FormCodigo({ email, onVoltar }: { email: string; onVoltar: () => void }) {
  const { confirmarCodigo, reenviarCodigo } = useAuth();
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function executar(acao: () => Promise<void>) {
    setErro("");
    setAviso("");
    setEnviando(true);
    try {
      await acao();
    } catch (falha) {
      setErro(traduzErroAuth(falha));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void executar(() => confirmarCodigo(email, codigo));
      }}
      className="space-y-4"
    >
      <p className="text-[15px] text-[var(--muted)]">
        Enviamos um e-mail para <span className="break-all text-[var(--foreground)]">{email}</span>. Digite o
        código, ou clique no link se ele vier no lugar. Olhe também o spam.
      </p>
      <div>
        <label htmlFor="criar-codigo" className="rotulo">
          Código de verificação
        </label>
        <input
          id="criar-codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={10}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
          className="campo text-center text-xl tabular-nums tracking-[0.3em]"
        />
      </div>
      <Erro>{erro}</Erro>
      {aviso && (
        <p role="status" className="text-sm text-[var(--success)]">
          {aviso}
        </p>
      )}
      <button type="submit" disabled={enviando || codigo.length < 6} className={botao}>
        {enviando ? "Aguarde…" : "Confirmar e entrar"}
      </button>
      <div className="flex justify-between">
        <button
          type="button"
          onClick={onVoltar}
          className="botao"
        >
          Voltar
        </button>
        <button
          type="button"
          disabled={enviando}
          onClick={() =>
            void executar(async () => {
              await reenviarCodigo(email);
              setAviso("Código reenviado.");
            })
          }
          className="botao"
        >
          Reenviar código
        </button>
      </div>
    </form>
  );
}
