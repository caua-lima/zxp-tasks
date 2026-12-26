// Todo cache deste app usa este prefixo — é o que permite limpar só o que é
// nosso na ativação, sem arriscar apagar um cache de outra coisa que algum
// dia exista sob esta mesma origem (o Cache API já é isolado por origem,
// mas nada garante que só este service worker cria caches aqui).
const PREFIX = "zxp-tasks-";
const CACHE = PREFIX + "v8";
/**
 * Páginas de marcos vêm prontas do servidor, com dado de saúde dentro. Ficam
 * num cache separado pra que sair da conta consiga apagar só elas.
 */
const PAGINAS = PREFIX + "paginas-v1";
const EH_MARCOS = /^\/(marcos|contagem|sono|ajuda|conquistas|temas|perfil)(\/|$)/;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add("/offline")).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE && k !== PAGINAS && k.startsWith(PREFIX))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
  if (event.data?.tipo === "limpar-paginas") event.waitUntil(caches.delete(PAGINAS));
});

/**
 * Navegação (o HTML do app) é network-first: cache-first aqui prendia o
 * usuário numa versão antiga do app pra sempre, já que o HTML nunca era
 * revalidado. O cache continua servindo como fallback offline.
 *
 * Assets com hash no nome (/_next/static/...) são imutáveis: cache-first.
 */
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Resposta de API é sempre da rede: dado velho é pior do que erro honesto.
  if (url.pathname.startsWith("/api/")) return;

  const marcos = EH_MARCOS.test(url.pathname);

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          // Só resposta de verdade vira fallback offline. Cachear um 404/500
          // faria a PRÓXIMA vez offline abrir a página de erro do servidor
          // em vez do app — trocar um problema passageiro por um permanente.
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            // `waitUntil` estende a vida do evento até a escrita terminar —
            // sem isso, o navegador podia encerrar o service worker logo
            // depois de `respondWith` resolver, cancelando a gravação no
            // meio e deixando o cache silenciosamente desatualizado.
            event.waitUntil(
              caches.open(marcos ? PAGINAS : CACHE).then((c) => c.put(request, copy))
            );
          }
          return res;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match(marcos ? "/offline" : "/"))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((res) => {
          if (res.ok && url.pathname.startsWith("/_next/static/")) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)));
          }
          return res;
        })
    )
  );
});

/**
 * Tocar na notificação traz o app pra frente em vez de abrir outra janela —
 * no celular, abrir uma segunda instância do PWA é desnorteante.
 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Avisos de marcos dizem pra onde ir; os de tarefas só trazem o app pra frente.
  const porAcao = {
    sos: "/ajuda?sos=1",
    marcos: "/marcos",
    contagem: "/contagem",
    conquistas: "/conquistas",
  };
  const destino = porAcao[event.action] || event.notification.data?.url || null;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (!("focus" in client)) continue;
        if (destino && "navigate" in client) {
          return client.focus().then((c) => c.navigate(destino)).catch(() => {});
        }
        return client.focus();
      }
      return self.clients.openWindow(destino || "/");
    })
  );
});

/**
 * Aviso vindo de outro aparelho (Web Push).
 *
 * Este handler roda mesmo com o app fechado — é o que faz "iniciei no PC"
 * chegar no celular. O `tag` é o mesmo dos avisos locais pra que um
 * substitua o outro em vez de empilhar dois cartões da mesma coisa.
 */
self.addEventListener("push", (event) => {
  let dados = { titulo: "ZXP Tasks", corpo: "" };
  try {
    if (event.data) dados = { ...dados, ...event.data.json() };
  } catch {
    // Carga que não é JSON não pode derrubar o aviso inteiro.
    if (event.data) dados.corpo = event.data.text();
  }

  // Despertador manda a própria etiqueta (uma por programação/dia/aviso) e
  // pede pra ficar na tela; o resto continua substituindo o aviso do bloco.
  event.waitUntil(
    self.registration.showNotification(dados.titulo, {
      body: dados.corpo,
      icon: "/manifest-icon-192",
      badge: "/manifest-icon-192",
      tag: typeof dados.tag === "string" ? dados.tag : "zxp-bloco-rodando",
      // Sem isto, um aviso que troca outro com a mesma etiqueta chega mudo.
      renotify: typeof dados.tag === "string" && dados.renovar === true,
      requireInteraction: dados.insistente === true || dados.urgente === true,
      vibrate:
        dados.insistente === true
          ? [400, 150, 400, 150, 400]
          : dados.urgente === true
            ? [220, 90, 220, 90, 320]
            : undefined,
      data: { url: typeof dados.url === "string" ? dados.url : null },
      // O Android mostra até dois botões; o iOS ignora o campo.
      actions: (Array.isArray(dados.acoes) ? dados.acoes : [])
        .slice(0, 2)
        .map((a) => ({ action: a.acao, title: a.titulo })),
    })
  );
});
