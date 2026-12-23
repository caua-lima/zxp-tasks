"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { desativarPushDesteAparelho } from "@/lib/push";
import { fecharSessaoDosMarcos } from "@/lib/marcos-sessao";
import { ehDono } from "@/lib/acessos";
import { COMECAR_ZERADO } from "@/lib/quadro-inicial";

/**
 * Resultado do cadastro. `precisaConfirmarEmail` é true quando o Supabase
 * criou a conta mas não devolveu sessão — significa que a opção "Confirm
 * email" está ligada e a conta só funciona depois de clicar no link. Sem
 * distinguir isso, o cadastro pareceria ter falhado silenciosamente.
 */
export interface SignUpResult {
  precisaConfirmarEmail: boolean;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  /** Sincronização exige Supabase configurado (ver .env.local.example). */
  syncAvailable: boolean;
  login: (email: string, senha: string) => Promise<void>;
  signUp: (email: string, senha: string) => Promise<SignUpResult>;
  /** Confirma o cadastro com o código que chegou no e-mail — já entra logado. */
  confirmarCodigo: (email: string, codigo: string) => Promise<void>;
  reenviarCodigo: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  updateEmail: (novoEmail: string) => Promise<void>;
  updatePassword: (novaSenha: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * O login guardado no aparelho é uma foto de quando a pessoa entrou. Virar dono
 * (`supabase/dono.sql`) depois disso não aparecia no menu até sair e entrar de
 * novo. Só renova a sessão quando o papel de fato mudou.
 */
async function atualizarSePapelMudou(guardado: User | null) {
  if (!supabase || !guardado) return;
  try {
    const { data } = await supabase.auth.getUser();
    if (data.user && ehDono(data.user) !== ehDono(guardado)) await supabase.auth.refreshSession();
  } catch {
    // Sem rede: segue com o que já sabia.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(supabaseConfigured);

  useEffect(() => {
    if (!supabase) return;

    /**
     * Sessão já existente (voltou ao app depois de ter logado antes).
     *
     * O `catch` e o prazo não são zelo excessivo: agora que a tela inteira
     * espera por isto, uma falha de rede ou um servidor sem resposta
     * deixaria a pessoa presa no "verificando sua sessão" pra sempre — sem
     * erro, sem botão, sem saída. Falhar aqui significa "não consegui provar
     * quem é você", e a resposta certa pra isso é mostrar o login.
     */
    let respondeu = false;
    const prazo = setTimeout(() => {
      if (!respondeu) setLoading(false);
    }, 8000);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        respondeu = true;
        setUser(data.session?.user ?? null);
        void atualizarSePapelMudou(data.session?.user ?? null);
      })
      .catch(() => {
        respondeu = true;
      })
      .finally(() => {
        clearTimeout(prazo);
        setLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    // App aberto há horas (ou instalado no celular) não recarrega sozinho: virou
    // dono enquanto isso, a aba precisa aparecer ao voltar pra ele.
    let conferidoEm = Date.now();
    const client = supabase;
    async function conferirAoVoltar() {
      if (document.visibilityState !== "visible" || Date.now() - conferidoEm < 30_000) return;
      conferidoEm = Date.now();
      const { data } = await client.auth.getSession();
      await atualizarSePapelMudou(data.session?.user ?? null);
    }
    document.addEventListener("visibilitychange", conferirAoVoltar);
    window.addEventListener("focus", conferirAoVoltar);

    return () => {
      clearTimeout(prazo);
      subscription.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", conferirAoVoltar);
      window.removeEventListener("focus", conferirAoVoltar);
    };
  }, []);

  function exigeSupabase() {
    if (!supabase) throw new Error("Sincronização não está configurada neste app.");
    return supabase;
  }

  async function login(email: string, senha: string) {
    const client = exigeSupabase();
    const { error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });
    if (error) throw error;
  }

  async function signUp(email: string, senha: string): Promise<SignUpResult> {
    const client = exigeSupabase();
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password: senha,
      options: {
        emailRedirectTo: window.location.origin,
        // Fica na conta, não no aparelho: o celular que entrar depois também
        // precisa saber que o quadro antigo dele não vai junto.
        data: { [COMECAR_ZERADO]: true },
      },
    });
    if (error) throw error;
    // Com a confirmação ligada, o Supabase não acusa e-mail repetido: devolve
    // um usuário sem identidades e não manda código nenhum. Sem isto a pessoa
    // ficaria esperando um e-mail que nunca vem.
    if (!data.session && data.user?.identities?.length === 0) {
      throw new Error("User already registered");
    }
    return { precisaConfirmarEmail: !data.session };
  }

  async function confirmarCodigo(email: string, codigo: string) {
    const client = exigeSupabase();
    const { error } = await client.auth.verifyOtp({
      email: email.trim(),
      token: codigo.trim(),
      type: "email",
    });
    if (error) throw error;
  }

  async function reenviarCodigo(email: string) {
    const client = exigeSupabase();
    const { error } = await client.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  async function logout() {
    if (!supabase) return;
    // Enquanto ainda autenticado: apagar a própria inscrição de push
    // depende disso — depois do signOut, o RLS não deixaria mais.
    await desativarPushDesteAparelho();
    await fecharSessaoDosMarcos();
    await supabase.auth.signOut();
  }

  async function updateEmail(novoEmail: string) {
    const client = exigeSupabase();
    const { error } = await client.auth.updateUser({ email: novoEmail.trim() });
    if (error) throw error;
  }

  async function updatePassword(novaSenha: string) {
    const client = exigeSupabase();
    const { error } = await client.auth.updateUser({ password: novaSenha });
    if (error) throw error;
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        syncAvailable: supabaseConfigured,
        login,
        signUp,
        confirmarCodigo,
        reenviarCodigo,
        logout,
        updateEmail,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
