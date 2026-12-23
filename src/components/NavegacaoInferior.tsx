"use client";

import { PRINCIPAIS, telaDoMenu, ViewKey } from "@/lib/navegacao";
import { Icone } from "./ui/Icone";

/**
 * Os destinos do dia a dia ao alcance do polegar. "Mais" abre o menu inteiro e
 * fica marcado quando a tela atual só existe lá dentro.
 *
 * Fica no fluxo da página, e não flutuando: assim nada do conteúdo passa por
 * baixo dela.
 */
export function NavegacaoInferior({
  view,
  onChangeView,
  menuAberto,
  onMais,
}: {
  view: ViewKey | null;
  onChangeView: (view: ViewKey) => void;
  menuAberto: boolean;
  onMais: () => void;
}) {
  const atual = telaDoMenu(view);
  const naBarra = PRINCIPAIS.some((d) => d.view === atual);
  const classe = (ativo: boolean) =>
    `flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition-colors duration-150 ${
      ativo ? "text-[var(--gelo)]" : "text-[var(--muted)]"
    }`;
  const marca = (ativo: boolean) => (
    <span aria-hidden="true" className={`h-[3px] w-6 rounded-full ${ativo ? "bg-[var(--gelo)]" : "bg-transparent"}`} />
  );
  return (
    <nav
      aria-label="Principal"
      className="flex shrink-0 border-t border-[var(--border)] bg-[var(--sidebar)] pb-[env(safe-area-inset-bottom)] pl-[max(4px,env(safe-area-inset-left))] pr-[max(4px,env(safe-area-inset-right))] md:hidden"
    >
      {PRINCIPAIS.map((d) => {
        const ativo = atual === d.view;
        return (
          <button
            key={d.view}
            onClick={() => onChangeView(d.view)}
            aria-current={ativo ? "page" : undefined}
            aria-label={d.rotulo}
            className={classe(ativo)}
          >
            {marca(ativo)}
            <Icone nome={d.icone} tamanho={22} />
            {d.curto ? (
              <>
                <span className="min-[375px]:hidden">{d.curto}</span>
                <span className="hidden min-[375px]:inline">{d.rotulo}</span>
              </>
            ) : (
              d.rotulo
            )}
          </button>
        );
      })}
      <button
        onClick={onMais}
        aria-haspopup="dialog"
        aria-expanded={menuAberto}
        aria-label="Mais: abrir o menu"
        className={classe(!naBarra)}
      >
        {marca(!naBarra)}
        <Icone nome="mais" tamanho={22} />
        Mais
      </button>
    </nav>
  );
}
