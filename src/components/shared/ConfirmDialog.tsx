"use client";

import { Modal } from "./Modal";

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirmar",
  danger,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onCancel} className="botao">
            Cancelar
          </button>
          <button onClick={onConfirm} className={`botao ${danger ? "botao-perigo" : "botao-primario"}`}>
            {confirmLabel}
          </button>
        </div>
      }
    >
      <p className="text-[15px] leading-relaxed text-[var(--muted)]">{message}</p>
    </Modal>
  );
}
