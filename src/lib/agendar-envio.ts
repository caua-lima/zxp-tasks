/**
 * Envia depois da espera, ou na hora em que o app sai da tela.
 *
 * A espera junta várias mudanças num envio só. Mas o celular congela o app
 * fechado e, com ele, o relógio: a mudança podia ficar presa no aparelho até
 * alguém abrir de novo. Com programação é pior: quem toca o despertador é o
 * servidor, e ele só avisa do que já chegou na nuvem.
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
