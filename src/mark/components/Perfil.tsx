"use client";

import { useState } from "react";
import { Chave, Icone, Secao, SeletorHora } from "@/mark/components/ui";
import { CartaoNotificacoes } from "@/mark/components/Push";
import { MarcaZ } from "@/mark/components/Marca";
import { CartaoAssistenteSaude } from "@/mark/components/CartaoAssistenteSaude";
import { Icone as Traco } from "@/components/ui/Icone";

export type Preferencias = {
  nome: string;
  timezone: string;
  notifMarcos: boolean;
  notifResumoDiario: boolean;
  notifNoite: boolean;
  notifFoco: boolean;
  horaFoco: number;
  horaResumo: number;
  horaNoite: number;
};

export type Motor = { id: string; rotulo: string; modelo: string; gratuito: boolean };

export function Perfil({
  inicial,
  motor,
  assistenteUsaSaude,
}: {
  inicial: Preferencias;
  motor: Motor;
  assistenteUsaSaude: boolean;
}) {
  const [prefs, setPrefs] = useState(inicial);
  const [salvo, setSalvo] = useState(false);

  async function atualizar(patch: Partial<Preferencias>) {
    const antes = prefs;
    setPrefs((p) => ({ ...p, ...patch }));
    const r = await fetch("/api/mark/perfil", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!r.ok) {
      setPrefs(antes);
      return;
    }
    setSalvo(true);
    setTimeout(() => setSalvo(false), 1600);
  }

  const fusoDoAparelho = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const fusoDiferente = fusoDoAparelho && fusoDoAparelho !== prefs.timezone;

  return (
    <main className="space-y-3.5">
      <header className="cartao relative mb-5 flex items-center gap-4 overflow-hidden p-5">
        <span className="font-display relative flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand/12 text-[24px] font-bold text-brand">
          {prefs.nome.trim().charAt(0).toUpperCase() || "?"}
        </span>
        <div className="relative min-w-0 flex-1">
          <h1 className="truncate text-[22px] leading-tight font-semibold tracking-tight">
            {prefs.nome}
          </h1>
          <p className="text-[13px] text-apagado">Avisos e ajustes dos seus marcos</p>
        </div>
        {salvo && (
          <span className="surge relative shrink-0 rounded-lg bg-sucesso/15 px-2.5 py-1 text-[12px] font-semibold text-sucesso">
            Salvo
          </span>
        )}
      </header>

      <CartaoNotificacoes />

      <Secao titulo="Quando te avisar" className="pt-2" />

      <section className="cartao px-5 py-2">
        <div className="divide-y divide-white/6">
          <Chave
            ligado={prefs.notifMarcos}
            aoMudar={(v) => atualizar({ notifMarcos: v })}
            rotulo="Avisar a cada marco"
            descricao="No instante em que você bate, na véspera dos grandes, no recorde e antes da sua hora difícil. Entre 1h e 7h ele espera você acordar."
          />
          <Chave
            ligado={prefs.notifResumoDiario}
            aoMudar={(v) => atualizar({ notifResumoDiario: v })}
            rotulo="Resumo da manhã"
            descricao="Onde você está e qual é o próximo marco."
          />
          {prefs.notifResumoDiario && (
            <SeletorHora
              rotulo="Horário do resumo"
              valor={prefs.horaResumo}
              aoMudar={(h) => atualizar({ horaResumo: h })}
            />
          )}
          <Chave
            ligado={prefs.notifFoco}
            aoMudar={(v) => atualizar({ notifFoco: v })}
            rotulo="Foco do meio-dia"
            descricao="Um empurrão no meio do dia, lembrando pelo que você está segurando."
          />
          {prefs.notifFoco && (
            <SeletorHora
              rotulo="Horário do foco"
              valor={prefs.horaFoco}
              aoMudar={(h) => atualizar({ horaFoco: h })}
            />
          )}
          <Chave
            ligado={prefs.notifNoite}
            aoMudar={(v) => atualizar({ notifNoite: v })}
            rotulo="Fecho da noite"
            descricao="Um empurrão antes de dormir."
          />
          {prefs.notifNoite && (
            <SeletorHora
              rotulo="Horário da noite"
              valor={prefs.horaNoite}
              aoMudar={(h) => atualizar({ horaNoite: h })}
            />
          )}
        </div>
      </section>

      <Secao titulo="Ajustes" className="pt-3" />

      <CartaoMotor motor={motor} />

      <CartaoAssistenteSaude
        inicial={assistenteUsaSaude}
        provedorExterno={motor.id !== "local"}
        rotuloProvedor={motor.rotulo}
      />

      <section className="cartao p-5">
        <h2 className="text-[15px] font-semibold">Fuso horário</h2>
        <p className="mt-1 text-[13px] text-apagado">
          Usado para saber que horas são aí quando eu te aviso.
        </p>
        <p className="numeros mt-3 text-[14px] text-tinta">{prefs.timezone}</p>
        {fusoDiferente && (
          <button
            onClick={() => atualizar({ timezone: fusoDoAparelho })}
            className="mt-3 rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2 text-[13px] font-medium text-brand"
          >
            Usar o do aparelho ({fusoDoAparelho})
          </button>
        )}
      </section>

      <Secao titulo="Seus dados" className="pt-3" />

      <section className="cartao divide-y divide-borda px-5">
        <a
          href="/conquistas"
          className="flex items-center gap-3 py-3.5 text-[15px] text-tinta transition-colors active:text-brand"
        >
          <Icone tamanho="sm" apagado>
            🏆
          </Icone>
          <span className="flex-1">Minhas conquistas</span>
          <span className="text-fantasma"><Traco nome="proximo" tamanho={18} /></span>
        </a>
        <a
          href="/api/mark/exportar"
          className="flex items-center gap-3 py-3.5 text-[15px] text-tinta transition-colors active:text-brand"
        >
          <Icone tamanho="sm" apagado>
            💾
          </Icone>
          <span className="min-w-0 flex-1">
            Baixar meus dados
            <span className="mt-0.5 block text-[12.5px] text-apagado">
              Marcos, recaídas, contagens e conversas em JSON
            </span>
          </span>
          <span className="text-fantasma"><Traco nome="proximo" tamanho={18} /></span>
        </a>
      </section>

      <div className="flex flex-col items-center gap-2 pt-6 pb-2">
        <MarcaZ tamanho={22} cor="var(--color-apagado)" />
        <p className="assinatura text-[12px] text-fantasma">ZXP Solutions</p>
        <p className="mt-2 text-center text-[12px] leading-relaxed text-fantasma">
          O ZXP Tasks não substitui médico, psicólogo ou psiquiatra.
          <br />
          Se precisar de ajuda agora: CVV — 188, gratuito, 24 horas.
        </p>
      </div>
    </main>
  );
}

function CartaoMotor({ motor }: { motor: Motor }) {
  const local = motor.id === "local";
  return (
    <section className="cartao relative overflow-hidden p-5">
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Icone tamanho="sm">{local ? "⚙️" : "✨"}</Icone>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">Motor da aba Ajuda</h2>
            <p className="mt-0.5 truncate text-[13px] text-apagado">{motor.rotulo}</p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-lg px-2.5 py-1 text-[12px] font-semibold ${
            motor.gratuito ? "bg-sucesso/15 text-sucesso" : "bg-brand/15 text-brand"
          }`}
        >
          {motor.gratuito ? "Grátis" : "Pago"}
        </span>
      </div>
      <p className="relative mt-3 text-[13px] leading-relaxed text-suave">
        {local
          ? "Rodando sem nenhuma API: as respostas são montadas aqui mesmo, com os seus números reais. Nunca falha e nunca cobra. Para deixar a conversa mais natural, dá para ligar um provedor com nível gratuito (Groq ou Google Gemini) nas variáveis de ambiente."
          : `Conversa gerada por ${motor.rotulo} (${motor.modelo}). Se esse provedor cair ou bater o limite diário, o motor local assume na hora — a conversa não para.`}
      </p>
    </section>
  );
}

