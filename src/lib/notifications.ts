/**
 * Avisos do cronômetro na central de notificações do aparelho.
 *
 * O que dá e o que NÃO dá pra fazer aqui, porque a diferença importa:
 *
 * - Dá pra mandar um aviso ao começar um bloco e outro quando o tempo
 *   planejado acaba.
 * - NÃO dá pra desenhar um cronômetro que corre sozinho na tela de bloqueio
 *   do iPhone. Aquilo é Live Activity, exclusivo de app nativo — nenhum app
 *   web consegue criar um. O aviso daqui é uma notificação normal, parada.
 * - No iPhone, notificação de app web só existe se o app tiver sido aberto
 *   PELO ícone da tela de início. Aberto pelo Safari, a API nem existe.
 *
 * O aviso de "tempo acabou" é agendado com `setTimeout`, ou seja, depende do
 * app continuar vivo em segundo plano. O sistema pode congelar a página e
 * atrasar (ou engolir) esse aviso — por isso ele é um extra, e não a forma
 * de saber as horas: a fonte de verdade continua sendo o instante de início
 * salvo no bloco.
 */

/**
 * Uma etiqueta por bloco: com dois cronômetros ligados, o aviso de um não
 * substitui nem apaga o do outro. O fim usa a mesma do início porque é a
 * continuação do mesmo cartão.
 */
const PREFIXO_DO_BLOCO = "zxp-bloco-";
export const etiquetaDoBloco = (blocoId: string) => `${PREFIXO_DO_BLOCO}${blocoId}`;

export type EstadoNotificacao =
  /** O navegador não tem a API — no iPhone, isso quer dizer "abra pelo ícone". */
  | "indisponivel"
  /** Dá pra pedir. */
  | "default"
  | "granted"
  | "denied";

function suportado(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator
  );
}

/** O app foi aberto pelo ícone da tela de início (e não pelo navegador). */
export function estaInstalado(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS antigo não implementa display-mode e usa esta propriedade própria.
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function permissaoAtual(): EstadoNotificacao {
  if (!suportado()) return "indisponivel";
  return Notification.permission as EstadoNotificacao;
}

/**
 * Pede a permissão. Só funciona a partir de um gesto do usuário — navegador
 * nenhum aceita o pedido disparado sozinho ao abrir a página.
 *
 * Devolve o resultado do próprio pedido em vez de reler
 * `Notification.permission`: no Safari do iPhone o valor lido logo depois do
 * prompt ainda vinha "default", e o aviso era descartado justamente na vez
 * em que a pessoa acabara de autorizar.
 */
export async function pedirPermissao(): Promise<EstadoNotificacao> {
  if (!suportado()) return "indisponivel";
  try {
    const resultado = await Notification.requestPermission();
    return resultado as EstadoNotificacao;
  } catch {
    return "denied";
  }
}

/**
 * O service worker ativo, ou `null` se ele não aparecer a tempo.
 *
 * `navigator.serviceWorker.ready` NUNCA resolve quando não há worker
 * registrado — não rejeita, fica pendurada. Sem esta corrida contra o
 * relógio, o `await` prendia a função pra sempre e a notificação
 * simplesmente não saía, sem erro nenhum pra denunciar o motivo.
 */
async function registroAtivo(timeoutMs = 3000): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return Promise.race([
    navigator.serviceWorker.ready.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}

async function mostrar(
  titulo: string,
  opcoes: NotificationOptions,
  permissao: EstadoNotificacao = permissaoAtual()
): Promise<void> {
  if (permissao !== "granted") return;
  try {
    // Pelo service worker quando existe: é o único caminho que o iPhone
    // aceita, e no Android é o que faz a notificação sobreviver à aba
    // fechar. `new Notification()` cobre o desktop sem worker.
    const registro = await registroAtivo();
    if (registro) {
      await registro.showNotification(titulo, opcoes);
      return;
    }
    new Notification(titulo, opcoes);
  } catch {
    // Notificação é enfeite: se falhar, o app segue funcionando igual.
  }
}

const BASE: NotificationOptions = {
  icon: "/manifest-icon-192",
  badge: "/manifest-icon-192",
};

function horario(instante: number): string {
  return new Date(instante).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Texto do aviso de início. `fimMs` nulo = tempo livre, sem hora a prometer. */
export function textoDoInicio(minutos: number, fimMs: number | null, agoraMs: number): string {
  if (fimMs === null) return "Em andamento, sem tempo definido.";
  if (fimMs <= agoraMs) return `Em andamento. Os ${minutos} min planejados já passaram.`;
  return `Tarefa de ${minutos} min em andamento. Termina às ${horario(fimMs)}.`;
}

export function avisarInicio(
  bloco: { blocoId: string; titulo: string; minutos: number; fimMs: number | null },
  permissao?: EstadoNotificacao
): void {
  void mostrar(
    `▶ ${bloco.titulo}`,
    {
      ...BASE,
      tag: etiquetaDoBloco(bloco.blocoId),
      body: textoDoInicio(bloco.minutos, bloco.fimMs, Date.now()),
      // Sem som: começar a trabalhar não é um alarme.
      silent: true,
    },
    permissao
  );
}

function avisarFim(blocoId: string, titulo: string, minutos: number): void {
  void mostrar(`⏱ ${titulo}`, {
    ...BASE,
    tag: etiquetaDoBloco(blocoId),
    // Troca o cartão de início pelo de fim, e desta vez chama a atenção: sem
    // `renotify`, substituir um aviso silencioso continua silencioso.
    renotify: true,
    body: `Os ${minutos} min planejados acabaram.`,
  } as NotificationOptions);
}

/**
 * Aviso do despertador de uma programação. O da hora fica na tela até a
 * pessoa dispensar; o de antecedência some sozinho, como um lembrete.
 */
export function avisarDespertador(aviso: {
  tag: string;
  tipo: "antes" | "hora";
  titulo: string;
  corpo: string;
}): void {
  void mostrar(aviso.titulo, {
    ...BASE,
    tag: aviso.tag,
    body: aviso.corpo,
    requireInteraction: aviso.tipo === "hora",
  });
}

/** Aviso de teste, pra pessoa conferir na hora que ativou. */
export function avisarTeste(permissao?: EstadoNotificacao): void {
  void mostrar(
    "ZXP Tasks",
    {
      ...BASE,
      tag: "zxp-teste",
      body: "Pronto — é assim que os avisos do cronômetro vão chegar.",
    },
    permissao
  );
}

/** Tira da central o aviso de um bloco — ao pausar ou concluir. */
export function limparAvisoDoBloco(blocoId: string): void {
  fecharAvisos((tag) => tag === etiquetaDoBloco(blocoId));
}

/** Avisos de blocos que já não correm, deixados por outra sessão do app. */
export function limparAvisosParados(correndo: Set<string>): void {
  fecharAvisos(
    (tag) => tag.startsWith(PREFIXO_DO_BLOCO) && !correndo.has(tag.slice(PREFIXO_DO_BLOCO.length))
  );
}

function fecharAvisos(qual: (tag: string) => boolean): void {
  if (permissaoAtual() !== "granted") return;
  void registroAtivo()
    .then((reg) => reg?.getNotifications())
    .then((avisos) => avisos?.filter((n) => qual(n.tag)).forEach((n) => n.close()))
    .catch(() => {});
}

const agendados = new Map<string, ReturnType<typeof setTimeout>>();

/** `setTimeout` guarda 32 bits: acima disso ele dispara na hora. */
const ESPERA_MAXIMA_MS = 2 ** 31 - 1;

/** Agenda o aviso de fim. Chamar de novo pro mesmo bloco substitui o anterior. */
export function agendarFim(bloco: { blocoId: string; titulo: string; minutos: number; fimMs: number | null }): void {
  cancelarFim(bloco.blocoId);
  if (bloco.fimMs === null) return;
  const emMs = bloco.fimMs - Date.now();
  if (emMs <= 0 || emMs > ESPERA_MAXIMA_MS) return;
  agendados.set(
    bloco.blocoId,
    setTimeout(() => {
      agendados.delete(bloco.blocoId);
      avisarFim(bloco.blocoId, bloco.titulo, bloco.minutos);
    }, emMs)
  );
}

export function cancelarFim(id: string): void {
  const t = agendados.get(id);
  if (t === undefined) return;
  clearTimeout(t);
  agendados.delete(id);
}
