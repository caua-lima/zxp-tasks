import { QuadroDaAba } from "./quadro-da-aba";
import { assinatura } from "./sync-merge";
import { migrateBoard } from "./task-migrations";
import { Board } from "./types";

export interface Linha {
  data: unknown;
  updated_at: string;
}

/** O que a sincronia precisa da tabela. Erro de rede é exceção, nunca `null`. */
export interface TabelaDeQuadros {
  ler(uid: string): Promise<Linha | null>;
  /** Grava só se a linha ainda tiver este carimbo. `null` = alguém gravou antes. */
  trocar(uid: string, linha: Linha, carimbo: string): Promise<string | null>;
  /** Cria a linha. `null` = já existia. */
  criar(uid: string, linha: Linha): Promise<string | null>;
}

export interface VersaoDaNuvem {
  board: Board;
  marca: string;
  carimbo: string;
  /** Em que ponto da conversa com a nuvem esta leitura foi pedida. */
  pedidaEm: number;
}

/**
 * `undefined` não existe em JSON: sem isto, um campo opcional viraria `null` no
 * jsonb e a migração teria que tratar depois.
 */
const sanitizar = (board: Board): unknown => JSON.parse(JSON.stringify(board));

/**
 * A conversa desta aba com a linha dela na nuvem.
 *
 * Toda gravação diz de qual versão partiu. Se outro aparelho gravou no meio, a
 * nuvem recusa e devolve o que está lá, pra ser mesclado antes de tentar de
 * novo. Sem isso, o celular que voltava a ter sinal mandava o quadro inteiro
 * por cima do que tinha sido feito no computador.
 */
export function criarSincronia(tabela: TabelaDeQuadros, aba: QuadroDaAba) {
  let marca: string | null = null;
  let carimbo: string | null = null;
  /** Muda quando esta aba adota uma versão da nuvem ou troca de conta. */
  let adocoes = 0;
  /** Muda também quando um envio é confirmado. */
  let passos = 0;
  /** Carimbos escritos por esta aba: o tempo real devolve as próprias escritas. */
  const meus = new Set<number>();

  const versaoDe = (linha: Linha, pedidaEm: number): VersaoDaNuvem => ({
    board: migrateBoard(linha.data),
    marca: assinatura(linha.data),
    carimbo: linha.updated_at,
    pedidaEm,
  });

  async function ler(uid: string): Promise<VersaoDaNuvem | null> {
    const pedidaEm = passos;
    const linha = await tabela.ler(uid);
    return linha?.data ? versaoDe(linha, pedidaEm) : null;
  }

  return {
    ler,

    /** Aviso do tempo real. `null` quando é eco do que saiu daqui. */
    recebida(linha: Linha): VersaoDaNuvem | null {
      if (meus.has(Date.parse(linha.updated_at))) return null;
      const versao = versaoDe(linha, passos);
      if (versao.marca !== marca) return versao;
      carimbo = versao.carimbo;
      return null;
    },

    /**
     * Passa a partir desta versão. `false` = a resposta é mais velha do que algo
     * que já aconteceu aqui, e usá-la desfaria o que acabou de ser enviado.
     */
    adotar(uid: string, versao: VersaoDaNuvem): boolean {
      if (versao.pedidaEm !== passos) return false;
      adocoes++;
      passos++;
      marca = versao.marca;
      carimbo = versao.carimbo;
      aba.guardarBase(uid, versao.board);
      return true;
    },

    /** Saiu da conta ou da tela: nada pedido antes disto vale mais. */
    encerrar() {
      adocoes++;
      passos++;
      marca = null;
      carimbo = null;
    },

    /** Guarde ao desenhar o quadro e devolva em `enviar`. */
    momento: () => adocoes,

    /**
     * Envia o quadro. Devolve a versão da nuvem quando outro aparelho gravou
     * antes: nada foi escrito, e ela precisa ser mesclada.
     */
    async enviar(uid: string, board: Board, momento: number): Promise<VersaoDaNuvem | null> {
      // Chegou versão nova depois que este quadro foi desenhado: ele não a contém.
      if (momento !== adocoes) return null;
      const data = sanitizar(board);
      const nova = assinatura(data);
      if (nova === marca) return null;

      const linha = { data, updated_at: new Date().toISOString() };
      meus.add(Date.parse(linha.updated_at));
      if (meus.size > 50) meus.delete(meus.values().next().value!);

      const gravado = carimbo ? await tabela.trocar(uid, linha, carimbo) : await tabela.criar(uid, linha);
      if (gravado === null) {
        const atual = await ler(uid);
        if (atual) return atual;
        if (momento === adocoes) carimbo = null;
        throw new Error("O quadro não está mais na nuvem.");
      }
      // Só vale como sincronizado DEPOIS de a nuvem confirmar.
      if (momento === adocoes) {
        passos++;
        marca = nova;
        carimbo = gravado;
        aba.guardarBase(uid, board);
      }
      return null;
    },
  };
}

export type Sincronia = ReturnType<typeof criarSincronia>;
