"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Acesso, SENHA_MINIMA } from "@/lib/acessos";
import { traduzErroAuth } from "@/lib/auth-errors";
import { supabase } from "@/lib/supabase";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import { Modal } from "../shared/Modal";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";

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
    <div className="mx-auto max-w-[900px] space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3 px-1 pt-1">
        <div>
          <h1 className="titulo-tela text-[var(--foreground)]">Gerenciar acessos</h1>
          <p className="mt-1 text-[15px] text-[var(--muted)]">Cada acesso enxerga só as próprias tarefas.</p>
        </div>
        <button type="button" onClick={() => setFormulario("novo")} className="botao botao-primario">
          <Icone nome="adicionar" tamanho={18} />
          Adicionar
        </button>
      </header>

      {erro && (
        <div role="alert" className="painel flex flex-wrap items-center gap-3 p-4 text-[15px] text-[var(--danger)]">
          <span className="min-w-0 flex-1">{erro}</span>
          <button type="button" onClick={() => void carregar()} className="botao">
            Tentar de novo
          </button>
        </div>
      )}
      {!acessos && !erro && (
        <p role="status" className="px-1 text-[15px] text-[var(--muted)]">
          Carregando…
        </p>
      )}

      <ul className="space-y-2">
        {acessos?.map((a) => (
          <li key={a.id} className="painel flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1 basis-56">
              <p className="break-all text-[15px] font-medium text-[var(--foreground)]">
                {a.email}
                {a.dono && (
                  <span className="ml-2 inline-block rounded-lg bg-[var(--surface3)] px-2 py-0.5 text-xs text-[var(--gelo)]">Dono</span>
                )}
              </p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-sm tabular-nums text-[var(--muted)]">
                <span>Criado em {dia(a.criadoEm)}</span>
                <span>{a.ultimoLogin ? `Último login em ${dia(a.ultimoLogin)}` : "Nunca entrou"}</span>
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setFormulario(a)} aria-label={`Editar ${a.email}`} className="botao">
                Editar
              </button>
              {a.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => setExcluindo(a)}
                  aria-label={`Excluir ${a.email}`}
                  className="botao text-[var(--danger)]"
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
      <form onSubmit={salvar} className="space-y-4">
        <div>
          <label htmlFor="acesso-email" className="rotulo">
            E-mail
          </label>
          <input
            id="acesso-email"
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="campo"
          />
        </div>
        <div>
          <label htmlFor="acesso-senha" className="rotulo">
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
            className="campo"
          />
        </div>
        {erro && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {erro}
          </p>
        )}
        <button type="submit" disabled={enviando} className="botao botao-primario w-full">
          {enviando ? "Salvando…" : "Salvar"}
        </button>
      </form>
    </Modal>
  );
}
