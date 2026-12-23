"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Acesso, SENHA_MINIMA } from "@/lib/acessos";
import { traduzErroAuth } from "@/lib/auth-errors";
import { supabase } from "@/lib/supabase";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import { Modal } from "../shared/Modal";
import { useToast } from "../shared/Toast";

const campo =
  "min-h-[44px] w-full rounded-md border border-[var(--border)] bg-[var(--surface2)] px-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--focus)]";
const rotulo = "mb-1 block text-xs font-medium text-[var(--muted)]";
const botaoPrincipal =
  "min-h-[44px] rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-dark)] disabled:opacity-40";
const botaoLeve =
  "min-h-[40px] rounded-md border border-[var(--border)] px-3 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface2)]";

async function chamar(metodo: string, corpo?: unknown): Promise<{ acessos?: Acesso[] }> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const resposta = await fetch("/api/acessos", {
    method: metodo,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const json = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(json.erro ?? "Não foi possível concluir. Tente de novo.");
  return json;
}

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/** Contas que entram no app. A proteção de verdade está em `/api/acessos`. */
export function AcessosView() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [acessos, setAcessos] = useState<Acesso[] | null>(null);
  const [erro, setErro] = useState("");
  /** `"novo"`, o acesso em edição, ou nada aberto. */
  const [formulario, setFormulario] = useState<Acesso | "novo" | null>(null);
  const [excluindo, setExcluindo] = useState<Acesso | null>(null);

  const carregar = useCallback(
    () =>
      chamar("GET")
        .then((r) => {
          setAcessos(r.acessos ?? []);
          setErro("");
        })
        .catch((e) => setErro(traduzErroAuth(e))),
    []
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function excluir(alvo: Acesso) {
    setExcluindo(null);
    try {
      await chamar("DELETE", { id: alvo.id });
      showToast("Acesso excluído.");
    } catch (e) {
      showToast(traduzErroAuth(e));
    }
    await carregar();
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          Cada acesso enxerga só as próprias tarefas.
        </p>
        <button onClick={() => setFormulario("novo")} className={`${botaoPrincipal} shrink-0`}>
          Adicionar
        </button>
      </div>

      {erro && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {erro}
        </p>
      )}
      {!acessos && !erro && <p className="text-sm text-[var(--muted)]">Carregando…</p>}

      <ul className="space-y-2">
        {acessos?.map((a) => (
          <li
            key={a.id}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3"
          >
            <div className="min-w-0 flex-1 basis-52">
              <p className="truncate text-sm font-medium text-[var(--foreground)]">
                {a.email}
                {a.dono && <span className="ml-2 text-xs text-[var(--accent)]">Dono</span>}
              </p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Criado em {dia(a.criadoEm)} ·{" "}
                {a.ultimoLogin ? `último login em ${dia(a.ultimoLogin)}` : "nunca entrou"}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setFormulario(a)}
                aria-label={`Editar ${a.email}`}
                className={botaoLeve}
              >
                Editar
              </button>
              {a.id !== user?.id && (
                <button
                  onClick={() => setExcluindo(a)}
                  aria-label={`Excluir ${a.email}`}
                  className={`${botaoLeve} text-[var(--danger)]`}
                >
                  Excluir
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {formulario && (
        <FormAcesso
          acesso={formulario === "novo" ? null : formulario}
          onClose={() => setFormulario(null)}
          onSalvo={(mensagem) => {
            setFormulario(null);
            showToast(mensagem);
            void carregar();
          }}
        />
      )}
      {excluindo && (
        <ConfirmDialog
          title="Excluir acesso"
          message={`Excluir ${excluindo.email}? As tarefas, metas, marcos e o cronograma dessa conta são apagados junto, e não dá para desfazer.`}
          confirmLabel="Excluir de vez"
          danger
          onConfirm={() => void excluir(excluindo)}
          onCancel={() => setExcluindo(null)}
        />
      )}
    </div>
  );
}

function FormAcesso({
  acesso,
  onClose,
  onSalvo,
}: {
  acesso: Acesso | null;
  onClose: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  const [email, setEmail] = useState(acesso?.email ?? "");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      if (acesso) {
        const mudouEmail = email.trim().toLowerCase() !== acesso.email;
        await chamar("PATCH", { id: acesso.id, email: mudouEmail ? email : "", senha });
        onSalvo("Acesso atualizado.");
      } else {
        await chamar("POST", { email, senha });
        onSalvo("Acesso criado.");
      }
    } catch (falha) {
      setErro(traduzErroAuth(falha));
      setEnviando(false);
    }
  }

  return (
    <Modal title={acesso ? "Editar acesso" : "Adicionar acesso"} onClose={onClose}>
      <form onSubmit={salvar} className="space-y-3">
        <div>
          <label htmlFor="acesso-email" className={rotulo}>
            E-mail
          </label>
          <input
            id="acesso-email"
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={campo}
          />
        </div>
        <div>
          <label htmlFor="acesso-senha" className={rotulo}>
            {acesso ? "Nova senha (vazio mantém a atual)" : `Senha (mínimo ${SENHA_MINIMA} caracteres)`}
          </label>
          <input
            id="acesso-senha"
            type="password"
            required={!acesso}
            minLength={SENHA_MINIMA}
            autoComplete="new-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className={campo}
          />
        </div>
        {erro && (
          <p role="alert" className="text-xs text-[var(--danger)]">
            {erro}
          </p>
        )}
        <button type="submit" disabled={enviando} className={`${botaoPrincipal} w-full`}>
          {enviando ? "Salvando…" : "Salvar"}
        </button>
      </form>
    </Modal>
  );
}
