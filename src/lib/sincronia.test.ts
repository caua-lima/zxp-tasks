import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { criarQuadroDaAba } from "./quadro-da-aba";
import { criarSincronia, Linha, TabelaDeQuadros } from "./sincronia";
import { sincronizarQuadros } from "./sync-merge";
import { Board, emptyBoard, Task } from "./types";

const EM = "2026-12-23T10:00:00.000Z";
const tarefa = (id: string, over: Partial<Task> = {}): Task => ({
  id, topicId: "p", title: id, description: "", status: "todo", priority: "medium",
  tags: [], checklist: [], createdAt: EM, updatedAt: EM, ...over,
});
const quadro = (...ids: string[]): Board => ({
  ...emptyBoard(),
  topics: [{ id: "p", name: "Projeto", color: "#000", createdAt: EM }],
  tasks: ids.map((id) => tarefa(id)),
});
const ids = (b: Board) => b.tasks.map((t) => t.id).sort();

/** Navegador de mentira: um armazenamento só, dividido por todas as abas. */
function navegador() {
  const guardado = new Map<string, string>();
  let limite = Infinity;
  const localStorage = {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limite) throw new DOMException("cheio", "QuotaExceededError");
      guardado.set(k, v);
    },
    removeItem: (k: string) => void guardado.delete(k),
  };
  return { localStorage, encher: (n: number) => (limite = n) };
}

function nuvem() {
  const linhas = new Map<string, Linha>();
  let relogio = 0;
  let queda = false;
  let gravacoes = 0;
  const gravar = (uid: string, linha: Linha) => {
    // O carimbo do Postgres volta escrito de outro jeito que o enviado.
    const updated_at = `2026-12-23T10:00:00.${String(++relogio).padStart(6, "0")}+00:00`;
    linhas.set(uid, { data: structuredClone(linha.data), updated_at });
    gravacoes++;
    return updated_at;
  };
  const rede = () => {
    if (queda) throw new Error("sem internet");
  };
  const tabela: TabelaDeQuadros = {
    ler: async (uid) => (rede(), structuredClone(linhas.get(uid) ?? null)),
    trocar: async (uid, linha, carimbo) => (rede(), linhas.get(uid)?.updated_at === carimbo ? gravar(uid, linha) : null),
    criar: async (uid, linha) => (rede(), linhas.has(uid) ? null : gravar(uid, linha)),
  };
  return {
    tabela,
    por: (uid: string, b: Board) => gravar(uid, { data: b, updated_at: "" }),
    linha: (uid: string) => linhas.get(uid)!,
    quadro: (uid: string) => linhas.get(uid)!.data as Board,
    cair: (v: boolean) => (queda = v),
    gravacoes: () => gravacoes,
  };
}

/** Uma aba aberta, com os mesmos passos que o AppContext dá. */
function abrirAba(tabela: TabelaDeQuadros, uid: string) {
  const aba = criarQuadroDaAba(Math.random().toString(36));
  const sinc = criarSincronia(tabela, aba);
  let tela = aba.abrir().board;
  const mudar = (b: Board) => {
    tela = b;
    aba.salvar(b);
  };
  const juntar = (versao: Awaited<ReturnType<typeof sinc.ler>>) => {
    if (!versao) return true;
    const base = aba.base(uid);
    if (!sinc.adotar(uid, versao)) return false;
    mudar(sincronizarQuadros(tela, base, versao.board));
    return true;
  };
  return {
    aba, sinc, mudar, juntar,
    tela: () => tela,
    reler: async () => juntar(await sinc.ler(uid)),
    async enviar() {
      for (let i = 0; i < 5; i++) {
        const maisNova = await sinc.enviar(uid, tela, sinc.momento());
        if (!maisNova) return;
        juntar(maisNova);
      }
      assert.fail("o envio não se acertou com a nuvem");
    },
  };
}

function usar(n: ReturnType<typeof navegador>) {
  Object.assign(globalThis, { window: n, localStorage: n.localStorage });
}

describe("duas abas no mesmo navegador", () => {
  beforeEach(() => usar(navegador()));

  test("tarefa criada numa aba não é apagada pela outra", async () => {
    const n = nuvem();
    n.por("u", quadro("A"));
    const um = abrirAba(n.tabela, "u");
    await um.reler();
    const dois = abrirAba(n.tabela, "u");
    await dois.reler();

    um.mudar({ ...um.tela(), tasks: [...um.tela().tasks, tarefa("NOVA")] });
    await um.enviar();
    await dois.reler();
    await dois.enviar();

    assert.deepEqual(ids(dois.tela()), ["A", "NOVA"]);
    assert.deepEqual(ids(n.quadro("u")), ["A", "NOVA"]);
  });

  test("o que uma aba apaga some da outra e da nuvem", async () => {
    const n = nuvem();
    n.por("u", quadro("A", "B"));
    const um = abrirAba(n.tabela, "u");
    await um.reler();
    const dois = abrirAba(n.tabela, "u");
    await dois.reler();

    um.mudar(quadro("A"));
    await um.enviar();
    await dois.reler();
    await dois.enviar();

    assert.deepEqual(ids(dois.tela()), ["A"]);
    assert.deepEqual(ids(n.quadro("u")), ["A"]);
  });

  test("quadro e base guardados são sempre da mesma aba", async () => {
    const n = nuvem();
    n.por("u", quadro("A"));
    const um = abrirAba(n.tabela, "u");
    await um.reler();
    const dois = abrirAba(n.tabela, "u");
    await dois.reler();
    um.mudar(quadro("A", "NOVA"));
    await um.enviar();
    // A outra aba, atrasada, foi a última a salvar. Quem abrir agora herda dela.
    dois.mudar({ ...dois.tela() });

    const tres = abrirAba(n.tabela, "u");
    await tres.reler();
    await tres.enviar();
    assert.deepEqual(ids(tres.tela()), ["A", "NOVA"]);
    assert.deepEqual(ids(n.quadro("u")), ["A", "NOVA"]);
  });

  test("sem espaço para a base, o dono continua conhecido e nada se perde", async () => {
    const nav = navegador();
    usar(nav);
    const n = nuvem();
    n.por("u", quadro("A", "B"));
    const um = abrirAba(n.tabela, "u");
    await um.reler();
    nav.encher(JSON.stringify(quadro("A", "B")).length + 5);
    const dois = abrirAba(n.tabela, "u");
    dois.mudar({ ...dois.tela() });

    const tres = abrirAba(n.tabela, "u");
    assert.equal(tres.aba.dono(), "u");
    await tres.reler();
    assert.deepEqual(ids(tres.tela()), ["A", "B"]);
  });
});

describe("dois aparelhos", () => {
  const n0 = () => {
    const n = nuvem();
    n.por("u", quadro("A"));
    return n;
  };
  async function aparelho(n: ReturnType<typeof nuvem>) {
    usar(navegador());
    const a = abrirAba(n.tabela, "u");
    await a.reler();
    return a;
  }

  test("quem volta a ter internet junta em vez de gravar por cima", async () => {
    const n = n0();
    const pc = await aparelho(n);
    const celular = await aparelho(n);

    n.cair(true);
    celular.mudar(quadro("A", "DO CELULAR"));
    await assert.rejects(celular.enviar());
    n.cair(false);
    pc.mudar(quadro("A", "DO PC"));
    await pc.enviar();
    // Nem releu a nuvem: o próprio envio descobre que ela mudou.
    await celular.enviar();

    assert.deepEqual(ids(n.quadro("u")), ["A", "DO CELULAR", "DO PC"]);
    await pc.reler();
    assert.deepEqual(ids(pc.tela()), ["A", "DO CELULAR", "DO PC"]);
  });

  test("leitura pedida antes de um envio não desfaz o que foi enviado", async () => {
    const n = n0();
    const a = await aparelho(n);
    const velha = await a.sinc.ler("u");
    a.mudar(quadro("A", "NOVA"));
    await a.enviar();

    assert.equal(a.juntar(velha), false);
    assert.deepEqual(ids(a.tela()), ["A", "NOVA"]);
    assert.equal(await a.reler(), true);
    assert.deepEqual(ids(a.tela()), ["A", "NOVA"]);
  });

  test("quadro desenhado antes de chegar versão nova não é enviado", async () => {
    const n = n0();
    const a = await aparelho(n);
    const momento = a.sinc.momento();
    const antigo = a.tela();
    n.por("u", quadro("A", "DE FORA"));
    await a.reler();
    const antes = n.gravacoes();

    assert.equal(await a.sinc.enviar("u", { ...antigo, tasks: [] }, momento), null);
    assert.equal(n.gravacoes(), antes);
  });

  test("nada mudou: nada é gravado", async () => {
    const n = n0();
    const a = await aparelho(n);
    // Quadro de versão antiga sobe uma vez, já atualizado. Depois, silêncio.
    await a.enviar();
    const antes = n.gravacoes();
    await a.enviar();
    await a.reler();
    await a.enviar();
    assert.equal(n.gravacoes(), antes);
  });

  test("depois de sair da conta, resposta atrasada não vale", async () => {
    const n = n0();
    const a = await aparelho(n);
    const versao = await a.sinc.ler("u");
    a.sinc.encerrar();
    assert.equal(a.juntar(versao), false);
  });

  test("conta nova semeia a nuvem; se outro aparelho chegou antes, junta", async () => {
    const n = nuvem();
    const a = await aparelho(n);
    a.mudar(quadro("DAQUI"));
    n.por("u", quadro("DE LÁ"));
    await a.enviar();
    assert.deepEqual(ids(n.quadro("u")), ["DAQUI", "DE LÁ"]);
  });
});

describe("um lado que sumiu inteiro não esvazia o outro", () => {
  const cheio = quadro("A", "B", "C", "D", "E");

  test("aparelho sem nada recebe tudo de volta", () => {
    assert.deepEqual(ids(sincronizarQuadros(emptyBoard(), cheio, cheio)), ids(cheio));
  });
  test("nuvem vazia não apaga o que está na tela", () => {
    assert.deepEqual(ids(sincronizarQuadros(cheio, cheio, emptyBoard())), ids(cheio));
  });
  test("apagar o único projeto continua valendo nos dois lados", () => {
    assert.deepEqual(ids(sincronizarQuadros(quadro("A"), quadro("A"), emptyBoard())), []);
  });
});
