import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import webpush from "web-push";

/**
 * O motor inteiro, com banco e serviço de push de mentira. `db.ts` reaproveita o
 * cliente que estiver em `globalThis.prisma`, então basta pôr o falso ali antes
 * de importar.
 */
type Linha = Record<string, unknown>;
const br = (texto: string) => new Date(`${texto}:00-03:00`);

let usuario: Linha;
let marcos: Linha[];
let contagens: Linha[];
let desde: Linha[];
let recaidas: { marcoId: string; quando: Date }[];
let enviadas: { id: string; refId: string; chave: string; ciclo: Date; titulo: string }[];
let chegaram: { titulo: string; corpo: string; tag: string; renovar?: boolean }[];
/** o que o serviço de push responde: null = aceita */
let falha: { statusCode?: number } | null;
let serial = 0;

(globalThis as { prisma?: unknown }).prisma = {
  user: {
    findUnique: async () => ({ ...usuario, marcos, contagens, _count: { inscricoes: 1 } }),
    findMany: async () => [{ id: "u" }],
  },
  enviada: {
    findMany: async ({ where }: { where: { refId: string; ciclo: Date } }) =>
      enviadas.filter((e) => e.refId === where.refId && +e.ciclo === +where.ciclo),
    create: async ({ data }: { data: (typeof enviadas)[number] }) => {
      if (enviadas.some((e) => e.refId === data.refId && e.chave === data.chave && +e.ciclo === +data.ciclo)) throw new Error("unique");
      const linha = { ...data, id: String(++serial) };
      enviadas.push(linha);
      return linha;
    },
    delete: async ({ where }: { where: { id: string } }) => void (enviadas = enviadas.filter((e) => e.id !== where.id)),
  },
  inscricao: {
    findMany: async () => [{ id: "i", endpoint: "https://push.exemplo/1", p256dh: "p", auth: "a" }],
    update: async () => ({}),
    delete: async () => ({}),
  },
  recaida: { findMany: async () => recaidas },
  acompanhamento: { findMany: async () => desde },
  tratamento: { findMany: async () => [] },
};
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "publica";
process.env.VAPID_PRIVATE_KEY = "privada";
webpush.setVapidDetails = () => undefined;
webpush.sendNotification = (async (_destino: unknown, carga: string) => {
  if (falha) throw falha;
  chegaram.push(JSON.parse(carga));
}) as unknown as typeof webpush.sendNotification;

const marco = (id: string, m: Linha): Linha => ({
  id, titulo: "Roer Unhas", preset: "unhas", emoji: "💅", cicloInicio: br("2026-12-01T10:00"), melhorMs: BigInt(0), unidadesPorDia: null, gastoDiario: null, ...m,
});

async function rodar(quando: string) {
  chegaram = [];
  const { processarUsuario } = await import("./motor.ts");
  await processarUsuario("u", br(quando));
  return chegaram;
}

beforeEach(() => {
  usuario = {
    id: "u", nome: "Pessoa Teste", timezone: "America/Sao_Paulo",
    notifMarcos: true, notifResumoDiario: false, notifFoco: false, notifNoite: false, horaResumo: 8, horaFoco: 12, horaNoite: 21,
  };
  marcos = [marco("a", {})];
  contagens = [];
  desde = [];
  recaidas = [];
  enviadas = [];
  falha = null;
});

test("marco batido toca uma vez, e o seguinte não troca o anterior calado", async () => {
  const [um] = await rodar("2026-12-02T10:05");
  assert.ok(um.titulo.startsWith("✋"));
  assert.equal(um.renovar, true);
  assert.deepEqual(await rodar("2026-12-02T10:10"), []);
  const [tres] = await rodar("2026-12-04T10:05");
  assert.notEqual(tres.tag, um.tag);
});

test("falha passageira: tenta de novo no próximo minuto em vez de perder o aviso", async () => {
  falha = { statusCode: 503 };
  assert.deepEqual(await rodar("2026-12-02T10:05"), []);
  assert.equal(enviadas.length, 0);
  falha = {};
  await rodar("2026-12-02T10:10");
  falha = null;
  assert.equal((await rodar("2026-12-02T10:15")).length, 1);
});

test("recusa definitiva não fica tentando para sempre", async () => {
  falha = { statusCode: 403 };
  await rodar("2026-12-02T10:05");
  falha = null;
  assert.deepEqual(await rodar("2026-12-02T10:10"), []);
});

test("marco das 3h chega às 7h", async () => {
  marcos = [marco("a", { cicloInicio: br("2026-12-01T03:00") })];
  assert.deepEqual(await rodar("2026-12-02T03:05"), []);
  assert.equal((await rodar("2026-12-02T07:00")).length, 1);
});

test("meio-dia e noite falam de todos os marcos", async () => {
  Object.assign(usuario, { notifMarcos: false, notifFoco: true, notifNoite: true });
  marcos.push(marco("b", { titulo: "Procrastinar", preset: "personalizado", emoji: "🔥" }));
  const [foco] = await rodar("2026-12-02T12:05");
  assert.match(foco.corpo, /sem roer/);
  assert.match(foco.corpo, /firme/);
  const [noite] = await rodar("2026-12-02T21:05");
  assert.match(noite.corpo, /✋ .*sem roer\n⏳ .*firme/);
});

test("hora difícil e contagem desde saem no horário certo", async () => {
  enviadas = ["1d", "3d", "7d", "10d", "14d"].map((chave) => ({ id: chave, refId: "a", chave, ciclo: br("2026-12-01T10:00"), titulo: "" }));
  recaidas = ["2026-11-20T22:10", "2026-11-24T22:30", "2026-12-01T22:50"].map((q) => ({ marcoId: "a", quando: br(q) }));
  const [apoio] = await rodar("2026-12-18T21:40");
  assert.match(apoio.titulo, /costuma apertar/);
  assert.deepEqual(await rodar("2026-12-18T21:45"), []);

  desde = [{ id: "d", titulo: "Mentoria", categoria: "projeto", emoji: "🎯", inicio: br("2026-12-12T15:00") }];
  assert.deepEqual(await rodar("2026-12-19T06:00"), []);
  assert.match((await rodar("2026-12-19T08:05"))[0].titulo, /1 semana: Mentoria/);
  assert.deepEqual(await rodar("2026-12-19T08:10"), []);
});

test("contagem que chegou há dias não toca atrasada", async () => {
  marcos = [];
  contagens = [{ id: "c", titulo: "Viagem", emoji: "🎯", descricao: null, alvo: br("2026-12-02T09:00"), criadoEm: br("2026-11-01T09:00"), notificar: true, avisoDiario: true, horaAviso: 12, avisos: [] }];
  assert.match((await rodar("2026-12-02T09:05"))[0].titulo, /^✈️ CHEGOU O DIA/);
  enviadas = [];
  assert.deepEqual(await rodar("2026-12-05T09:05"), []);
});
