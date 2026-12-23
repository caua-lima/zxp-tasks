/**
 * Pilha das camadas abertas no momento (diálogo, paleta, menu, gaveta, modo
 * foco), da mais antiga à mais recente — só a do topo reage a Escape e Tab.
 *
 * `stopPropagation` sozinho não resolve isso: dois listeners de `keydown`
 * presos direto no `document` não têm relação de ancestralidade entre si,
 * então os dois recebem a mesma tecla independente do que um faz com ela.
 */
let pilha: symbol[] = [];

export function entrarNaPilha(id: symbol) {
  pilha.push(id);
}

export function sairDaPilha(id: symbol) {
  pilha = pilha.filter((existente) => existente !== id);
}

export function souOTopoDaPilha(id: symbol) {
  return pilha[pilha.length - 1] === id;
}

/** Com algo por cima, os atalhos globais ficam quietos. */
export function temCamadaAberta() {
  return pilha.length > 0;
}
