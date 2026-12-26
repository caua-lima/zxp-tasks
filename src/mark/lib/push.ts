import webpush from "web-push";
import { prisma } from "@/mark/lib/db";

export function chavePublica(): string | undefined {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
}

let configurado = false;

function configurar() {
  if (configurado) return;
  const pub = chavePublica();
  const priv = process.env.VAPID_PRIVATE_KEY;
  const contato = process.env.VAPID_SUBJECT || "mailto:contato@example.com";
  if (!pub || !priv) {
    throw new Error(
      "Chaves VAPID ausentes. Defina NEXT_PUBLIC_VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY."
    );
  }
  webpush.setVapidDetails(contato, pub, priv);
  configurado = true;
}

export type Payload = {
  titulo: string;
  corpo: string;
  url?: string;
  tag?: string;
  /** toca de novo mesmo que troque um aviso com a mesma etiqueta que ficou na tela */
  renovar?: boolean;
  /** vibra e mantém a notificação na tela até interação */
  urgente?: boolean;
  /** botões da notificação; o Android mostra, o iOS ignora em silêncio */
  acoes?: { acao: string; titulo: string }[];
};

export type Entrega = {
  entregues: number;
  /** falhas que podem passar sozinhas (rede, serviço fora do ar): vale tentar de novo */
  passageiras: number;
};

/** Recusa definitiva não adianta repetir; sem status é rede que caiu. */
const ehPassageira = (status: number | undefined) =>
  status === undefined || status === 408 || status === 429 || status >= 500;

/**
 * Envia para todos os dispositivos do usuário. Assinaturas mortas (404/410)
 * são removidas do banco automaticamente.
 */
export async function enviarPush(userId: string, payload: Payload): Promise<Entrega> {
  configurar();

  const inscricoes = await prisma.inscricao.findMany({ where: { userId } });
  if (inscricoes.length === 0) return { entregues: 0, passageiras: 0 };

  const corpo = JSON.stringify(payload);
  let entregues = 0;
  let passageiras = 0;

  await Promise.all(
    inscricoes.map(async (i) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: i.endpoint,
            keys: { p256dh: i.p256dh, auth: i.auth },
          },
          corpo,
          // Sempre alta: em "normal" o Android segura o aviso até alguém pegar o celular.
          { TTL: 60 * 60 * 12, urgency: "high" }
        );
        entregues++;
        await prisma.inscricao.update({ where: { id: i.id }, data: { usadaEm: new Date() } }).catch(() => {});
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.inscricao.delete({ where: { id: i.id } }).catch(() => {});
        } else {
          if (ehPassageira(status)) passageiras++;
          console.error("[push] falha ao enviar", status, (e as Error).message);
        }
      }
    })
  );

  return { entregues, passageiras };
}
