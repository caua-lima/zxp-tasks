"use client";

import { forwardRef } from "react";
import { Icone as Traco } from "@/components/ui/Icone";

type BotaoProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: "cheio" | "vazio" | "perigo" | "fantasma";
  carregando?: boolean;
};

export function Botao({
  variante = "cheio",
  carregando,
  className = "",
  children,
  disabled,
  ...resto
}: BotaoProps) {
  const estilos = {
    cheio: "botao-primario",
    vazio: "",
    perigo: "text-perigo",
    fantasma: "bg-transparent text-suave",
  }[variante];

  return (
    <button
      {...resto}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      className={`botao ${estilos} ${className}`}
    >
      {carregando && (
        <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

export const Campo = forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { rotulo?: string; dica?: string }
>(function Campo({ rotulo, dica, className = "", ...resto }, ref) {
  return (
    <label className="block">
      {rotulo && (
        <span className="rotulo">{rotulo}</span>
      )}
      <input
        ref={ref}
        {...resto}
        className={`campo ${className}`}
      />
      {dica && <span className="mt-1.5 block text-xs text-apagado">{dica}</span>}
    </label>
  );
});

export function Area({
  rotulo,
  dica,
  className = "",
  ...resto
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { rotulo?: string; dica?: string }) {
  return (
    <label className="block">
      {rotulo && (
        <span className="rotulo">{rotulo}</span>
      )}
      <textarea
        {...resto}
        className={`campo resize-y ${className}`}
      />
      {dica && <span className="mt-1.5 block text-xs text-apagado">{dica}</span>}
    </label>
  );
}

export function Aviso({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p className="surge rounded-2xl border border-perigo/25 bg-perigo/10 px-4 py-3 text-sm text-perigo">
      {children}
    </p>
  );
}

export function Chave({
  ligado,
  aoMudar,
  rotulo,
  descricao,
}: {
  ligado: boolean;
  aoMudar: (v: boolean) => void;
  rotulo: string;
  descricao?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={() => aoMudar(!ligado)}
      className="flex w-full items-center justify-between gap-4 py-3.5 text-left"
    >
      <span className="min-w-0">
        <span className="block text-[15px] text-tinta">{rotulo}</span>
        {descricao && <span className="mt-0.5 block text-[13px] text-apagado">{descricao}</span>}
      </span>
      <span
        className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${
          ligado ? "bg-brand" : "bg-white/12"
        }`}
      >
        <span
          className={`absolute top-[2px] size-[27px] rounded-full bg-white shadow transition-all ${
            ligado ? "left-[22px]" : "left-[2px]"
          }`}
        />
      </span>
    </button>
  );
}

/** Escolha de hora cheia (0-23). Usado nas contagens e nas preferências. */
export function SeletorHora({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string;
  valor: number;
  aoMudar: (h: number) => void;
}) {
  return (
    <label className="surge flex items-center justify-between gap-4 py-3.5">
      <span className="text-[14px] text-suave">{rotulo}</span>
      <select
        value={valor}
        onChange={(e) => aoMudar(Number(e.target.value))}
        className="campo numeros w-28"
      >
        {Array.from({ length: 24 }, (_, h) => (
          <option key={h} value={h} className="bg-elevado">
            {String(h).padStart(2, "0")}:00
          </option>
        ))}
      </select>
    </label>
  );
}

/* ------------------------- primitivos de layout -------------------------- */

/**
 * Emoji numa caixa com tinta da marca. É o que dá peso ao item numa lista e
 * faz Marcos, Contagens e Conquistas parecerem o mesmo app.
 */
export function Icone({
  children,
  tamanho = "md",
  apagado,
}: {
  children: React.ReactNode;
  tamanho?: "sm" | "md" | "lg";
  apagado?: boolean;
}) {
  const medida = { sm: "size-9 text-base", md: "size-11 text-xl", lg: "size-14 text-2xl" }[tamanho];
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-2xl ${medida} ${
        apagado ? "bg-white/[0.05]" : "bg-brand/12"
      }`}
    >
      {children}
    </span>
  );
}

/** Cabeçalho de seção: rótulo pequeno à esquerda, ação opcional à direita. */
export function Secao({
  titulo,
  acao,
  className = "",
}: {
  titulo: string;
  acao?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`mb-3 flex items-baseline justify-between gap-3 ${className}`}>
      <h2 className="titulo-secao text-tinta">
        {titulo}
      </h2>
      {acao}
    </div>
  );
}

/**
 * Número grande com rótulo embaixo — o padrão de destaque do app, nascido no
 * cartão de contagem. `aceso` liga a cor da marca.
 */
export function NumeroHeroi({
  valor,
  rotulo,
  aceso = true,
  tamanho = "lg",
}: {
  valor: string;
  rotulo: string;
  aceso?: boolean;
  tamanho?: "md" | "lg";
}) {
  return (
    <div>
      <p
        className={`numeros font-display leading-[0.85] font-extrabold ${
          tamanho === "lg" ? "text-[64px]" : "text-[40px]"
        } ${aceso ? "text-brand" : "text-tinta"}`}
      >
        {valor}
      </p>
      <p className="mt-1.5 text-[13px] text-apagado">
        {rotulo}
      </p>
    </div>
  );
}

/**
 * Barra de progresso com percentual opcional à direita. O `sufixo` existe
 * porque "68%" sozinho não diz percentual de quê — "68% do caminho", sim.
 */
export function Progresso({
  fracao,
  rotulo,
  percentual,
  sufixo,
}: {
  fracao: number;
  rotulo?: React.ReactNode;
  percentual?: boolean;
  sufixo?: string;
}) {
  // A barra tem largura mínima para o fiapo aparecer; se o rótulo arredondasse
  // para baixo, ele diria "0%" ao lado de uma barra que já começou.
  const bruto = Math.max(0, Math.min(1, fracao));
  const pct = bruto > 0 ? Math.max(1, Math.round(bruto * 100)) : 0;
  return (
    <div>
      {rotulo && <div className="mb-1.5 text-[12px]">{rotulo}</div>}
      <div className="h-1.5 overflow-hidden rounded-full bg-white/8">
        <div
          className="h-full rounded-full bg-brand transition-[width] duration-1000"
          style={{ width: `${pct}%` }}
        />
      </div>
      {percentual && (
        <p className="numeros mt-1.5 text-right text-[12px] text-fantasma">
          {pct}%{sufixo ? " " + sufixo : ""}
        </p>
      )}
    </div>
  );
}

/**
 * Botão de editar, sempre com o rótulo: um "⋯" ou um "Ajustes" cinza no canto
 * não se acha, e quem quer corrigir uma data erra a procura antes de errar o
 * toque. `aberto` acende o botão enquanto o painel de edição está na tela.
 */
export function BotaoEditar({
  aoClicar,
  aberto,
  rotulo = "Editar",
}: {
  aoClicar: () => void;
  aberto?: boolean;
  rotulo?: string;
}) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-expanded={aberto}
      className="botao botao-menor shrink-0"
    >
      <Traco nome={aberto ? "fechar" : "editar"} tamanho={16} />
      {aberto ? "Fechar" : rotulo}
    </button>
  );
}
