"use client";

import { useId, useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { topicKind } from "@/lib/wishlist";
import { useToast } from "../shared/Toast";
import { Icone } from "../ui/Icone";
import { BotaoDeVoz } from "./BotaoDeVoz";
import { rotuloDaDuracao, SeletorDeDuracao } from "./SeletorDeDuracao";

/** Botões de marcar vários: outros projetos e metas. */
function Marcaveis({
  titulo,
  opcoes,
  marcados,
  onMudar,
}: {
  titulo: string;
  opcoes: { id: string; nome: string; cor?: string }[];
  marcados: string[];
  onMudar: (ids: string[]) => void;
}) {
  return (
    <div role="group" aria-label={titulo}>
      <p className="rotulo">{titulo}</p>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map(({ id, nome, cor }) => {
          const marcado = marcados.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={marcado}
              onClick={() => onMudar(marcado ? marcados.filter((x) => x !== id) : [...marcados, id])}
              className="botao botao-menor max-w-full text-left"
            >
              {marcado ? (
                <Icone nome="concluir" tamanho={16} />
              ) : (
                cor && <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: cor }} />
              )}
              <span className="min-w-0 break-words">{nome}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Criar um bloco: digitando, ditando ou registrando o que já foi feito. Os três
 * passam por `criar`. No celular, duração e vínculos ficam dobrados, com o que
 * foi escolhido à vista; o rascunho continua inteiro ao abrir e fechar.
 */
export function NovoBloco({ date }: { date: string }) {
  const { schedule, topics, tasks, metas, addBlock } = useApp();
  const { showToast } = useToast();
  const id = useId();
  const [title, setTitle] = useState("");
  const [semTitulo, setSemTitulo] = useState<"adicionar" | "registrar" | null>(null);
  const [minutes, setMinutes] = useState(40);
  const [tempoLivre, setTempoLivre] = useState(false);
  const [topicId, setTopicId] = useState("");
  const [tarefaId, setTarefaId] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [metasDoBloco, setMetasDoBloco] = useState<string[]>([]);
  const [verDuracao, setVerDuracao] = useState(false);
  const [verDetalhes, setVerDetalhes] = useState(false);
  const [verVinculos, setVerVinculos] = useState(false);

  // Lista de desejos não recebe bloco de tempo: "comprar uma calça" não é
  // uma sessão de trabalho cronometrada.
  const projetos = useMemo(
    () => topics.filter((t) => !t.archivedAt && !t.deletedAt && topicKind(t) !== "wishlist"),
    [topics]
  );
  // O projeto pode ter sido apagado em outro aparelho com o rascunho aberto.
  const projeto = projetos.find((t) => t.id === topicId);
  const metasAtivas = useMemo(() => metas.filter((m) => !m.archivedAt), [metas]);
  const outrosProjetos = projetos.filter((t) => t.id !== topicId);
  /**
   * Tarefas do projeto ainda por fazer. Escolher uma evita criar a segunda cópia
   * dela. Quem já tem bloco neste dia fica fora: seriam dois cronômetros pra
   * mesma tarefa.
   */
  const tarefasEmAberto = useMemo(() => {
    if (!projeto) return [];
    const noDia = new Set(schedule.filter((b) => b.date === date).map((b) => b.taskId));
    return tasks.filter(
      (t) => t.topicId === projeto.id && t.status !== "done" && !t.deletedAt && !t.archivedAt && !noDia.has(t.id)
    );
  }, [tasks, projeto, schedule, date]);
  const tarefa = tarefasEmAberto.find((t) => t.id === tarefaId);

  /** Caminho único de criação: Adicionar, "Já fiz" e a voz. */
  function criar(nome: string, jaFeito: boolean, ditado?: { minutos: number | undefined }) {
    addBlock(date, nome, ditado?.minutos ?? minutes, {
      topicId: projeto?.id,
      taskId: tarefa?.id,
      // "Já fiz" precisa de um tempo pra registrar; tempo livre só faz sentido
      // enquanto o relógio ainda vai rodar.
      openEnded: tempoLivre && !jaFeito && ditado?.minutos === undefined,
      jaFeito,
      // Tarefa que já existe traz os próprios vínculos, editáveis nela.
      extraTopicIds: tarefa ? undefined : extras,
      metaIds: tarefa ? undefined : metasDoBloco,
    });
    setTitle("");
    setTarefaId("");
    setExtras([]);
    setMetasDoBloco([]);
    setVerVinculos(false);
    setSemTitulo(null);
  }

  const resumo = [
    projeto?.name,
    tarefa && "tarefa existente",
    !tarefa && extras.length > 0 && `+${extras.length} ${extras.length === 1 ? "projeto" : "projetos"}`,
    !tarefa && metasDoBloco.length > 0 && `${metasDoBloco.length} ${metasDoBloco.length === 1 ? "meta" : "metas"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const nome = title.trim();
        if (!nome) return setSemTitulo("adicionar");
        criar(nome, false);
      }}
      className="painel space-y-3 p-4"
    >
      <div>
        <label htmlFor={`${id}nome`} className="titulo-secao mb-2 block text-[var(--foreground)]">
          O que você vai fazer?
        </label>
        <div className="flex gap-2">
          <input
            id={`${id}nome`}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSemTitulo(null);
            }}
            placeholder="Ex.: Chamar leads"
            aria-invalid={!!semTitulo}
            aria-describedby={semTitulo ? `${id}erro` : undefined}
            className="campo min-w-0 flex-1"
          />
          <BotaoDeVoz
            onComando={(c) => {
              // Ditar já cria: pedir mais um toque depois de falar desfaria o
              // sentido de ter falado.
              criar(c.titulo, false, { minutos: c.minutos });
              showToast(`“${c.titulo}” adicionado, ${c.minutos ? `${c.minutos} min` : rotuloDaDuracao(minutes, tempoLivre).toLowerCase()}.`);
            }}
            onErro={showToast}
          />
        </div>
        {semTitulo && (
          <p id={`${id}erro`} role="alert" className="mt-1.5 text-xs text-[var(--danger)]">
            {semTitulo === "adicionar" ? "Escreva o que vai fazer pra adicionar." : "Escreva o que você fez pra registrar."}
          </p>
        )}
      </div>

      <div>
        <button
          type="button"
          onClick={() => setVerDuracao((v) => !v)}
          aria-expanded={verDuracao}
          aria-controls={`${id}duracao`}
          className="botao w-full justify-between @min-[760px]:hidden"
        >
          <span>
            <span className="font-normal text-[var(--muted)]">Duração</span> {rotuloDaDuracao(minutes, tempoLivre)}
          </span>
          <Icone nome={verDuracao ? "recolher" : "abrir"} tamanho={18} />
        </button>
        <div id={`${id}duracao`} className={`${verDuracao ? "mt-2" : "hidden"} @min-[760px]:mt-0 @min-[760px]:block`}>
          <p className="rotulo hidden @min-[760px]:block">Duração em minutos</p>
          <SeletorDeDuracao
            minutos={minutes}
            livre={tempoLivre}
            onMudar={(m, livre) => {
              setMinutes(m);
              setTempoLivre(livre);
            }}
          />
        </div>
      </div>

      {(projetos.length > 0 || metasAtivas.length > 0) && (
        <div>
          <button
            type="button"
            onClick={() => setVerDetalhes((v) => !v)}
            aria-expanded={verDetalhes}
            aria-controls={`${id}detalhes`}
            className="botao w-full justify-between @min-[760px]:hidden"
          >
            <span className="min-w-0 truncate text-left">
              <span className="font-normal text-[var(--muted)]">Projeto e metas</span> {resumo}
            </span>
            <Icone nome={verDetalhes ? "recolher" : "abrir"} tamanho={18} />
          </button>
          <div
            id={`${id}detalhes`}
            className={`${verDetalhes ? "mt-3" : "hidden"} space-y-3 @min-[760px]:mt-0 @min-[760px]:block`}
          >
            {projetos.length > 0 && (
              <div>
                <label htmlFor={`${id}projeto`} className="rotulo">
                  Projeto
                </label>
                <select
                  id={`${id}projeto`}
                  value={projeto?.id ?? ""}
                  onChange={(e) => {
                    setTopicId(e.target.value);
                    setTarefaId("");
                    setExtras((atuais) => atuais.filter((x) => x !== e.target.value));
                  }}
                  className="campo"
                >
                  <option value="">Sem projeto</option>
                  {projetos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {projeto && tarefasEmAberto.length > 0 && (
              <div>
                <label htmlFor={`${id}tarefa`} className="rotulo">
                  Tarefa
                </label>
                <select
                  id={`${id}tarefa`}
                  value={tarefa?.id ?? ""}
                  onChange={(e) => {
                    setTarefaId(e.target.value);
                    const escolhida = tarefasEmAberto.find((t) => t.id === e.target.value);
                    if (!escolhida) return;
                    setTitle(escolhida.title);
                    setSemTitulo(null);
                    if (escolhida.estimatedMinutes) {
                      setMinutes(escolhida.estimatedMinutes);
                      setTempoLivre(false);
                    }
                  }}
                  className="campo"
                >
                  <option value="">Criar uma tarefa nova</option>
                  {tarefasEmAberto.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {projeto && (
              <p className="text-xs text-[var(--muted)]">
                {tarefa ? "Usa a tarefa que já existe, sem criar cópia." : "A tarefa também entra no quadro do projeto."}
              </p>
            )}
            {!tarefa &&
              (metasAtivas.length > 0 || (!!projeto && outrosProjetos.length > 0)) &&
              (verVinculos ? (
                <div className="space-y-3">
                  {projeto && outrosProjetos.length > 0 && (
                    <Marcaveis
                      titulo="Também aparece em"
                      opcoes={outrosProjetos.map((t) => ({ id: t.id, nome: t.name, cor: t.color }))}
                      marcados={extras}
                      onMudar={setExtras}
                    />
                  )}
                  {metasAtivas.length > 0 && (
                    <Marcaveis
                      titulo="Conta pra meta"
                      opcoes={metasAtivas.map((m) => ({ id: m.id, nome: `${m.title} · ${m.dailyTarget} ${m.unit}/dia` }))}
                      marcados={metasDoBloco}
                      onMudar={setMetasDoBloco}
                    />
                  )}
                </div>
              ) : (
                <button type="button" onClick={() => setVerVinculos(true)} className="botao botao-menor">
                  <Icone nome="link" tamanho={16} />
                  {projeto && outrosProjetos.length > 0 ? "Outro projeto ou meta" : "Ligar a uma meta"}
                </button>
              ))}
          </div>
        </div>
      )}

      <div className="grid gap-2">
        <button type="submit" className="botao botao-primario min-h-[48px]">
          <Icone nome="adicionar" tamanho={18} />
          Adicionar bloco
        </button>
        <button
          type="button"
          onClick={() => {
            const nome = title.trim();
            if (!nome) return setSemTitulo("registrar");
            criar(nome, true);
            showToast(`“${nome}” registrado como feito, ${minutes} min.`);
          }}
          className="botao"
        >
          <Icone nome="concluir" tamanho={18} />
          Já fiz, registrar {minutes} min
        </button>
      </div>
    </form>
  );
}
