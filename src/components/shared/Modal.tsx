"use client";

import { ReactNode, RefObject, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icone } from "../ui/Icone";
import { useCamada } from "./useCamada";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}

/**
 * Só fecha no clique de fundo se o dedo/mouse TAMBÉM desceu no fundo.
 *
 * O `click` do DOM dispara no ancestral comum de onde apertou e onde soltou:
 * começar a selecionar o texto de um campo e soltar fora do diálogo fechava tudo
 * e perdia o que estava escrito. Pior no celular — o seletor nativo de um
 * `<select>` é desenhado por cima da página, e ao escolher a opção o toque
 * chegava no fundo, fechando o modal alguns segundos depois de abrir a lista.
 */
export function useCliqueNoFundo(aoFechar: () => void) {
  const desceuNoFundo = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      desceuNoFundo.current = e.target === e.currentTarget;
    },
    onClick: (e: React.MouseEvent) => {
      if (e.target === e.currentTarget && desceuNoFundo.current) aoFechar();
      desceuNoFundo.current = false;
    },
  };
}

/**
 * No iPhone o teclado não encolhe a página: cobre o rodapé do diálogo, e com ele
 * o "Salvar". Aqui o diálogo termina onde o teclado começa.
 */
function useAcimaDoTeclado(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const visivel = window.visualViewport;
    if (!visivel) return;
    const ajustar = () => {
      // Com zoom de pinça a área visível também encolhe, e não é teclado.
      const coberto = visivel.scale > 1.01 ? 0 : window.innerHeight - visivel.height - visivel.offsetTop;
      if (ref.current) ref.current.style.paddingBottom = coberto > 40 ? `${coberto}px` : "";
    };
    ajustar();
    visivel.addEventListener("resize", ajustar);
    visivel.addEventListener("scroll", ajustar);
    return () => {
      visivel.removeEventListener("resize", ajustar);
      visivel.removeEventListener("scroll", ajustar);
    };
  }, [ref]);
}

/** No celular o diálogo sobe de baixo e ocupa a largura; no resto, fica no centro. */
export function Modal({ title, onClose, children, footer, wide }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  useCamada(ref, true, onClose);
  const fundo = useCliqueNoFundo(onClose);
  const area = useRef<HTMLDivElement>(null);
  useAcimaDoTeclado(area);

  return createPortal(
    <div
      ref={area}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#050a14]/75 pt-[calc(env(safe-area-inset-top)+12px)] sm:items-center sm:p-4"
      {...fundo}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`flex max-h-full w-full flex-col overflow-hidden rounded-t-[20px] border border-[var(--border)] bg-[var(--sidebar)] shadow-2xl outline-none sm:max-h-[90dvh] sm:rounded-[20px] ${
          wide ? "sm:max-w-2xl" : "sm:max-w-md"
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] py-2 pl-5 pr-2">
          <h2 className="titulo-secao min-w-0 text-[var(--foreground)]">{title}</h2>
          <button onClick={onClose} aria-label="Fechar" className="botao botao-icone bg-transparent">
            <Icone nome="fechar" />
          </button>
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        <div
          className={`px-5 pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-3 ${
            footer ? "border-t border-[var(--border)] pt-3" : ""
          }`}
        >
          {footer}
        </div>
      </div>
    </div>,
    document.body
  );
}
