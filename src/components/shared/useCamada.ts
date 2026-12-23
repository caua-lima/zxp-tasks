"use client";

import { RefObject, useEffect, useRef } from "react";
import { entrarNaPilha, sairDaPilha, souOTopoDaPilha } from "./modal-stack";

const FOCAVEL =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Só o que dá pra ver: o resto do menu pode estar dobrado. */
export const focaveis = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLElement>(FOCAVEL)).filter((x) => x.getClientRects().length > 0);

/**
 * O que toda camada por cima da tela precisa: Esc fecha só a de cima, o Tab não
 * escapa dela, e ao fechar o foco volta pra onde estava.
 *
 * O foco entra na própria camada (que precisa de `tabIndex={-1}`), e não no
 * primeiro campo: no celular, abrir uma tarefa pra ler já subia o teclado. Quem
 * quer um campo pronto usa `autoFocus` nele.
 */
export function useCamada(ref: RefObject<HTMLElement | null>, ativa: boolean, aoFechar: () => void) {
  // Os listeners são presos uma vez por abertura; a função mais recente vem daqui.
  const fechar = useRef(aoFechar);
  useEffect(() => {
    fechar.current = aoFechar;
  });

  useEffect(() => {
    if (!ativa) return;
    const id = Symbol("camada");
    entrarNaPilha(id);
    const antes = document.activeElement as HTMLElement | null;
    if (ref.current && !ref.current.contains(antes)) ref.current.focus({ preventScroll: true });

    function onKey(e: KeyboardEvent) {
      if (!souOTopoDaPilha(id)) return;
      if (e.key === "Escape" && !e.isComposing) {
        // Sem isto, a camada de baixo vira o topo e trata a MESMA tecla.
        e.stopImmediatePropagation();
        fechar.current();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const itens = focaveis(ref.current);
      if (itens.length === 0) return e.preventDefault();
      const [primeiro, ultimo] = [itens[0], itens[itens.length - 1]];
      const atual = document.activeElement;
      const fora = !ref.current.contains(atual) || atual === ref.current;
      if (e.shiftKey ? fora || atual === primeiro : fora || atual === ultimo) {
        e.preventDefault();
        (e.shiftKey ? ultimo : primeiro).focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      sairDaPilha(id);
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, [ativa, ref]);
}
