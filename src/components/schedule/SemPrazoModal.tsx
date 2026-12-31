"use client";

import { useApp } from "@/context/AppContext";
import { tarefasSemPrazo } from "@/lib/prazos";
import { CampoDePrazo } from "../shared/CampoDePrazo";
import { Modal } from "../shared/Modal";
import { useToast } from "../shared/Toast";
import { Vazio } from "../ui/Secao";

/** Dar data ao que ficou sem: um toque por tarefa, e ela sai da lista. */
export function SemPrazoModal({ onClose }: { onClose: () => void }) {
  const { tasks, topics, today, updateTask } = useApp();
  const { showToast } = useToast();
  const faltam = tarefasSemPrazo({ tasks, topics });
  const projeto = new Map(topics.map((t) => [t.id, t.name]));

  return (
    <Modal
      title="Tarefas sem prazo"
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="botao botao-primario">
            Pronto
          </button>
        </div>
      }
    >
      {faltam.length === 0 ? (
        <Vazio>Todas as tarefas têm prazo.</Vazio>
      ) : (
        <>
          <p className="mb-3 text-sm text-[var(--muted)]">Escolha o dia em que cada uma precisa ser concluída.</p>
          <ul className="divide-y divide-[var(--border)]">
            {faltam.map((t) => (
              <li key={t.id} className="py-3 first:pt-0">
                <p className="break-words text-[15px] text-[var(--foreground)]">{t.title}</p>
                <p className="mb-2 mt-0.5 text-sm text-[var(--muted)]">{projeto.get(t.topicId)}</p>
                <CampoDePrazo
                  valor=""
                  hoje={today}
                  nome={t.title}
                  aoMudar={(dia) => {
                    if (!dia) return;
                    updateTask(t.id, { dueDate: dia });
                    showToast(`Prazo definido: “${t.title}”.`, () => updateTask(t.id, { dueDate: undefined }));
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
