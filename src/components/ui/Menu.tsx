"use client";

import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { focaveis, useCamada } from "../shared/useCamada";
import { Icone, NomeDoIcone } from "./Icone";

export interface ItemDeMenu {
  rotulo: string;
  icone?: NomeDoIcone;
  /** Uma linha embaixo, quando o nome não basta. */
  dica?: string;
  perigo?: boolean;
  aoEscolher: () => void;
}

const LARGURA = 256;
const MARGEM = 8;

/**
 * Botão de opções com as ações menos usadas. Existe em todo tamanho de tela:
 * ação que só aparecia com o mouse em cima não existia no celular nem no teclado.
 */
export function Menu({
  rotulo,
  itens,
  className = "botao botao-icone",
  children,
}: {
  /** Nome acessível, com o alvo: "Opções de Casa". */
  rotulo: string;
  itens: ItemDeMenu[];
  className?: string;
  children?: ReactNode;
}) {
  const [aberto, setAberto] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const id = useId();

  function abrir() {
    const r = botao.current!.getBoundingClientRect();
    const left = Math.max(MARGEM, Math.min(r.right - LARGURA, window.innerWidth - LARGURA - MARGEM));
    // Abre pra cima quando embaixo não cabe.
    const altura = itens.length * 48 + 16;
    const cabe = r.bottom + altura + MARGEM < window.innerHeight || r.top < altura;
    setAberto(cabe ? { left, top: r.bottom + 4 } : { left, bottom: window.innerHeight - r.top + 4 });
  }

  if (itens.length === 0) return null;
  return (
    <>
      <button
        ref={botao}
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!aberto}
        aria-controls={aberto ? id : undefined}
        aria-label={rotulo}
        title={rotulo}
        onClick={(e) => {
          e.stopPropagation();
          abrir();
        }}
        className={className}
      >
        {children ?? <Icone nome="opcoes" />}
      </button>
      {aberto && (
        <Painel
          id={id}
          rotulo={rotulo}
          itens={itens}
          posicao={aberto}
          aoFechar={() => setAberto(null)}
        />
      )}
    </>
  );
}

function Painel({
  id,
  rotulo,
  itens,
  posicao,
  aoFechar,
}: {
  id: string;
  rotulo: string;
  itens: ItemDeMenu[];
  posicao: React.CSSProperties;
  aoFechar: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useCamada(ref, true, aoFechar);
  // Com um cronômetro correndo, quem abriu o menu redesenha a cada segundo:
  // depender de `aoFechar` jogaria o foco de volta pro primeiro item toda vez.
  const fechar = useRef(aoFechar);
  useEffect(() => {
    fechar.current = aoFechar;
  });
  useEffect(() => {
    if (ref.current) focaveis(ref.current)[0]?.focus();
    // Rolou ou mudou de tamanho: o botão saiu do lugar, e o menu ficaria solto.
    const sair = (e: Event) => {
      if (!(e.target instanceof Node) || !ref.current?.contains(e.target)) fechar.current();
    };
    window.addEventListener("resize", sair);
    window.addEventListener("scroll", sair, true);
    return () => {
      window.removeEventListener("resize", sair);
      window.removeEventListener("scroll", sair, true);
    };
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    const lista = focaveis(ref.current!);
    const i = lista.indexOf(document.activeElement as HTMLElement);
    const alvo = { ArrowDown: (i + 1) % lista.length, ArrowUp: (i - 1 + lista.length) % lista.length, Home: 0, End: lista.length - 1 }[e.key];
    if (alvo === undefined) return;
    e.preventDefault();
    lista[alvo].focus();
  }

  return createPortal(
    // O React propaga o evento pela árvore de componentes, não pela do DOM: sem
    // isto, escolher uma opção também "clicava" no cartão que contém o menu.
    <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <div className="fixed inset-0 z-[79]" onClick={aoFechar} />
      <div
        ref={ref}
        id={id}
        role="menu"
        aria-label={rotulo}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="fixed z-[80] max-h-[70dvh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-1.5 shadow-2xl outline-none"
        style={{ ...posicao, width: LARGURA }}
      >
        {itens.map((item) => (
          <button
            key={item.rotulo}
            type="button"
            role="menuitem"
            onClick={() => {
              aoFechar();
              item.aoEscolher();
            }}
            className={`item py-2 hover:bg-[var(--surface3)] focus-visible:bg-[var(--surface3)] ${
              item.perigo ? "text-[var(--danger)] hover:text-[var(--danger)]" : "text-[var(--foreground)]"
            }`}
          >
            {item.icone && <Icone nome={item.icone} />}
            <span className="min-w-0">
              <span className="block">{item.rotulo}</span>
              {item.dica && <span className="block text-xs font-normal text-[var(--muted)]">{item.dica}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
}
