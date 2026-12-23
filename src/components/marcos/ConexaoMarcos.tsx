"use client";

import { useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { abrirSessaoDosMarcos } from "@/lib/marcos-sessao";
import { registrarAparelho } from "@/lib/push";

/**
 * Mantém os marcos ligados em qualquer tela do app: renova a sessão, inscreve
 * o aparelho nos avisos e, ao abrir ou voltar, pede ao servidor o que venceu —
 * a rede de segurança pra quando o agendamento atrasa.
 */
export function ConexaoMarcos() {
  const { user } = useAuth();
  const conta = user?.id ?? null;

  useEffect(() => {
    if (!conta) return;
    let ultima = 0;
    let ligado = false;

    async function verificar() {
      if (document.visibilityState !== "visible" || Date.now() - ultima < 60_000) return;
      ultima = Date.now();
      try {
        if (!ligado) {
          await abrirSessaoDosMarcos();
          ligado = true;
          if ("Notification" in window && Notification.permission === "granted") {
            await registrarAparelho();
          }
        }
        await fetch("/api/mark/notificacoes/verificar", { method: "POST" });
      } catch {
        // Marcos não configurados ou sem rede: o resto do app não depende disto.
      }
    }

    void verificar();
    document.addEventListener("visibilitychange", verificar);
    return () => document.removeEventListener("visibilitychange", verificar);
  }, [conta]);

  return null;
}
