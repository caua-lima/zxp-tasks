/**
 * Deduz coisas a partir do que a pessoa escreveu, para ela não ter que
 * escolher de uma lista: o símbolo (de marco e de contagem) e o tipo de hábito
 * do marco (que é o que carrega a linha do tempo certa).
 *
 * Como um termo casa:
 *   - palavra inteira, sem acento nem maiúscula: "mar" não dispara em "maratona";
 *   - "procrastin*" casa pelo começo: procrastinar, procrastinação, procrastinando;
 *   - termo de várias palavras casa em qualquer ordem e com recheio no meio:
 *     "roer unha*" vale para "roer as unhas";
 *   - se nada casou assim, uma segunda passada perdoa UM erro de digitação em
 *     palavra comprida ("cigaro"). Palavra curta não: "dores" não é "doces".
 */
import { PRESETS } from "./habitos.ts";
import { distancia, normalizar } from "./conhecimento/indice.ts";

type Regra = readonly [resultado: string, termos: readonly string[]];

const COMPRIDA = 6;
/**
 * Letra faltando ou sobrando quase sempre é erro ("cigaro"). Letra TROCADA em
 * palavra média costuma ser outra palavra: juntar/jantar, gostar/gastar.
 */
const COMPRIDA_PARA_TROCA = 8;
/** Palavra certa que mesmo assim fica a uma letra de um termo. */
const NAO_E_ERRO = new Set(["caminhao"]);

/** "ciagrro" e "cigarro" são vizinhas trocadas: para quem digita, é um erro só. */
function trocaDeVizinhas(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const i = [...a].findIndex((c, k) => c !== b[k]);
  return i >= 0 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

function palavraCasa(palavra: string, alvo: string, perdoar: boolean): boolean {
  const comeco = alvo.endsWith("*");
  const t = comeco ? alvo.slice(0, -1) : alvo;
  if (palavra === t || (comeco && palavra.startsWith(t))) return true;
  if (!perdoar || palavra.length < COMPRIDA || t.length < COMPRIDA) return false;
  if (palavra[0] !== t[0] || NAO_E_ERRO.has(palavra)) return false;
  const p = comeco ? palavra.slice(0, t.length) : palavra;
  if (trocaDeVizinhas(p, t)) return true;
  return (p.length !== t.length || t.length >= COMPRIDA_PARA_TROCA) && distancia(p, t, 1) <= 1;
}

function casa(palavras: string[], termo: string, perdoar: boolean): boolean {
  return termo.split(" ").every((alvo) => palavras.some((p) => palavraCasa(p, alvo, perdoar)));
}

/** A primeira regra que casar ganha, então a mais específica vem antes. */
function procurar(texto: string, regras: readonly Regra[]): string | null {
  const palavras = normalizar(texto).split(" ").filter(Boolean);
  if (palavras.length === 0) return null;
  for (const perdoar of [false, true]) {
    for (const [resultado, termos] of regras) {
      if (termos.some((t) => casa(palavras, t, perdoar))) return resultado;
    }
  }
  return null;
}

/* ------------------------------ dicionários ------------------------------- */

/** "Fazer as unhas" é manicure; o resto que fala de unha é roer. */
const MANICURE = ["fazer unha*", "pintar unha*", "unha* gel", "alongamento unha*", "manicure", "pedicure", "esmalt*"];
/** Beber água é o contrário de parar de beber. */
const AGUA = ["agua", "hidrat*"];
const ROER = ["unha*", "roer", "roendo", "onicofagia", "cuticula*"];

/** Hábitos, pelo que a pessoa vê quando pensa neles. */
const SIMBOLOS_DE_HABITO: readonly Regra[] = [
  ["💅", MANICURE],
  ["✋", ROER],
  ["💧", AGUA],
  ["💨", ["vape*", "pod", "juul", "ignite", "cigarro eletronico", "vaporizador"]],
  ["🚭", ["fum*", "cigarro*", "nicotina", "tabaco", "maco", "narguile", "charuto"]],
  ["🌿", ["maconha", "baseado", "beck", "cannabis"]],
  ["🍷", ["vinho*"]],
  ["🍺", ["beber", "bebida*", "bebo", "bebendo", "alcool*", "cerveja*", "chopp", "vodka", "whisky", "cachaca", "gin"]],
  ["🥤", ["refri", "refrigerante*", "coca", "coca cola", "energetico*", "red bull", "monster", "suco*"]],
  ["☕", ["cafe", "cafezinho", "cafeina"]],
  ["🍫", ["chocolate*"]],
  ["🍔", ["fast food", "hamburguer*", "lanche*", "mcdonald*", "ifood", "delivery", "fritura*", "besteira*"]],
  ["🍕", ["pizza*"]],
  ["🍞", ["pao", "paes", "gluten", "massa", "massas", "carboidrato*"]],
  ["🥩", ["carne", "carnes"]],
  ["🍬", ["acucar*", "doce", "doces", "sobremesa*", "bala", "balas", "ultraprocessado*"]],
  ["🥗", ["dieta", "emagrec*", "alimentacao", "comer melhor", "comer bem", "comer saudavel", "salada*", "fruta*", "verdura*", "jejum"]],
  ["🍽️", ["comer", "compulsao alimentar", "beliscar", "gula"]],
  ["🎰", ["apostar", "aposta", "apostas", "bet", "bets", "cassino*", "tigrinho", "blaze", "jogo bicho", "loteria"]],
  ["🎮", ["videogame*", "video game*", "jogar", "jogos", "game*", "lol", "free fire", "playstation", "xbox"]],
  ["📺", ["netflix", "televisao", "tv", "serie*", "maratonar", "youtube"]],
  ["📵", ["rede* social*", "redes sociais", "instagram", "insta", "tiktok", "twitter", "facebook", "reels", "scroll", "celular", "tela*", "whatsapp", "postar", "doomscroll*"]],
  ["💸", ["gastar", "gasto*", "comprar", "compras", "cartao credito", "shopee", "shein", "impulso", "divida*", "parcelar"]],
  ["💰", ["economizar", "guardar dinheiro", "juntar r", "poupar", "investir", "dinheiro", "reais"]],
  ["🌙", ["dormir tarde", "madrugada*", "virar noite", "insonia", "dormir", "sono"]],
  ["⏰", ["acordar", "atraso*", "atrasar", "atrasad*", "soneca", "despertador", "pontual*", "cedo"]],
  ["⏳", ["procrastin*", "enrolar", "enrolacao", "adiar", "deixar depois", "preguica"]],
  ["🏋️", ["academia", "muscul*", "treino*", "treinar", "crossfit", "malhar"]],
  ["🏃", ["correr", "corrida*", "caminhar", "caminhada*", "caminhando", "sedentari*", "exercicio*", "cardio"]],
  ["🚴", ["pedalar", "bike", "bicicleta", "ciclismo"]],
  ["🏊", ["nadar", "natacao"]],
  ["🥋", ["jiu jitsu", "judo", "karate", "muay thai", "boxe", "luta"]],
  ["⚽", ["futebol", "pelada"]],
  ["🧘", ["medit*", "yoga", "ioga", "respir*", "ansiedade", "ansios*", "estress*", "stress*", "calma"]],
  ["📖", ["ler", "leitura*", "livro*", "biblia"]],
  ["📚", ["estud*", "curso*", "ingles", "idioma*", "aula*"]],
  ["🙏", ["orar", "oracao", "rezar", "igreja", "missa", "gratidao", "deus"]],
  ["✍️", ["escrev*", "diario", "journal*"]],
  ["🤬", ["xing*", "palavrao", "palavroes"]],
  ["😤", ["raiva", "irrit*", "gritar", "briga", "brigas", "brigar", "brigando", "discut*", "pavio"]],
  ["🤥", ["mentir", "mentira*", "mentindo"]],
  ["🗣️", ["reclam*", "fofoc*", "falar mal", "interromper"]],
  ["💔", ["ex", "stalkear", "mandar mensagem ex", "termino", "ciume*"]],
  ["🦷", ["dente*", "bruxismo", "fio dental", "escovar", "ranger"]],
  ["💇", ["cabelo*", "tricotilomania", "barba"]],
  ["🩹", ["casquinha*", "espinha*", "cutucar", "arrancar pele", "cocar"]],
  ["🤞", ["estalar", "dedo*"]],
  ["🪑", ["postura", "coluna"]],
  ["🧹", ["arrum*", "limpar", "limpeza", "bagunca", "organiz*", "louca"]],
  ["💼", ["trabalhar demais", "workaholic", "trabalh*", "hora extra", "horas extras"]],
  ["🎸", ["violao", "guitarra", "piano", "tocar", "musica*", "cantar"]],
  ["☀️", ["sol", "rotina manha", "manha"]],
  ["🐶", ["cachorro*", "gato", "gatos", "pet", "passear"]],
  ["🧴", ["skincare", "pele", "protetor solar", "creme"]],
  ["💊", ["remedio*", "medicament*", "automedic*", "rivotril", "vitamina*", "creatina"]],
];

/** Datas e eventos, para a contagem regressiva. */
const SIMBOLOS_DE_EVENTO: readonly Regra[] = [
  ["✈️", ["viagem", "viajar", "voo", "aviao", "passagem", "embarque", "ferias", "trip", "eurotrip", "intercambio"]],
  ["🏖️", ["praia", "litoral", "mar", "resort", "cruzeiro", "ilha"]],
  ["❤️", ["namoro", "encontro", "date", "reencontro"]],
  ["🎂", ["aniversario", "niver", "bday", "fazer anos"]],
  ["💍", ["casamento", "noivado", "casar", "noiva", "noivo", "bodas"]],
  ["👶", ["bebe", "nascimento", "gravidez", "parto", "gestacao", "cha bebe"]],
  ["🎓", ["formatura", "faculdade", "colar grau", "tcc", "defesa", "diploma"]],
  ["📝", ["prova", "provas", "vestibular", "enem", "concurso", "exame", "simulado", "redacao"]],
  ["🏠", ["mudanca", "casa nova", "apartamento", "reforma", "chaves", "imovel"]],
  ["🚗", ["carro", "cnh", "habilitacao", "veiculo"]],
  ["🏍️", ["moto"]],
  ["🎄", ["natal", "ceia"]],
  ["🎆", ["ano novo", "reveillon", "virada"]],
  ["🎭", ["carnaval"]],
  ["🎉", ["festa", "comemoracao", "confraternizacao"]],
  ["🎤", ["show", "festival", "rock in rio", "concerto", "turne"]],
  ["🎮", ["jogo novo", "game"]],
  ["⚽", ["jogo", "futebol", "campeonato", "copa", "classico"]],
  ["🏥", ["cirurgia", "operacao", "internacao", "hospital"]],
  ["🩺", ["consulta", "medico", "medica", "dentista", "exame sangue", "retorno", "clinica"]],
  ["🚀", ["lancamento", "lancar", "inauguracao", "estreia site"]],
  ["💼", ["entrevista", "emprego", "trabalho", "apresentacao", "entrega", "deadline", "prazo"]],
  ["💰", ["pagamento", "salario", "divida", "quitar", "parcela", "boleto", "decimo"]],
  ["🏃", ["corrida", "maratona", "treino", "academia", "competicao", "meia maratona"]],
  ["🎬", ["filme", "serie", "estreia", "cinema", "temporada"]],
  ["🐶", ["cachorro", "gato", "pet", "adocao"]],
  ["⛺", ["camping", "trilha", "acampamento", "montanha"]],
  ["🍖", ["churrasco", "almoco", "jantar"]],
  ["📅", ["reuniao", "compromisso", "agenda", "evento"]],
];

/* ------------------------------- símbolos --------------------------------- */

export const SIMBOLO_PADRAO_MARCO = "🔥";
export const SIMBOLO_PADRAO_CONTAGEM = "🎯";

/** Símbolo de um hábito. `preset` decide quando o texto não diz nada conhecido. */
export function simboloDoHabito(titulo: string, preset = "personalizado"): string {
  const doTexto = procurar(titulo, SIMBOLOS_DE_HABITO);
  if (doTexto) return doTexto;
  const p = PRESETS.find((x) => x.id === preset);
  if (p && p.id !== "personalizado") return p.emoji;
  return procurar(titulo, SIMBOLOS_DE_EVENTO) ?? SIMBOLO_PADRAO_MARCO;
}

/** Símbolo de uma contagem, deduzido do título (e da descrição, se ele não disser). */
export function iconePara(titulo: string, descricao?: string | null): string {
  for (const texto of [titulo, descricao ?? ""]) {
    const achado = procurar(texto, SIMBOLOS_DE_EVENTO) ?? procurar(texto, SIMBOLOS_DE_HABITO);
    if (achado) return achado;
  }
  return SIMBOLO_PADRAO_CONTAGEM;
}

/**
 * O símbolo que a tela mostra. Marco criado antes guardou o esmalte ou a chama
 * genérica; esses dois são refeitos na leitura, sem mexer no banco. Qualquer
 * outro foi escolhido (pelo app já esperto ou pela pessoa) e fica.
 */
export function simboloDoMarco(m: { emoji: string; titulo: string; preset: string }): string {
  const antigo = m.emoji === SIMBOLO_PADRAO_MARCO || (m.emoji === "💅" && m.preset === "unhas");
  return antigo || !m.emoji ? simboloDoHabito(m.titulo, m.preset) : m.emoji;
}

/** O mesmo, para contagem guardada com o alvo genérico. */
export function simboloDaContagem(c: { emoji: string; titulo: string; descricao?: string | null }): string {
  return !c.emoji || c.emoji === SIMBOLO_PADRAO_CONTAGEM ? iconePara(c.titulo, c.descricao) : c.emoji;
}

/**
 * O que mostrar enquanto se edita: o escolhido agora (null = "Automático"), ou,
 * se a pessoa não mexeu no símbolo, o que já estava. Esse só acompanha o nome
 * novo se tinha vindo do próprio app.
 */
export function simboloNaEdicao(
  escolha: string | null | undefined,
  guardado: string,
  automatico: { antes: string; agora: string }
): string {
  if (escolha !== undefined) return escolha ?? automatico.agora;
  return guardado === automatico.antes ? automatico.agora : guardado;
}

/** Tudo que dá pra escolher à mão: o que o app conhece, sem os dois genéricos. */
export const SIMBOLOS: readonly string[] = [
  ...new Set([...SIMBOLOS_DE_HABITO, ...SIMBOLOS_DE_EVENTO].map(([s]) => s).concat("🧠", "💪", "⭐", "🛑", "🏆", "💙")),
];

/** O servidor só guarda símbolo da lista: texto solto não vira ícone. */
export const simboloValido = (s: string): boolean => SIMBOLOS.includes(s);

/* --------------------------- tipo do hábito ------------------------------ */

const HABITOS: readonly Regra[] = [
  // Reconhecidos justamente para NÃO virar um dos tipos abaixo.
  ["", [...MANICURE, ...AGUA]],
  ["unhas", [...ROER, "morder unha*"]],
  ["vape", ["vape*", "pod", "juul", "ignite", "cigarro eletronico", "vaporizador"]],
  ["cigarro", ["fumar", "fumando", "fumo", "fumante", "cigarro*", "nicotina", "tabaco", "maco"]],
  ["alcool", ["beber", "bebida*", "bebo", "bebendo", "alcool*", "cerveja*", "chopp", "vodka", "whisky", "cachaca", "vinho*"]],
  ["acucar", ["acucar*", "doce", "doces", "chocolate*", "refri", "refrigerante*", "sobremesa*", "besteira*", "ultraprocessado*"]],
  ["pornografia", ["pornografia", "porno", "masturba*", "nofap", "conteudo adulto"]],
  ["redes", ["rede* social*", "instagram", "insta", "tiktok", "celular", "twitter", "facebook", "scroll", "tela*", "reels", "postar"]],
  ["apostas", ["apostar", "aposta", "apostas", "bet", "cassino*", "tigrinho", "jogo bicho", "blaze", "bets"]],
  ["cafeina", ["cafeina", "cafe", "energetico*", "red bull", "monster", "coca"]],
];

export type Deteccao = {
  preset: string;
  rotulo: string;
  emoji: string;
  totalMarcos: number;
  /** false = não reconheceu e caiu no genérico */
  reconhecido: boolean;
};

/**
 * Descobre de qual hábito a pessoa está falando. O título manda; o porquê só
 * entra se ele não disser nada, porque lá cabe qualquer assunto.
 */
export function detectarHabito(titulo: string, porque?: string | null): Deteccao {
  const id = procurar(titulo, HABITOS) ?? procurar(porque ?? "", HABITOS);
  const p = PRESETS.find((x) => x.id === (id || "personalizado"))!;
  return {
    preset: p.id,
    rotulo: id ? p.rotulo : "Hábito personalizado",
    emoji: simboloDoHabito(titulo, p.id),
    totalMarcos: p.marcos.length,
    reconhecido: !!id,
  };
}
