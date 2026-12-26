import { test } from "node:test";
import assert from "node:assert/strict";
import { SIMBOLOS, detectarHabito, iconePara, simboloDaContagem, simboloDoHabito, simboloDoMarco, simboloNaEdicao, simboloValido } from "./deteccao.ts";

const conferir = (casos: Record<string, string>, pegar: (t: string) => string) => {
  for (const [texto, esperado] of Object.entries(casos)) assert.equal(pegar(texto), esperado, texto);
};

test("roer unhas é a mão, escrito do jeito que for", () => {
  for (const t of ["Roer Unhas", "roer as unha", "Rore unhas", "Unhas", "parar de morder a unha", "UNHA"]) {
    assert.equal(detectarHabito(t).preset, "unhas", t);
    assert.equal(detectarHabito(t).emoji, "✋", t);
  }
  assert.equal(detectarHabito("Fazer as unhas").preset, "personalizado");
  assert.equal(simboloDoHabito("Fazer as unhas"), "💅");
});

test("hábito fora da lista de tipos também ganha símbolo próprio", () => {
  conferir(
    {
      "Procrastinação": "⏳",
      "Parar de procrastinar": "⏳",
      "Dormir tarde": "🌙",
      "Fast food": "🍔",
      "Ir pra academia": "🏋️",
      "Gastar dinheiro à toa": "💸",
      "Estalar os dedos": "🤞",
      "Arrancar cabelo": "💇",
      "Falar palavrão": "🤬",
      "Ler 10 páginas": "📖",
      "Beber mais água": "💧",
      "Uma coisa sem nome": "🔥",
    },
    (t) => simboloDoHabito(t)
  );
});

test("o símbolo é mais específico que o tipo do hábito", () => {
  assert.equal(detectarHabito("Refrigerante").preset, "acucar");
  assert.equal(detectarHabito("Refrigerante").emoji, "🥤");
  assert.equal(detectarHabito("Vinho").emoji, "🍷");
  assert.equal(simboloDoHabito("Aquele vício", "cigarro"), "🚭");
});

test("perdoa um erro de digitação em palavra comprida, e só nela", () => {
  assert.equal(detectarHabito("parar com cigaro").preset, "cigarro");
  assert.equal(detectarHabito("ciagrro").preset, "cigarro");
  assert.equal(detectarHabito("choclate").preset, "acucar");
  // Uma letra de distância, outro assunto.
  assert.equal(detectarHabito("dores nas costas").preset, "personalizado");
  for (const t of ["gostar de mim", "Juntar", "contar"]) assert.equal(simboloDoHabito(t), "🔥", t);
  assert.equal(iconePara("Juntar R$ 10.000"), "💰");
  assert.equal(detectarHabito("instagran").preset, "redes");
  assert.equal(detectarHabito("postar menos").preset, "redes");
});

test("palavra curta não casa dentro de outra", () => {
  assert.notEqual(iconePara("Maratona do Rio"), "🏖️");
  assert.equal(detectarHabito("Melhorar o ROI").preset, "personalizado");
  assert.equal(detectarHabito("Betania").preset, "personalizado");
  assert.equal(detectarHabito("Beber mais água").preset, "personalizado");
  // Começo igual, assunto outro.
  for (const t of ["Mentoria", "Massagem", "Balança", "Caminhão", "Atrás da meta"]) assert.equal(simboloDoHabito(t), "🔥", t);
});

test("o porquê só decide quando o título não diz nada", () => {
  assert.equal(detectarHabito("Roer unhas", "sempre que tomo café").preset, "unhas");
  assert.equal(detectarHabito("Largar o vício", "quero parar de fumar").preset, "cigarro");
});

test("contagem: evento primeiro, hábito depois, alvo por último", () => {
  conferir(
    { "Pagar 3 parcelas": "💰", "Viagem pro Rio": "✈️", "Aniversário da mãe": "🎂", "Cirurgia": "🏥", "Lançamento da mentoria": "🚀", "Roer unhas": "✋", "Dia D": "🎯" },
    (t) => iconePara(t)
  );
  assert.equal(iconePara("Dia D", "voo às 14h"), "✈️");
});

test("o que já estava guardado com símbolo genérico melhora sem mexer no banco", () => {
  assert.equal(simboloDoMarco({ emoji: "💅", titulo: "Roer Unhas", preset: "unhas" }), "✋");
  assert.equal(simboloDoMarco({ emoji: "🔥", titulo: "Procrastinar", preset: "personalizado" }), "⏳");
  assert.equal(simboloDaContagem({ emoji: "🎯", titulo: "Roer unhas" }), "✋");
  // O escolhido à mão fica.
  assert.equal(simboloDoMarco({ emoji: "🏆", titulo: "Roer Unhas", preset: "unhas" }), "🏆");
  assert.equal(simboloDaContagem({ emoji: "⭐", titulo: "Viagem" }), "⭐");
});

test("só dá pra guardar símbolo da lista, e os genéricos não estão nela", () => {
  assert.ok(simboloValido("✋"));
  for (const ruim of ["🔥", "🎯", "", "<b>", "abc"]) assert.equal(simboloValido(ruim), false, ruim);
  assert.equal(new Set(SIMBOLOS).size, SIMBOLOS.length);
});

test("na edição, o símbolo acompanha o nome só se era do app", () => {
  const auto = { antes: "✋", agora: "📖" };
  assert.equal(simboloNaEdicao(undefined, "✋", auto), "📖");
  assert.equal(simboloNaEdicao(undefined, "🏆", auto), "🏆");
  assert.equal(simboloNaEdicao(null, "🏆", auto), "📖");
  assert.equal(simboloNaEdicao("⭐", "✋", auto), "⭐");
});
