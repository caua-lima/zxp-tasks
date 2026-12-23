"use client";

import { FormEvent, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useApp } from "@/context/AppContext";
import { traduzErroAuth } from "@/lib/auth-errors";
import { Modal } from "./Modal";
import { useToast } from "./Toast";
import { Icone } from "../ui/Icone";

const SYNC: Record<string, { texto: string; cor: string }> = {
  offline: { texto: "Sem sincronização", cor: "var(--muted)" },
  syncing: { texto: "Sincronizando", cor: "var(--warning)" },
  synced: { texto: "Sincronizado", cor: "var(--success)" },
  error: { texto: "Erro ao sincronizar", cor: "var(--danger)" },
};

/** Regra do próprio Supabase — validar aqui evita ida e volta ao servidor. */
const SENHA_MINIMA = 6;

function Aviso({ tipo, children }: { tipo: "erro" | "ok"; children: string }) {
  if (!children) return null;
  const erro = tipo === "erro";
  return (
    <p role={erro ? "alert" : "status"} className={`text-sm ${erro ? "text-[var(--danger)]" : "text-[var(--success)]"}`}>
      {children}
    </p>
  );
}

function ContaLogada({ onClose }: { onClose: () => void }) {
  const { user, logout, updateEmail, updatePassword } = useAuth();
  const { syncStatus, lastSyncedAt } = useApp();
  const { showToast } = useToast();

  const [editando, setEditando] = useState<"nada" | "email" | "senha">("nada");
  const [novoEmail, setNovoEmail] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);

  function limpar() {
    setErro("");
    setAviso("");
    setNovoEmail("");
    setNovaSenha("");
    setRepetir("");
  }

  async function salvarEmail(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setAviso("");
    setEnviando(true);
    try {
      await updateEmail(novoEmail);
      // Com "Secure email change" ligado (padrão do Supabase), a troca só
      // vale depois de confirmar nos DOIS endereços — dizer isso evita a
      // impressão de que não funcionou.
      setAviso(
        "Pedido enviado. Confirme pelos links que chegaram no e-mail antigo e no novo. A troca só vale depois disso."
      );
      setNovoEmail("");
    } catch (e) {
      setErro(traduzErroAuth(e));
    } finally {
      setEnviando(false);
    }
  }

  async function salvarSenha(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setAviso("");
    if (novaSenha !== repetir) {
      setErro("As duas senhas não são iguais.");
      return;
    }
    if (novaSenha.length < SENHA_MINIMA) {
      setErro(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`);
      return;
    }
    setEnviando(true);
    try {
      await updatePassword(novaSenha);
      showToast("Senha alterada.");
      setEditando("nada");
      limpar();
    } catch (e) {
      setErro(traduzErroAuth(e));
    } finally {
      setEnviando(false);
    }
  }

  const abrir = (qual: "nada" | "email" | "senha") => {
    limpar();
    setEditando(qual);
  };
  const acoes = (
    <div className="flex gap-2">
      <button type="submit" disabled={enviando} className="botao botao-primario">
        {enviando ? "Salvando…" : "Salvar"}
      </button>
      <button type="button" onClick={() => abrir("nada")} className="botao">
        {aviso ? "Fechar" : "Cancelar"}
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Icone nome="conta" tamanho={28} className="text-[var(--gelo)]" />
        <div className="min-w-0">
          <p className="break-all text-[15px] font-medium text-[var(--foreground)]">{user?.email}</p>
          <p className="mt-0.5 flex items-center gap-2 text-sm tabular-nums text-[var(--muted)]">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: SYNC[syncStatus].cor }}
            />
            {SYNC[syncStatus].texto}
            {syncStatus === "synced" &&
              lastSyncedAt &&
              ` às ${new Date(lastSyncedAt).toLocaleTimeString("pt-BR", { timeStyle: "short" })}`}
          </p>
        </div>
      </div>

      {editando === "nada" && (
        <>
          <p className="text-sm text-[var(--muted)]">
            Suas tarefas acompanham você em qualquer aparelho com esta conta, e o app continua funcionando sem internet.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => abrir("email")} className="botao">
              Trocar e-mail
            </button>
            <button type="button" onClick={() => abrir("senha")} className="botao">
              Trocar senha
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                onClose();
              }}
              className="botao"
            >
              Sair
            </button>
          </div>
        </>
      )}

      {editando === "email" && (
        <form onSubmit={salvarEmail} className="space-y-4">
          <div>
            <label htmlFor="novo-email" className="rotulo">
              Novo e-mail
            </label>
            <input
              id="novo-email"
              type="email"
              required
              autoFocus
              autoComplete="email"
              value={novoEmail}
              onChange={(e) => setNovoEmail(e.target.value)}
              className="campo"
            />
          </div>
          <Aviso tipo="erro">{erro}</Aviso>
          <Aviso tipo="ok">{aviso}</Aviso>
          {acoes}
        </form>
      )}

      {editando === "senha" && (
        <form onSubmit={salvarSenha} className="space-y-4">
          <div>
            <label htmlFor="nova-senha" className="rotulo">
              Nova senha (mínimo {SENHA_MINIMA} caracteres)
            </label>
            <input
              id="nova-senha"
              type="password"
              required
              autoFocus
              autoComplete="new-password"
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              className="campo"
            />
          </div>
          <div>
            <label htmlFor="nova-senha-repetir" className="rotulo">
              Repita a nova senha
            </label>
            <input
              id="nova-senha-repetir"
              type="password"
              required
              autoComplete="new-password"
              value={repetir}
              onChange={(e) => setRepetir(e.target.value)}
              className="campo"
            />
          </div>
          <Aviso tipo="erro">{erro}</Aviso>
          {acoes}
        </form>
      )}
    </div>
  );
}

/** Quem chega aqui já passou pela porta de entrada: entrar e criar acesso moram lá. */
export function AccountPanel({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Conta" onClose={onClose}>
      <ContaLogada onClose={onClose} />
    </Modal>
  );
}
