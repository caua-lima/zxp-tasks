"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppProvider } from "@/context/AppContext";
import { ExecucaoProvider } from "@/context/ExecucaoContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { NavegacaoInferior } from "@/components/NavegacaoInferior";
import { Sidebar } from "@/components/Sidebar";
import { AccountPanel } from "@/components/shared/AccountPanel";
import { PortaDeEntrada } from "@/components/shared/PortaDeEntrada";
import { ToastProvider } from "@/components/shared/Toast";
import { ConexaoMarcos } from "./ConexaoMarcos";

const ABAS = [
  { href: "/marcos", rotulo: "Marcos" },
  { href: "/contagem", rotulo: "Contagem" },
  { href: "/sono", rotulo: "Sono" },
  { href: "/ajuda", rotulo: "Ajuda" },
  { href: "/conquistas", rotulo: "Conquistas" },
  { href: "/perfil", rotulo: "Avisos" },
];

/** Moldura das telas de marcos: a mesma barra lateral do resto do app. */
export function CascaMarcos({ conta, children }: { conta: string; children: ReactNode }) {
  return (
    <AuthProvider>
      <AppProvider>
        <ToastProvider>
          <PortaDeEntrada>
            {/* Mantém os alarmes do cronômetro de pé também nas telas de marcos. */}
            <ExecucaoProvider>
              <Moldura conta={conta}>{children}</Moldura>
            </ExecucaoProvider>
          </PortaDeEntrada>
        </ToastProvider>
      </AppProvider>
    </AuthProvider>
  );
}

function Moldura({ conta, children }: { conta: string; children: ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const caminho = usePathname();
  const [menuAberto, setMenuAberto] = useState(false);
  const fecharMenu = useCallback(() => setMenuAberto(false), []);
  const [contaAberta, setContaAberta] = useState(false);
  const abas = useRef<HTMLElement>(null);
  // O cookie é de quem entrou antes neste aparelho: nada dele pode aparecer.
  const outraConta = user?.id !== conta;

  // Em celular as seis abas não cabem: a aberta precisa estar à vista.
  useEffect(() => {
    const nav = abas.current;
    const atual = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && atual) nav.scrollLeft = atual.offsetLeft - nav.offsetLeft - (nav.clientWidth - atual.clientWidth) / 2;
  }, [caminho, outraConta]);

  useEffect(() => {
    if (outraConta) router.replace("/conectar");
  }, [outraConta, router]);
  if (outraConta) return null;

  return (
    <div className="flex h-dvh w-full">
      <ConexaoMarcos />
      <Sidebar
        selectedTopicId={null}
        onSelectTopic={(id) => router.push(id ? `/?projeto=${encodeURIComponent(id)}` : "/?tela=goals")}
        view={null}
        onChangeView={(v) => router.push(`/?tela=${v}`)}
        open={menuAberto}
        onClose={fecharMenu}
        onOpenAccount={() => setContaAberta(true)}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-[var(--border)] pl-[max(8px,env(safe-area-inset-left))] pr-[max(8px,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] sm:px-4">
          <nav ref={abas} aria-label="Marcos" className="sem-barra flex min-w-0 gap-1 overflow-x-auto py-2">
            {ABAS.map((a) => {
              const ativa = caminho === a.href || caminho.startsWith(`${a.href}/`);
              return (
                <Link
                  key={a.href}
                  href={a.href}
                  aria-current={ativa ? "page" : undefined}
                  className="botao shrink-0"
                >
                  {a.rotulo}
                </Link>
              );
            })}
          </nav>
        </header>
        <div className="marcos relative min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-2xl px-4 pt-5 pb-10 sm:px-5">{children}</div>
        </div>
        <NavegacaoInferior
          view={null}
          onChangeView={(v) => router.push(`/?tela=${v}`)}
          menuAberto={menuAberto}
          onMais={() => setMenuAberto(true)}
        />
      </main>
      {contaAberta && <AccountPanel onClose={() => setContaAberta(false)} />}
    </div>
  );
}
