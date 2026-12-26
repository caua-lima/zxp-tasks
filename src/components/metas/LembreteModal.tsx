"use client";

import { FormEvent, useState } from "react";
import { TODOS_OS_DIAS } from "@/lib/metas";
import { LembreteDeMeta } from "@/lib/types";
import { DiasDaSemana } from "../shared/DiasDaSemana";
import { Modal } from "../shared/Modal";
import { AlertaDePermissao, usePermissaoDeAvisos } from "../shared/PermissaoDeAvisos";
import { Icone } from "../ui/Icone";

const NOMES = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "21:30 todo dia", "21:30 seg a sex", "08:00 ter e qui". */
export function descreverLembrete({ hora, dias }: LembreteDeMeta): string {
  const d = [...dias].sort();
  if (d.length === 7) return `${hora}, todo dia`;
  if (d.join() === "1,2,3,4,5") return `${hora}, seg a sex`;
  if (d.join() === "0,6") return `${hora}, sáb e dom`;
  if (d.length === 6) return `${hora}, todo dia menos ${NOMES[TODOS_OS_DIAS.find((x) => !d.includes(x))!]}`;
  const nomes = d.map((x) => NOMES[x]);
  return `${hora}, ${nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0]}`;
}

/** Abre o lembrete da meta e já diz se há um. Fica à vista: no menu, ninguém o acharia. */
export function BotaoDeLembrete({ nome, lembrete, onClick }: { nome: string; lembrete?: LembreteDeMeta; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={lembrete ? `Lembrete de ${nome}: ${descreverLembrete(lembrete)}. Mudar` : `Lembrar de ${nome}`}
      className={`botao botao-menor tabular-nums ${lembrete ? "text-[var(--gelo)]" : ""}`}
    >
      <Icone nome="aviso" tamanho={16} />
      {lembrete ? descreverLembrete(lembrete) : "Lembrar"}
    </button>
  );
}

export function LembreteModal({
  nome,
  lembrete,
  onSalvar,
  onClose,
}: {
  nome: string;
  lembrete?: LembreteDeMeta;
  /** null tira o lembrete */
  onSalvar: (l: LembreteDeMeta | null) => void;
  onClose: () => void;
}) {
  const [hora, setHora] = useState(lembrete?.hora ?? "20:00");
  const [dias, setDias] = useState(lembrete?.dias ?? TODOS_OS_DIAS);
  const { permissao, garantirAvisos } = usePermissaoDeAvisos();

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (dias.length === 0) return;
    // O pedido de permissão precisa sair deste clique; a meta é salva de qualquer jeito.
    const pedido = garantirAvisos();
    onSalvar({ hora, dias });
    await pedido;
    onClose();
  }

  return (
    <Modal
      title="Lembrete"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {lembrete && (
            <button
              type="button"
              onClick={() => {
                onSalvar(null);
                onClose();
              }}
              className="botao mr-auto"
            >
              Tirar lembrete
            </button>
          )}
          <button type="button" onClick={onClose} className="botao">
            Cancelar
          </button>
          <button type="submit" form="form-lembrete" disabled={dias.length === 0} className="botao botao-primario">
            Salvar
          </button>
        </div>
      }
    >
      <form id="form-lembrete" onSubmit={salvar} className="space-y-4">
        <p className="text-[15px] text-[var(--foreground)]">{nome}</p>
        <div className="max-w-40">
          <label htmlFor="lembrete-hora" className="rotulo">
            Que horas
          </label>
          <input id="lembrete-hora" type="time" required value={hora} onChange={(e) => setHora(e.target.value)} className="campo tabular-nums" />
        </div>
        <div>
          <p className="rotulo">Em quais dias</p>
          <DiasDaSemana valor={dias} aoMudar={setDias} />
          {dias.length === 0 && (
            <p role="alert" className="mt-1.5 text-sm text-[var(--danger)]">
              Escolha pelo menos um dia.
            </p>
          )}
        </div>
        <p className="text-sm text-[var(--muted)]">Se já estiver feita na hora, o celular não toca.</p>
        <AlertaDePermissao permissao={permissao} aoPermitir={() => void garantirAvisos()} />
      </form>
    </Modal>
  );
}
