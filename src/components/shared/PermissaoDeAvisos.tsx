"use client";

import { useCallback, useState } from "react";
import { EstadoNotificacao, pedirPermissao, permissaoAtual } from "@/lib/notifications";
import { registrarAparelho } from "@/lib/push";

/**
 * Ligar um aviso é a hora de pedir a permissão e inscrever este aparelho: o
 * pedido só é aceito num gesto da pessoa, e sem a inscrição o servidor não tem
 * pra onde mandar. Só monte onde há navegador (janela, tela já aberta).
 */
export function usePermissaoDeAvisos() {
  const [permissao, setPermissao] = useState<EstadoNotificacao>(() => permissaoAtual());
  const garantirAvisos = useCallback(async () => {
    const resultado = permissaoAtual() === "default" ? await pedirPermissao() : permissaoAtual();
    setPermissao(resultado);
    if (resultado === "granted") void registrarAparelho();
  }, []);
  return { permissao, garantirAvisos };
}

/** Por que o aviso não vai tocar aqui. Nada, se vai. */
export function AlertaDePermissao({ permissao, aoPermitir }: { permissao: EstadoNotificacao; aoPermitir: () => void }) {
  if (permissao === "granted") return null;
  return (
    <div role="alert" className="rounded-xl border border-[var(--warning)] p-3 text-sm text-[var(--foreground)]">
      <p>
        {permissao === "denied"
          ? "As notificações estão bloqueadas neste aparelho. O aviso só toca aqui depois que você liberar nos ajustes."
          : permissao === "indisponivel"
            ? "Este navegador não mostra notificações. No iPhone, abra o app pelo ícone da tela de início."
            : "Falta permitir as notificações neste aparelho."}
      </p>
      {permissao === "default" && (
        <button type="button" onClick={aoPermitir} className="botao botao-menor mt-2">
          Permitir notificações
        </button>
      )}
    </div>
  );
}
