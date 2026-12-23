/** Marca gravada na conta (user_metadata) no cadastro: ela nasce vazia. */
export const COMECAR_ZERADO = "comecar_zerado";

/**
 * O quadro guardado neste aparelho deve ficar de fora desta conta?
 *
 * O quadro local era sempre unido ao da conta que entrasse. Pra quem troca de
 * conta isso levava as tarefas da conta antiga pra dentro da nova — e uma conta
 * criada "pra começar do zero" já nascia cheia.
 *
 * - `donoLocal` igual à conta: é o quadro dela, segue a mescla normal;
 * - de outra conta: nunca entra;
 * - sem dono conhecido (nunca sincronizou aqui): entra, como sempre foi, a
 *   menos que a conta tenha nascido pra começar zerada.
 */
export function quadroLocalFicaDeFora(
  donoLocal: string | null,
  uid: string,
  comecarZerado: boolean
): boolean {
  if (donoLocal === uid) return false;
  return donoLocal !== null || comecarZerado;
}
