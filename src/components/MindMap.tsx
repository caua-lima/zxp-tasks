"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { Task, Topic } from "@/lib/types";
import { SortKey, TaskFilters, filterTasks, sortTasks } from "@/lib/task-filters";
import { checklistProgress, isTaskOverdue, taskBelongsToTopic } from "@/lib/task-utils";
import { PRIORITY_COLOR, PRIORITY_LABEL } from "@/lib/priority";
import { formatDateShort, todayISO } from "@/lib/date-utils";
import { FUNDO, MARCA_AZUL } from "@/lib/marca";
import { TaskModal } from "./TaskModal";
import { Icone } from "./ui/Icone";

const STATUS_LABEL: Record<string, string> = {
  todo: "A fazer",
  doing: "Fazendo",
  done: "Feito",
};

/**
 * Os tokens de `globals.css` em hexadecimal: o arquivo exportado abre fora do
 * app, onde `var()` não resolve. "Fazendo" é azul porque o âmbar já quer dizer
 * "atrasado" no resto do app.
 */
const COR = {
  texto: "#F1F6FF",
  apoio: "#ABBED7",
  cartao: "#172840",
  borda: "#6884A6",
  risco: "#FF8995",
  tinta: "#071528",
};
const STATUS_COLOR: Record<string, string> = {
  todo: "#ABBED7",
  doing: "#7BB8FF",
  done: "#70D9AA",
};

/** Distância vertical entre duas tarefas da mesma coluna. */
const ESPACO_LINHA = 62;
/** Respiro entre as faixas de dois tópicos do mesmo lado. */
const ESPACO_ENTRE_GRUPOS = 56;
/** Distância horizontal do hub até o tópico e do tópico até suas tarefas. */
const DISTANCIA_TOPICO = 210;
const DISTANCIA_TAREFA = 270;

/** Caixa dos nós, usada pra calcular o enquadramento inicial. */
const CARTAO = { w: 196, h: 48 };
const PILULA = { w: 164, h: 42 };
/** Mais estreito que isto, o mapa inteiro só cabe ilegível: abre em lista. */
const LARGURA_DO_MAPA = 640;
const ZOOM = { min: 0.3, max: 2.5, passo: 0.15 };

/** Acima disso o SVG vira sopa; melhor pedir filtro do que desenhar tudo. */
const MAX_NODES = 60;

interface Node {
  x: number;
  y: number;
}

interface MindMapProps {
  topicId: string | null;
  filters: TaskFilters;
  /** Só afeta a versão em lista — o mapa em árvore já se organiza por status. */
  sortKey?: SortKey;
}

export function MindMap({ topicId, filters, sortKey = "priority" }: MindMapProps) {
  const { topics, tasks: allTasks } = useApp();
  const [modalTask, setModalTask] = useState<Task | null>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  /** `null` = ninguém escolheu ainda, vale o que a largura pede. */
  const [escolha, setEscolha] = useState<"mapa" | "lista" | null>(null);
  const dragState = useRef<{ x: number; y: number; inicioX: number; inicioY: number } | null>(null);
  /** Soltar o arrasto em cima de um cartão não é clicar nele. */
  const arrastou = useRef(false);

  /**
   * O mapa desenha em pixels absolutos (sem viewBox) centrado no meio do
   * painel — não num canvas fixo de 1200×800. Sem isso, num painel menor
   * (o embed de 420px de altura na visão de projeto, por exemplo) o hub
   * ficava fora da área visível e só sobrava, por sorte, o nó que caía
   * dentro do recorte.
   */
  const containerRef = useRef<HTMLDivElement>(null);
  const [center, setCenter] = useState({ x: 400, y: 300 });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setCenter({ x: rect.width / 2, y: rect.height / 2 });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // Reforço: girar/redimensionar o celular muda o tamanho do contêiner
    // (ele é h-full/w-full, guiado pelo layout flex da página) sem
    // necessariamente disparar o ResizeObserver em todo engine — resize da
    // janela é o gatilho mais confiável pra esse caso específico.
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const visibleTopics = useMemo(
    () => topics.filter((t) => (topicId ? t.id === topicId : !t.archivedAt && !t.deletedAt)),
    [topics, topicId]
  );
  const asList = (escolha ?? (center.x * 2 < LARGURA_DO_MAPA ? "lista" : "mapa")) === "lista";

  const tasks = useMemo(
    () =>
      filterTasks(allTasks, { ...filters, topicId }).filter((t) => visibleTopics.some((p) => taskBelongsToTopic(t, p.id))),
    [allTasks, filters, topicId, visibleTopics]
  );

  const tooMany = tasks.length > MAX_NODES;

  /**
   * Nós saem agrupados por status: as tarefas de um mesmo status ficam em
   * arcos vizinhos ao redor do tópico, em vez de espalhadas na ordem de
   * criação. Com muitas tarefas, ler o mapa vira ler blocos.
   */
  const rendered = useMemo(() => {
    const order: Record<string, number> = { todo: 0, doing: 1, done: 2 };
    const grouped = [...tasks].sort(
      (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9)
    );
    return tooMany ? grouped.slice(0, MAX_NODES) : grouped;
  }, [tasks, tooMany]);

  const layout = useMemo(() => {
    /**
     * Layout de árvore, não de leque: os ramos saem pros lados e as tarefas
     * de cada tópico ficam empilhadas em coluna.
     *
     * A versão anterior espalhava as tarefas num arco ao redor do tópico. Só
     * que os cartões são largos (156px) e fixos: em qualquer arco, dois
     * vizinhos com poucos graus de diferença se sobrepõem na horizontal, e
     * aumentar o raio até resolver jogava o resto do mapa longe demais. Em
     * coluna a distância entre vizinhos é conhecida e a sobreposição é
     * impossível por construção — que é como mapa mental de verdade se
     * organiza.
     *
     * Tudo é calculado em coordenadas próprias, sem olhar o tamanho do
     * painel; encaixar na tela é trabalho do zoom automático mais abaixo.
     */
    const topicNodes = new Map<string, Node & { angle: number }>();
    const taskNodes = new Map<string, Node>();

    // Vale o principal E os extras — sem isto, uma tarefa vinculada a um
    // segundo projeto era contada pelo filtro mas nunca ganhava um lugar no
    // desenho: sumia do mapa mesmo aparecendo na lista.
    const tarefasDe = (id: string) => rendered.filter((t) => taskBelongsToTopic(t, id));

    if (topicId) {
      // Um tópico só: ele é o centro e as tarefas descem em duas colunas,
      // uma de cada lado, alternando pra manter o desenho equilibrado.
      const topic = visibleTopics[0];
      if (!topic) return { topicNodes, taskNodes };
      topicNodes.set(topic.id, { x: 0, y: 0, angle: 0 });

      const lista = tarefasDe(topic.id);
      const colunas: Task[][] = [[], []];
      lista.forEach((t, i) => colunas[i % 2].push(t));
      colunas.forEach((coluna, lado) => {
        const dir = lado === 0 ? 1 : -1;
        const alturaTotal = (coluna.length - 1) * ESPACO_LINHA;
        coluna.forEach((task, j) => {
          taskNodes.set(task.id, {
            x: dir * DISTANCIA_TAREFA,
            y: j * ESPACO_LINHA - alturaTotal / 2,
          });
        });
      });
      return { topicNodes, taskNodes };
    }

    // Vários tópicos: hub no meio, tópicos alternando entre o lado direito e
    // o esquerdo. Cada tópico reserva uma faixa vertical do tamanho da sua
    // lista, e as faixas de um mesmo lado são empilhadas sem se tocar.
    const lados: Topic[][] = [[], []];
    visibleTopics.forEach((t, i) => lados[i % 2].push(t));

    lados.forEach((doLado, lado) => {
      const dir = lado === 0 ? 1 : -1;
      const alturas = doLado.map((t) =>
        Math.max(1, tarefasDe(t.id).length) * ESPACO_LINHA
      );
      const total =
        alturas.reduce((a, b) => a + b, 0) +
        Math.max(0, doLado.length - 1) * ESPACO_ENTRE_GRUPOS;

      let topo = -total / 2;
      doLado.forEach((topic, i) => {
        const altura = alturas[i];
        const meio = topo + altura / 2;
        topicNodes.set(topic.id, { x: dir * DISTANCIA_TOPICO, y: meio, angle: 0 });

        tarefasDe(topic.id).forEach((task, j) => {
          taskNodes.set(task.id, {
            x: dir * (DISTANCIA_TOPICO + DISTANCIA_TAREFA),
            y: topo + j * ESPACO_LINHA + ESPACO_LINHA / 2,
          });
        });

        topo += altura + ESPACO_ENTRE_GRUPOS;
      });
    });

    return { topicNodes, taskNodes };
  }, [visibleTopics, rendered, topicId]);

  /**
   * Enquadramento inicial: calcula a caixa que contém todos os nós e devolve
   * a transformação que a encaixa no painel. Sem isso o mapa sempre abria em
   * escala 1 e, num painel pequeno (ou com muitas tarefas), metade dele
   * nascia fora da área visível — a pessoa tinha que arrastar pra descobrir
   * que havia mais coisa ali.
   */
  const enquadramento = useMemo(() => {
    const caixas: { x: number; y: number; w: number; h: number }[] = [];
    layout.topicNodes.forEach((n) => caixas.push({ ...PILULA, x: n.x, y: n.y }));
    layout.taskNodes.forEach((n) => caixas.push({ ...CARTAO, x: n.x, y: n.y }));
    if (caixas.length === 0) return { x: 0, y: 0, scale: 1 };

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const c of caixas) {
      minX = Math.min(minX, c.x - c.w / 2);
      maxX = Math.max(maxX, c.x + c.w / 2);
      minY = Math.min(minY, c.y - c.h / 2);
      maxY = Math.max(maxY, c.y + c.h / 2);
    }

    const larguraUtil = Math.max(1, center.x * 2 - 32);
    const alturaUtil = Math.max(1, center.y * 2 - 120); // barra de ações + legenda
    const escala = Math.min(
      1,
      larguraUtil / Math.max(1, maxX - minX),
      alturaUtil / Math.max(1, maxY - minY)
    );
    // Abaixo disso o texto do cartão vira borrão; melhor caber por arrasto.
    const scale = Math.max(ZOOM.min, escala);

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return {
      x: center.x * (1 - scale) - scale * cx,
      y: center.y * (1 - scale) - scale * cy,
      scale,
    };
  }, [layout, center]);

  // Reenquadra quando o conteúdo ou o tamanho do painel muda — não a cada
  // render, senão anularia o arrasto/zoom que a pessoa acabou de fazer.
  const chaveEnquadramento = `${Math.round(center.x)}x${Math.round(center.y)}|${topicId ?? ""}|${rendered.length}|${visibleTopics.length}`;
  const ultimoEnquadramento = useRef("");
  useEffect(() => {
    if (ultimoEnquadramento.current === chaveEnquadramento) return;
    ultimoEnquadramento.current = chaveEnquadramento;
    setTransform(enquadramento);
  }, [chaveEnquadramento, enquadramento]);

  function onPointerDown(e: React.PointerEvent) {
    arrastou.current = false;
    dragState.current = {
      x: e.clientX - transform.x,
      y: e.clientY - transform.y,
      inicioX: e.clientX,
      inicioY: e.clientY,
    };
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = dragState.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.inicioX, e.clientY - d.inicioY) > 5) arrastou.current = true;
    if (arrastou.current) setTransform((t) => ({ ...t, x: e.clientX - d.x, y: e.clientY - d.y }));
  }
  function onPointerUp() {
    dragState.current = null;
  }

  /**
   * Gera um arquivo do mapa — SVG puro (texto, retângulos, curvas), sem o
   * `foreignObject` com HTML que a tela usa pra ficar bonita interativamente.
   * Fora do navegador (num visualizador de imagem, no Illustrator, num PDF)
   * `foreignObject` costuma não renderizar; texto e formas simples abrem em
   * qualquer lugar, e SVG imprime nítido em qualquer tamanho — melhor do que
   * virar PNG.
   */
  function baixarMapa() {
    const caixas: { x: number; y: number; w: number; h: number }[] = [];
    layout.topicNodes.forEach((n) => caixas.push({ ...PILULA, x: n.x, y: n.y }));
    layout.taskNodes.forEach((n) => caixas.push({ ...CARTAO, x: n.x, y: n.y }));
    if (!topicId) caixas.push({ x: 0, y: 0, w: 88, h: 88 });
    if (caixas.length === 0) return;

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of caixas) {
      minX = Math.min(minX, c.x - c.w / 2);
      maxX = Math.max(maxX, c.x + c.w / 2);
      minY = Math.min(minY, c.y - c.h / 2);
      maxY = Math.max(maxY, c.y + c.h / 2);
    }

    const pad = 40;
    const headerH = 64;
    const footerH = 46;
    const w = Math.round(maxX - minX + pad * 2);
    const h = Math.round(maxY - minY + pad * 2 + headerH + footerH);
    const offX = pad - minX;
    const offY = pad + headerH - minY;

    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const truncar = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

    const partes: string[] = [];
    partes.push(`<rect width="${w}" height="${h}" fill="${FUNDO}"/>`);
    partes.push(
      `<text x="${pad}" y="30" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="${COR.texto}">ZXP Tasks</text>`
    );
    const subtitulo = topicId && visibleTopics[0]
      ? `Mapa mental: ${visibleTopics[0].name}`
      : "Mapa mental: todos os projetos";
    partes.push(
      `<text x="${pad}" y="49" font-family="Arial, sans-serif" font-size="12" fill="${COR.apoio}">${esc(
        subtitulo
      )} · ${new Date().toLocaleDateString("pt-BR")}</text>`
    );

    if (!topicId) {
      layout.topicNodes.forEach((n, tId) => {
        const t = topics.find((x) => x.id === tId);
        if (!t) return;
        partes.push(
          `<path d="M ${offX} ${offY} C ${offX + n.x / 2} ${offY}, ${offX + n.x / 2} ${offY + n.y}, ${offX + n.x} ${offY + n.y}" fill="none" stroke="${t.color}" stroke-width="2.5" opacity="0.55"/>`
        );
      });
      partes.push(`<circle cx="${offX}" cy="${offY}" r="44" fill="${MARCA_AZUL}"/>`);
      partes.push(
        `<text x="${offX}" y="${offY + 5}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="600" fill="${COR.tinta}">ZXP</text>`
      );
    }

    visibleTopics.forEach((t) => {
      const node = layout.topicNodes.get(t.id);
      if (!node) return;
      const topicTasks = rendered.filter((x) => taskBelongsToTopic(x, t.id));
      const x = offX + node.x;
      const y = offY + node.y;

      topicTasks.forEach((task) => {
        const tn = layout.taskNodes.get(task.id);
        if (!tn) return;
        const tx = offX + tn.x;
        const ty = offY + tn.y;
        partes.push(
          `<path d="M ${x} ${y} C ${(x + tx) / 2} ${y}, ${(x + tx) / 2} ${ty}, ${tx} ${ty}" fill="none" stroke="${t.color}" stroke-width="1.5" opacity="${task.completedAt ? 0.18 : 0.4}"/>`
        );
      });

      partes.push(`<rect x="${x - PILULA.w / 2}" y="${y - PILULA.h / 2}" width="${PILULA.w}" height="${PILULA.h}" rx="21" fill="${t.color}"/>`);
      partes.push(
        `<text x="${x - 8}" y="${y + 5}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="600" fill="${COR.tinta}">${esc(truncar(t.name, 16))}</text>`
      );
      partes.push(
        `<text x="${x + PILULA.w / 2 - 18}" y="${y + 5}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="600" fill="${COR.tinta}">${topicTasks.length}</text>`
      );

      topicTasks.forEach((task) => {
        const tn = layout.taskNodes.get(task.id);
        if (!tn) return;
        const tx = offX + tn.x;
        const ty = offY + tn.y;
        const overdue = isTaskOverdue(task);
        const op = task.completedAt ? 0.55 : 1;
        partes.push(
          `<rect x="${tx - CARTAO.w / 2}" y="${ty - CARTAO.h / 2}" width="${CARTAO.w}" height="${CARTAO.h}" rx="10" fill="${COR.cartao}" stroke="${overdue ? COR.risco : COR.borda}" stroke-width="${overdue ? 2 : 1}" opacity="${op}"/>`
        );
        partes.push(`<rect x="${tx - CARTAO.w / 2}" y="${ty - CARTAO.h / 2 + 10}" width="4" height="${CARTAO.h - 20}" fill="${PRIORITY_COLOR[task.priority]}" opacity="${op}"/>`);
        partes.push(`<circle cx="${tx - 81}" cy="${ty + 10}" r="3.5" fill="${STATUS_COLOR[task.status]}"/>`);
        partes.push(
          `<text x="${tx - 85}" y="${ty - 3}" font-family="Arial, sans-serif" font-size="13" fill="${COR.texto}" opacity="${op}">${esc(truncar(task.title, 24))}</text>`
        );
        partes.push(
          `<text x="${tx - 72}" y="${ty + 14}" font-family="Arial, sans-serif" font-size="12" fill="${overdue ? COR.risco : COR.apoio}">${esc(STATUS_LABEL[task.status])}${overdue ? ", atrasada" : ""}</text>`
        );
      });
    });

    let lx = pad;
    const ly = h - footerH + 22;
    Object.entries(STATUS_LABEL).forEach(([key, lbl]) => {
      partes.push(`<circle cx="${lx}" cy="${ly}" r="4" fill="${STATUS_COLOR[key]}"/>`);
      partes.push(
        `<text x="${lx + 10}" y="${ly + 4}" font-family="Arial, sans-serif" font-size="12" fill="${COR.texto}">${lbl}</text>`
      );
      lx += 96;
    });
    partes.push(
      `<text x="${w - pad}" y="${h - 16}" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="${COR.apoio}">ZXP Solutions</text>`
    );

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${partes.join("")}</svg>`;
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mapa-mental-zxp-${todayISO()}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (visibleTopics.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-[15px] text-[var(--muted)]">
        Crie um projeto e algumas tarefas pra ver o mapa mental.
      </div>
    );
  }
  const aproximar = (delta: number) =>
    setTransform((t) => ({ ...t, scale: Math.min(ZOOM.max, Math.max(ZOOM.min, t.scale + delta)) }));

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[radial-gradient(circle,_rgba(172,229,255,0.08)_1px,_transparent_1px)] bg-[length:20px_20px]"
    >
      <div className="absolute right-3 top-3 z-10 flex flex-wrap justify-end gap-1.5">
        <button type="button" onClick={() => setEscolha(asList ? "mapa" : "lista")} className="botao botao-menor">
          <Icone nome={asList ? "mapa" : "relatorio"} tamanho={16} />
          {asList ? "Ver mapa" : "Ver em lista"}
        </button>
        <button
          type="button"
          onClick={baixarMapa}
          title="Baixa o mapa em SVG, que imprime nítido em qualquer tamanho"
          className="botao botao-menor"
        >
          <Icone nome="baixar" tamanho={16} />
          Baixar
        </button>
        {!asList && (
          <>
            <button type="button" onClick={() => aproximar(-ZOOM.passo)} aria-label="Afastar" title="Afastar" className="botao botao-menor px-2.5">
              <Icone nome="menos" tamanho={18} />
            </button>
            <button type="button" onClick={() => aproximar(ZOOM.passo)} aria-label="Aproximar" title="Aproximar" className="botao botao-menor px-2.5">
              <Icone nome="adicionar" tamanho={18} />
            </button>
            <button type="button" onClick={() => setTransform(enquadramento)} className="botao botao-menor">
              Enquadrar
            </button>
          </>
        )}
      </div>

      {tooMany && !asList && (
        <p className="absolute inset-x-3 top-16 z-10 mx-auto w-fit rounded-xl bg-[var(--surface2)] px-3 py-1.5 text-center text-sm text-[var(--warning)]">
          Mostrando {MAX_NODES} de {tasks.length} tarefas. A lista mostra todas.
        </p>
      )}

      {asList ? (
        <div className="h-full overflow-y-auto p-3 pb-16 pt-16">
          <ul className="mx-auto max-w-3xl space-y-2">
            {sortTasks(tasks, sortKey).map((task) => {
              const topic = topics.find((t) => t.id === task.topicId);
              const { done, total } = checklistProgress(task);
              const overdue = isTaskOverdue(task);
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => setModalTask(task)}
                    className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl bg-[var(--surface2)] px-3 py-2.5 text-left transition-colors duration-150 hover:bg-[var(--surface3)]"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: STATUS_COLOR[task.status] }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[15px] text-[var(--foreground)]">{task.title}</span>
                      <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs tabular-nums text-[var(--muted)]">
                        <span>{STATUS_LABEL[task.status]}</span>
                        {!topicId && topic && <span>{topic.name}</span>}
                        <span>{PRIORITY_LABEL[task.priority]}</span>
                        {task.dueDate && (
                          <span className={overdue ? "text-[var(--danger)]" : undefined}>
                            {overdue && "Atrasada, "}
                            {formatDateShort(task.dueDate)}
                          </span>
                        )}
                        {total > 0 && (
                          <span>
                            {done} de {total} passos
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {tasks.length === 0 && (
              <li className="py-6 text-center text-[15px] text-[var(--muted)]">Nenhuma tarefa com os filtros atuais.</li>
            )}
          </ul>
        </div>
      ) : (
        <svg
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          role="img"
          aria-label="Mapa mental das tarefas. Use o botão Ver em lista para a versão acessível."
        >
          <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}>
            <g transform={`translate(${center.x}, ${center.y})`}>
              {visibleTopics.map((topic) => {
                const node = layout.topicNodes.get(topic.id);
                if (!node) return null;
                const topicTasks = rendered.filter((t) => taskBelongsToTopic(t, topic.id));
                return (
                  <g key={topic.id}>
                    {!topicId && (
                      <path
                        d={`M 0 0 C ${node.x / 2} 0, ${node.x / 2} ${node.y}, ${node.x} ${node.y}`}
                        fill="none"
                        stroke={topic.color}
                        strokeWidth={2.5}
                        opacity={0.55}
                      />
                    )}
                    {topicTasks.map((task) => {
                      const tNode = layout.taskNodes.get(task.id);
                      if (!tNode) return null;
                      return (
                        <path
                          key={task.id}
                          // Curva em vez de reta: num mapa mental as ligações
                          // retas viram um "sol" de raios que embaralha a
                          // leitura quando há muitos nós.
                          d={`M ${node.x} ${node.y} C ${(node.x + tNode.x) / 2} ${node.y}, ${(node.x + tNode.x) / 2} ${tNode.y}, ${tNode.x} ${tNode.y}`}
                          fill="none"
                          stroke={topic.color}
                          strokeWidth={1.5}
                          opacity={task.completedAt ? 0.18 : 0.4}
                        />
                      );
                    })}

                    <g transform={`translate(${node.x}, ${node.y})`}>
                      <rect
                        x={-PILULA.w / 2}
                        y={-PILULA.h / 2}
                        width={PILULA.w}
                        height={PILULA.h}
                        rx={21}
                        fill={topic.color}
                      />
                      <foreignObject x={-PILULA.w / 2} y={-PILULA.h / 2} width={PILULA.w} height={PILULA.h}>
                        <div className="flex h-full w-full items-center justify-center gap-1.5 px-3 text-center">
                          <span className="truncate font-[family-name:var(--font-display)] text-[13px] font-semibold text-[var(--accent-ink)]">
                            {topic.name}
                          </span>
                          <span className="shrink-0 rounded-full bg-[var(--accent-ink)]/15 px-1.5 text-xs font-semibold tabular-nums text-[var(--accent-ink)]">
                            {topicTasks.length}
                          </span>
                        </div>
                      </foreignObject>
                    </g>

                    {topicTasks.map((task) => {
                      const tNode = layout.taskNodes.get(task.id);
                      if (!tNode) return null;
                      const overdue = isTaskOverdue(task);
                      const { done, total } = checklistProgress(task);
                      return (
                        <g
                          key={task.id}
                          transform={`translate(${tNode.x}, ${tNode.y})`}
                          className="cursor-pointer"
                          onClick={() => {
                            if (!arrastou.current) setModalTask(task);
                          }}
                        >
                          <title>
                            {task.title}: {STATUS_LABEL[task.status]},{" "}
                            {PRIORITY_LABEL[task.priority]}
                            {task.dueDate ? `, prazo ${formatDateShort(task.dueDate)}` : ""}
                            {overdue ? ", atrasada" : ""}
                          </title>
                          {/*
                            Cartão em vez de bolinha com legenda solta: o nó
                            precisa dizer o que é sem o olho ter que casar um
                            ponto com um rótulo ao lado. A faixa da esquerda
                            carrega a prioridade, e a borda vermelha marca
                            atraso — cor nunca sozinha, sempre com texto.
                          */}
                          <rect
                            x={-CARTAO.w / 2}
                            y={-CARTAO.h / 2}
                            width={CARTAO.w}
                            height={CARTAO.h}
                            rx={10}
                            fill="var(--surface2)"
                            stroke={overdue ? "var(--danger)" : "var(--border)"}
                            strokeWidth={overdue ? 2 : 1}
                            opacity={task.completedAt ? 0.55 : 1}
                          />
                          <rect
                            x={-CARTAO.w / 2}
                            y={-CARTAO.h / 2 + 10}
                            width={4}
                            height={CARTAO.h - 20}
                            fill={PRIORITY_COLOR[task.priority]}
                            opacity={task.completedAt ? 0.5 : 1}
                          />
                          <foreignObject x={-CARTAO.w / 2 + 6} y={-CARTAO.h / 2} width={CARTAO.w - 8} height={CARTAO.h}>
                            <div
                              className="pointer-events-none flex h-full flex-col justify-center px-2"
                              style={{ opacity: task.completedAt ? 0.6 : 1 }}
                            >
                              <span
                                className={`truncate text-[13px] font-medium leading-tight text-[var(--foreground)] ${
                                  task.completedAt ? "line-through" : ""
                                }`}
                              >
                                {task.title}
                              </span>
                              <span className="flex items-center gap-1 truncate text-[12px] leading-snug text-[var(--muted)]">
                                <span
                                  className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: STATUS_COLOR[task.status] }}
                                />
                                {STATUS_LABEL[task.status]}
                                {task.dueDate && (
                                  <span
                                    className="tabular-nums"
                                    style={overdue ? { color: "var(--danger)" } : undefined}
                                  >
                                    · {overdue ? "! " : ""}
                                    {formatDateShort(task.dueDate)}
                                  </span>
                                )}
                                {total > 0 && (
                                  <span className="tabular-nums">
                                    · {done}/{total}
                                  </span>
                                )}
                              </span>
                            </div>
                          </foreignObject>
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {/* Por último, pra as ligações passarem por trás do nome. */}
              {!topicId && (
                <>
                  <circle r={44} fill="var(--accent)" />
                  <text
                    textAnchor="middle"
                    dy="5"
                    fontSize={13}
                    fontWeight={600}
                    fill="var(--accent-ink)"
                  >
                    ZXP
                  </text>
                </>
              )}
            </g>
          </g>
        </svg>
      )}

      {!asList && (
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-x-3 rounded-xl bg-[var(--surface2)] px-3 py-1.5 text-xs text-[var(--foreground)]">
        {Object.entries(STATUS_LABEL).map(([key, lbl]) => (
          <span key={key} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLOR[key] }} aria-hidden="true" />
            {lbl}
          </span>
        ))}
      </div>
      )}

      {modalTask && (
        <TaskModal
          task={modalTask}
          defaultTopicId={modalTask.topicId}
          defaultStatus={modalTask.status}
          onClose={() => setModalTask(null)}
        />
      )}
    </div>
  );
}
