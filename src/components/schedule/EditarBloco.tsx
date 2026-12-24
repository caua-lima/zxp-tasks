"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { ScheduleBlock, Topic } from "@/lib/types";
import { corrigirTempo } from "@/lib/tempo";
import { elapsedMs, isRunning, MINUTE_MS, tempoAnteriorMs } from "@/lib/schedule";
import { Modal } from "../shared/Modal";
import { SeletorDeDuracao } from "./SeletorDeDuracao";

/**
 * Corrige um bloco já criado: nome, duração e projeto.
 *
 * Renomear aqui renomeia também a tarefa vinculada — o bloco e a tarefa são
 * a mesma coisa vista de dois ângulos, e deixar os nomes divergirem
 * transformaria o vínculo em armadilha ("qual das duas é a de verdade?").
 */
export function EditarBloco({
  block,
  projetos,
  onClose,
}: {
  block: ScheduleBlock;
  projetos: Topic[];
  onClose: () => void;
}) {
  const { schedule, updateBlock, updateTask } = useApp();
  const [inicial] = useState(block);
  const [title, setTitle] = useState(block.title);
  const [minutes, setMinutes] = useState(block.plannedMinutes);
  const [topicId, setTopicId] = useState(block.topicId ?? "");
  const [tempoLivre, setTempoLivre] = useState(!!block.openEnded);
  const rodando = isRunning(block);
  // Quanto já foi cronometrado, em minutos — pra corrigir quem esqueceu de
  // concluir e só percebeu horas depois, com o relógio já bem passado do
  // combinado.
  const [minutosFeitos] = useState(() => Math.round(elapsedMs(block) / MINUTE_MS));
  const [tempoGasto, setTempoGasto] = useState(minutosFeitos);
  function tempoCorrigido() {
    const { accumulatedMs, sessions } = corrigirTempo(block, Math.max(0, Math.round(tempoGasto)) * MINUTE_MS);
    return { accumulatedMs, sessions };
  }

  // Um bloco que já tem tarefa não pode trocar de projeto por aqui: a tarefa
  // ficaria numa pasta e o bloco apontando pra outra.
  const projetoTravado = !!block.taskId;

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const nome = title.trim();
    if (!nome) return;

    // Só vai o que mudou aqui: outro aparelho pode ter mexido no resto com esta
    // janela aberta, e regravar tudo desfaria.
    const livre = tempoLivre ? true : undefined;
    updateBlock(block.id, {
      ...(nome !== inicial.title && { title: nome }),
      ...(minutes !== inicial.plannedMinutes && { plannedMinutes: minutes }),
      ...(!!livre !== !!inicial.openEnded && { openEnded: livre }),
      ...(!projetoTravado && topicId !== (inicial.topicId ?? "") && { topicId: topicId || undefined }),
      // Só mexe no tempo já gasto com o cronômetro parado: rodando, o número
      // congelaria e segundos depois estaria errado de novo. Sem mexer no campo,
      // os segundos medidos ficam: regravar o valor arredondado apagava até meio
      // minuto a cada edição do nome.
      ...(!rodando && tempoGasto !== minutosFeitos && tempoCorrigido()),
    });
    if (block.taskId && nome !== inicial.title) {
      updateTask(block.taskId, { title: nome });
    }
    onClose();
  }

  return (
    <Modal
      title="Editar bloco"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="botao"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="form-bloco"
            className="botao botao-primario"
          >
            Salvar
          </button>
        </div>
      }
    >
      <form id="form-bloco" onSubmit={salvar} className="space-y-4">
        <div>
          <label htmlFor="bloco-nome" className="rotulo">
            Nome
          </label>
          <input
            id="bloco-nome"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="campo"
          />
        </div>

        <div>
          <p className="rotulo">Duração em minutos</p>
          <SeletorDeDuracao
            minutos={minutes}
            livre={tempoLivre}
            onMudar={(m, livre) => {
              setMinutes(m);
              setTempoLivre(livre);
            }}
          />
          {tempoLivre && (
            <p className="mt-1.5 text-xs text-[var(--muted)]">O relógio conta pra cima e nunca passa do previsto.</p>
          )}
        </div>

        <div>
          <label htmlFor="bloco-tempo-gasto" className="rotulo">
            Tempo já gasto
          </label>
          <div className="flex items-center gap-2">
            <input
              id="bloco-tempo-gasto"
              type="number"
              min={0}
              disabled={rodando}
              value={tempoGasto}
              onChange={(e) => setTempoGasto(Math.max(0, Number(e.target.value) || 0))}
              className="campo w-28 tabular-nums"
            />
            <span className="text-sm text-[var(--muted)]">minutos</span>
          </div>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {tempoAnteriorMs(schedule, block) > 0 && "Aqui é só o tempo deste dia; o de antes fica no dia em que foi feito. "}
            {rodando
              ? "Pause ou conclua o bloco pra corrigir o tempo. Enquanto roda, o relógio muda sozinho."
              : "Pra quando o cronômetro passou do combinado porque você esqueceu de concluir. Corrigir aqui não mexe no que já foi planejado."}
          </p>
        </div>

        <div>
          <label htmlFor="bloco-projeto" className="rotulo">
            Projeto
          </label>
          <select
            id="bloco-projeto"
            value={topicId}
            onChange={(e) => setTopicId(e.target.value)}
            disabled={projetoTravado}
            className="campo"
          >
            <option value="">Sem projeto</option>
            {projetos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {projetoTravado && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Este bloco está ligado a uma tarefa do projeto. Pra mudar de
              projeto, apague o bloco e crie outro.
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
}
