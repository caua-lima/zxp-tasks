import Link from "next/link";
import { FormMarco } from "@/mark/components/FormMarco";
import { Icone as Traco } from "@/components/ui/Icone";

export default function NovoMarco() {
  return (
    <main>
      <header className="mb-6">
        <Link href="/marcos" className="botao botao-menor">
          <Traco nome="anterior" tamanho={16} /> Voltar
        </Link>
        <h1 className="mt-3 text-[26px] font-semibold tracking-tight">Novo marco</h1>
        <p className="mt-1 text-[14px] text-apagado">
          A partir do momento em que você salvar, o relógio corre.
        </p>
      </header>
      <FormMarco />
    </main>
  );
}
