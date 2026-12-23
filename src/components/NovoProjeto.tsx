"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { Topic } from "@/lib/types";
import { Icone } from "./ui/Icone";

/**
 * Criar projeto, igual no menu e na tela Projetos. Lista de desejos é uma
 * escolha explícita: ela troca os campos da tarefa pelos de compra.
 */
export function NovoProjeto({ aoCriar, aoCancelar }: { aoCriar: (t: Topic) => void; aoCancelar: () => void }) {
  const { groups, addTopic, addGroup } = useApp();
  const [nome, setNome] = useState("");
  const [vazio, setVazio] = useState(false);
  const [tipo, setTipo] = useState<"project" | "wishlist">("project");
  const [grupoId, setGrupoId] = useState("");
  /** `null` = usando um grupo que já existe. */
  const [grupoNovo, setGrupoNovo] = useState<string | null>(null);

  const ordenados = [...groups].sort((a, b) => a.order - b.order);

  function criar(e: React.FormEvent) {
    e.preventDefault();
    const n = nome.trim();
    if (!n) return setVazio(true);
    const novo = grupoNovo?.trim();
    aoCriar(addTopic(n, tipo, novo ? addGroup(novo).id : grupoId || ordenados[0]?.id));
  }

  return (
    <form onSubmit={criar} className="space-y-3">
      <div>
        <label htmlFor="novo-projeto-nome" className="rotulo">
          Nome
        </label>
        <input
          id="novo-projeto-nome"
          autoFocus
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            setVazio(false);
          }}
          aria-invalid={vazio}
          aria-describedby={vazio ? "novo-projeto-erro" : undefined}
          placeholder={tipo === "wishlist" ? "Ex.: Coisas pra casa" : "Ex.: Site novo"}
          className="campo"
        />
        {vazio && (
          <p id="novo-projeto-erro" className="mt-1.5 text-xs text-[var(--danger)]">
            Escreva um nome pra criar.
          </p>
        )}
      </div>

      <div role="group" aria-label="Tipo" className="grid grid-cols-2 gap-2">
        {(["project", "wishlist"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setTipo(k)} aria-pressed={tipo === k} className="botao px-2">
            {k === "wishlist" ? "Lista de desejos" : "Projeto"}
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="novo-projeto-grupo" className="rotulo">
          Grupo
        </label>
        {grupoNovo !== null || ordenados.length === 0 ? (
          <div className="flex gap-2">
            <input
              id="novo-projeto-grupo"
              value={grupoNovo ?? ""}
              onChange={(e) => setGrupoNovo(e.target.value)}
              placeholder={ordenados.length === 0 ? "Opcional. Ex.: Estudos" : "Ex.: Estudos"}
              className="campo min-w-0"
            />
            {ordenados.length > 0 && (
              <button
                type="button"
                onClick={() => setGrupoNovo(null)}
                aria-label="Usar um grupo que já existe"
                className="botao botao-icone"
              >
                <Icone nome="fechar" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex gap-2">
            <select
              id="novo-projeto-grupo"
              value={grupoId || ordenados[0].id}
              onChange={(e) => setGrupoId(e.target.value)}
              className="campo min-w-0"
            >
              {ordenados.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => setGrupoNovo("")} className="botao shrink-0 px-3">
              Novo
            </button>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={aoCancelar} className="botao">
          Cancelar
        </button>
        <button type="submit" className="botao botao-primario flex-1">
          Criar {tipo === "wishlist" ? "lista" : "projeto"}
        </button>
      </div>
    </form>
  );
}
