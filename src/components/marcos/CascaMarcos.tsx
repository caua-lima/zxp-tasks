"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppProvider } from "@/context/AppContext";
import { ExecucaoProvider } from "@/context/ExecucaoContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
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
  const [contaAberta, setContaAberta] = useState(false);

  // O cookie é de quem entrou antes neste aparelho: nada dele pode aparecer.
  const outraConta = user?.id !== conta;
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
        onClose={() => setMenuAberto(false)}
        onOpenAccount={() => setContaAberta(true)}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-1 border-b border-[var(--border)] px-2 pt-[env(safe-area-inset-top)] sm:px-4">
          <button
            onClick={() => setMenuAberto(true)}
            aria-label="Abrir menu"
            className="min-h-[44px] shrink-0 px-2 text-[var(--muted)] md:hidden"
          >
            ☰
          </button>
          <nav aria-label="Marcos" className="sem-barra flex min-w-0 flex-1 gap-1 overflow-x-auto py-2">
            {ABAS.map((a) => {
              const ativa = caminho === a.href || caminho.startsWith(`${a.href}/`);
              return (
                <Link
                  key={a.href}
                  href={a.href}
                  aria-current={ativa ? "page" : undefined}
                  className={`flex min-h-[40px] shrink-0 items-center rounded-md px-3 text-sm font-medium ${
                    ativa
                      ? "bg-[var(--surface2)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--surface)]"
                  }`}
                >
                  {a.rotulo}
                </Link>
              );
            })}
          </nav>
        </header>
        <div className="marcos min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-lg px-5 pt-5 pb-10">{children}</div>
        </div>
      </main>
      {contaAberta && <AccountPanel onClose={() => setContaAberta(false)} />}
    </div>
  );
}
