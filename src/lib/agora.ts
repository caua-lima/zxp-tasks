"use client";

import { useSyncExternalStore } from "react";

/**
 * O relógio da tela: um tique por segundo pro app inteiro, não um por cartão.
 *
 * Só existe enquanto alguém está olhando pra um número que muda. O tempo em si
 * vem do instante de início gravado no bloco — perder tiques (celular em
 * segundo plano) não perde nada, e voltar pro app acerta na hora.
 */
let agora = Date.now();
let intervalo: ReturnType<typeof setInterval> | undefined;
const ouvintes = new Set<() => void>();

function bater() {
  agora = Date.now();
  ouvintes.forEach((avisar) => avisar());
}

function assinar(avisar: () => void) {
  ouvintes.add(avisar);
  // Quem chega vê a hora certa, e não a do último tique de outra tela.
  agora = Date.now();
  if (ouvintes.size === 1) {
    intervalo = setInterval(bater, 1000);
    document.addEventListener("visibilitychange", bater);
    window.addEventListener("focus", bater);
  }
  return () => {
    ouvintes.delete(avisar);
    if (ouvintes.size > 0) return;
    clearInterval(intervalo);
    document.removeEventListener("visibilitychange", bater);
    window.removeEventListener("focus", bater);
  };
}

const semAssinatura = () => () => {};

/** Instante atual, redesenhando a cada segundo enquanto `ativo`. */
export function useAgora(ativo = true): number {
  return useSyncExternalStore(ativo ? assinar : semAssinatura, () => agora, () => agora);
}

/**
 * O mesmo relógio, mudando só de minuto em minuto: pra somas de período, que
 * são caras de refazer e ninguém lê em segundos.
 */
export function useMinuto(ativo = true): number {
  const minuto = () => Math.floor(agora / 60_000) * 60_000;
  return useSyncExternalStore(ativo ? assinar : semAssinatura, minuto, minuto);
}
