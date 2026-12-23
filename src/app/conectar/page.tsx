"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthProvider } from "@/context/AuthContext";
import { Serra } from "@/components/altitude/Serra";
import { PortaDeEntrada } from "@/components/shared/PortaDeEntrada";
import { abrirSessaoDosMarcos } from "@/lib/marcos-sessao";

/** Passagem entre o login do app e as telas de marcos, montadas no servidor. */
export default function PaginaConectar() {
  return (
    <AuthProvider>
      <PortaDeEntrada>
        <Conectar />
      </PortaDeEntrada>
    </AuthProvider>
  );
}

function Conectar() {
  const [erro, setErro] = useState("");

  useEffect(() => {
    abrirSessaoDosMarcos()
      // Navegação completa: a página anterior, sem sessão, não pode vir do cache do roteador.
      .then(() => window.location.replace("/marcos"))
      .catch((e: Error) => setErro(e.message));
  }, []);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-[var(--background)] p-6 text-center">
      <span aria-hidden="true" className="relative h-28 w-full max-w-sm overflow-hidden rounded-3xl border border-[var(--border)]">
        <Serra versao="compacta" />
      </span>
      <p role={erro ? "alert" : "status"} className="max-w-sm text-[15px] text-[var(--muted)]">
        {erro || "Abrindo seus marcos…"}
      </p>
      {erro && (
        <Link href="/" className="botao">
          Voltar ao cronograma
        </Link>
      )}
    </main>
  );
}
