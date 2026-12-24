/**
 * Envia depois da espera, ou na hora em que o app sai da tela.
 *
 * A espera junta várias mudanças num envio só. Mas o celular congela o app
 * fechado e, com ele, o relógio: a mudança ficava presa no aparelho até alguém
 * abrir de novo. O despertador de uma programação recém-criada não tocava,
 * porque quem avisa é o servidor e ele nunca soube dela.
 *
 * Devolve a função que cancela o envio.
 */
export function agendarEnvio(enviar: () => void, espera: number): () => void {
  const escondido = () => document.visibilityState === "hidden";
  const relogio = setTimeout(agora, escondido() ? 0 : espera);
  const aoMudar = () => {
    if (escondido()) agora();
  };
  document.addEventListener("visibilitychange", aoMudar);
  window.addEventListener("pagehide", agora);

  function cancelar() {
    clearTimeout(relogio);
    document.removeEventListener("visibilitychange", aoMudar);
    window.removeEventListener("pagehide", agora);
  }
  function agora() {
    cancelar();
    enviar();
  }
  return cancelar;
}
