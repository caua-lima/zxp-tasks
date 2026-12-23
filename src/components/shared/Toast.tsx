"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

interface ToastState {
  id: number;
  message: string;
  undo?: () => void;
  /** Rótulo do botão. Padrão "Desfazer" — nem toda ação é um arrependimento. */
  acaoLabel?: string;
}

interface ToastContextValue {
  showToast: (message: string, undo?: () => void, acaoLabel?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (message: string, undo?: () => void, acaoLabel?: string) => {
      setToast({ id: Date.now(), message, undo, acaoLabel });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+76px)] left-1/2 z-[90] flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-[var(--borda-forte)] bg-[var(--surface2)] py-1.5 pl-4 pr-2 text-sm text-[var(--foreground)] shadow-2xl md:bottom-6"
        >
          <span className="py-2 pr-2">{toast.message}</span>
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
              className="botao botao-menor shrink-0 bg-[var(--surface3)] text-[var(--gelo)]"
            >
              {toast.acaoLabel ?? "Desfazer"}
            </button>
          )}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
