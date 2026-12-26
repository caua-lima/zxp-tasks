"use client";

import { useApp } from "@/context/AppContext";
import { AVISOS_DE_METAS_PADRAO } from "@/lib/metas";
import { Modal } from "../shared/Modal";
import { AlertaDePermissao, usePermissaoDeAvisos } from "../shared/PermissaoDeAvisos";

/** Os avisos que falam de todas as metas. O horário de cada uma fica nela. */
export function AvisosModal({ onClose }: { onClose: () => void }) {
  const { settings, mudarAvisosDeMetas } = useApp();
  const { permissao, garantirAvisos } = usePermissaoDeAvisos();
  const avisos = { ...AVISOS_DE_METAS_PADRAO, ...settings.avisosDeMetas };

  const opcoes = [
    {
      id: "faltam",
      ligado: avisos.faltam !== null,
      titulo: "O que falta hoje",
      dica: "À noite, só se alguma meta do dia ainda não foi batida.",
      mudar: (v: boolean) => mudarAvisosDeMetas({ faltam: v ? AVISOS_DE_METAS_PADRAO.faltam : null }),
    },
    {
      id: "semana",
      ligado: avisos.semana,
      titulo: "Resumo de domingo, às 19h",
      dica: "Como está cada meta do ano.",
      mudar: (v: boolean) => mudarAvisosDeMetas({ semana: v }),
    },
    {
      id: "atraso",
      ligado: avisos.atraso,
      titulo: "Meta ficando para trás",
      dica: "No dia 1º de cada mês, às 9h, com o ritmo que ainda alcança.",
      mudar: (v: boolean) => mudarAvisosDeMetas({ atraso: v }),
    },
  ];

  return (
    <Modal
      title="Avisos das metas"
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="botao botao-primario">
            Pronto
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <AlertaDePermissao permissao={permissao} aoPermitir={() => void garantirAvisos()} />
        <ul className="divide-y divide-[var(--border)]">
          {opcoes.map((o) => (
            <li key={o.id} className="py-3 first:pt-0">
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={o.ligado}
                  onChange={(e) => {
                    if (e.target.checked) void garantirAvisos();
                    o.mudar(e.target.checked);
                  }}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]"
                />
                <span>
                  <span className="block text-[15px] text-[var(--foreground)]">{o.titulo}</span>
                  <span className="mt-0.5 block text-sm text-[var(--muted)]">{o.dica}</span>
                </span>
              </label>
              {o.id === "faltam" && avisos.faltam !== null && (
                <div className="mt-2 ml-8 max-w-40">
                  <label htmlFor="avisos-hora" className="rotulo">
                    Que horas
                  </label>
                  <input
                    id="avisos-hora"
                    type="time"
                    value={avisos.faltam}
                    onChange={(e) => e.target.value && mudarAvisosDeMetas({ faltam: e.target.value })}
                    className="campo tabular-nums"
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
