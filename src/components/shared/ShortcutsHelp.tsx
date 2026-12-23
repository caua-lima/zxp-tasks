"use client";

import { LISTA_DE_ATALHOS } from "@/lib/navegacao";
import { Modal } from "./Modal";

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Atalhos de teclado" onClose={onClose}>
      <dl className="space-y-1">
        {LISTA_DE_ATALHOS.map((a) => (
          <div key={a.teclas} className="flex min-h-[36px] items-center justify-between gap-4">
            <dt className="text-sm text-[var(--foreground)]">{a.descricao}</dt>
            <dd className="shrink-0">
              <kbd className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2 py-1 font-[family-name:var(--font-sans)] text-xs text-[var(--foreground)]">
                {a.teclas}
              </kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-[var(--muted)]">
        Eles param enquanto você digita ou quando há algo aberto por cima.
      </p>
    </Modal>
  );
}
