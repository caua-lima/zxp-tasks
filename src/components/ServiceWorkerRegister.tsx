"use client";

import { useEffect, useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function ServiceWorkerRegister() {
  // navigator.onLine não existe no SSR — o snapshot do servidor assume online.
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  );

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    /**
     * Em desenvolvimento o service worker é desregistrado, não instalado.
     *
     * Os chunks do dev server reaproveitam o mesmo nome de arquivo com
     * conteúdo diferente a cada recompilação — o `/_next/static/` que em
     * produção é imutável e pode ser servido do cache, aqui não é. Com o SW
     * ligado, editar um componente e recarregar continuava mostrando o código
     * antigo, sem nenhum erro: silencioso e caro de descobrir.
     */
    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) reg.unregister();
      });
      if (typeof caches !== "undefined") {
        // Só os caches DESTE app — o mesmo prefixo usado em public/sw.js.
        // Apagar QUALQUER cache da origem (como era antes) tiraria também
        // o de qualquer outra coisa que um dia exista aqui, sem relação
        // nenhuma com este service worker.
        caches
          .keys()
          .then((keys) => keys.filter((k) => k.startsWith("zxp-tasks-")).forEach((k) => caches.delete(k)));
      }
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 rounded-xl border border-[var(--borda-forte)] bg-[var(--surface2)] px-4 py-2.5 text-sm text-[var(--foreground)] md:left-auto md:right-6 md:bottom-6"
    >
      Sem internet. O que você fizer fica salvo neste aparelho e sobe quando ela voltar.
    </div>
  );
}
