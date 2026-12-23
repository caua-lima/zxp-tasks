import { loadBoard, ResultadoDeCarga, ResultadoDeGravacao, saveBoard } from "./storage";
import { migrateBoard } from "./task-migrations";
import { Board } from "./types";

/**
 * O quadro guardado neste navegador e a BASE dele: a última versão que se sabe
 * estar igual à nuvem. A base é o que deixa a mescla distinguir "eu apaguei
 * isto" de "isto ainda não chegou aqui", então as duas só servem JUNTAS.
 *
 * O armazenamento é um só para todas as abas (e para o app instalado). Com a
 * base lida de lá a cada mescla, a tarefa criada numa aba entrava na base da
 * outra, que não a tinha na tela, concluía que tinha sido apagada e apagava na
 * nuvem. Aqui cada aba carrega a própria base, e quem salva o quadro salva o
 * par inteiro.
 */
const CHAVE_BASE = "tarefas-zxp:sync-base:v1";
const CHAVE_ABA = "tarefas-zxp:aba";

interface Base {
  uid: string;
  /** `null` = de quem é o quadro se sabe, mas a versão comum se perdeu. */
  board: Board | null;
}

function lerGuardada(): Base | null {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_BASE) ?? "null") as { uid?: unknown; board?: unknown } | null;
    if (typeof salvo?.uid !== "string") return null;
    return { uid: salvo.uid, board: salvo.board ? migrateBoard(salvo.board) : null };
  } catch {
    return null;
  }
}

function escrever(chave: string, valor: string): boolean {
  try {
    localStorage.setItem(chave, valor);
    return true;
  } catch {
    return false;
  }
}

export function criarQuadroDaAba(id: string) {
  let base: Base | null = null;
  let quadroSalvo = true;

  const parEhMeu = () => {
    try {
      return localStorage.getItem(CHAVE_ABA) === id;
    } catch {
      return false;
    }
  };

  /** A base que está lá é de outra aba: não pode ficar ao lado deste quadro. */
  function tomarOPar() {
    try {
      localStorage.removeItem(CHAVE_BASE);
    } catch {
      return;
    }
    if (base && !escrever(CHAVE_BASE, JSON.stringify(base))) {
      escrever(CHAVE_BASE, JSON.stringify({ uid: base.uid }));
    }
    escrever(CHAVE_ABA, id);
  }

  return {
    abrir(): ResultadoDeCarga {
      base = lerGuardada();
      return loadBoard();
    },

    salvar(board: Board): ResultadoDeGravacao {
      const resultado = saveBoard(board);
      quadroSalvo = resultado.ok;
      if (resultado.ok && !parEhMeu()) tomarOPar();
      return resultado;
    },

    /** De qual conta é o quadro desta aba; `null` se nunca sincronizou. */
    dono: (): string | null => base?.uid ?? null,

    /** Base de outra conta não serve de referência pra esta. */
    base: (uid: string): Board | null => (base?.uid === uid ? base.board : null),

    guardarBase(uid: string, board: Board) {
      base = { uid, board };
      // Falhou ou o quadro não coube: fica a base anterior, que combina com o
      // quadro que está guardado.
      if (quadroSalvo && parEhMeu()) escrever(CHAVE_BASE, JSON.stringify(base));
    },
  };
}

export type QuadroDaAba = ReturnType<typeof criarQuadroDaAba>;
