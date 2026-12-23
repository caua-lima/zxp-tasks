"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthProvider } from "@/context/AuthContext";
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
    <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p role={erro ? "alert" : "status"} className="max-w-sm text-sm leading-relaxed text-[var(--muted)]">
        {erro || "Abrindo seus marcos…"}
      </p>
      {erro && (
        <Link href="/" className="text-sm font-medium text-[var(--accent)]">
          Voltar ao cronograma
        </Link>
      )}
    </div>
  );
}
