"use client";

import { useEffect, useRef, useState } from "react";
import { ARTE, Formato, marcas, percorrer, Ponto } from "@/lib/percurso";
import { Serra } from "./Serra";

const DURACAO_MS = 420;

/**
 * Vai do valor anterior ao novo UMA vez, quando ele muda. O traço e o marcador
 * saem da mesma conta a cada quadro, então nunca se desencontram no caminho.
 */
function useFracaoAnimada(alvo: number): number {
  const [valor, setValor] = useState(alvo);
  const atual = useRef(alvo);
  useEffect(() => {
    const de = atual.current;
    if (de === alvo) return;
    const parado = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let quadro = 0;
    let inicio: number | null = null;
    const passo = (agora: number) => {
      inicio ??= agora;
      const t = parado ? 1 : Math.min(1, (agora - inicio) / DURACAO_MS);
      atual.current = t === 1 ? alvo : de + (alvo - de) * (1 - (1 - t) ** 3);
      setValor(atual.current);
      if (t < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [alvo]);
  return valor;
}

const linha = (pontos: Ponto[]) => pontos.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");

/**
 * A serra com o caminho do dia por cima. `fracao` nula é paisagem em repouso:
 * sem rota, porque não há o que percorrer.
 */
export function TrilhaDoDia({
  formato,
  fracao,
  etapas,
  className,
}: {
  formato: Formato;
  fracao: number | null;
  etapas: number;
  className?: string;
}) {
  const animada = useFracaoAnimada(fracao ?? 0);
  const { largura, altura } = ARTE[formato];
  const p = percorrer(formato, animada);
  const em = ({ x, y }: Ponto) => ({ left: `${(x / largura) * 100}%`, top: `${(y / altura) * 100}%` });
  return (
    <div aria-hidden="true" className={`pointer-events-none ${className ?? ""}`}>
      <Serra versao={formato} />
      {fracao !== null && (
        <>
          <svg
            viewBox={`0 0 ${largura} ${altura}`}
            preserveAspectRatio="none"
            focusable="false"
            className="absolute inset-0 h-full w-full"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline
              points={linha(p.restante)}
              stroke="#8ba2c0"
              strokeWidth="2"
              strokeDasharray="0.1 6"
              vectorEffect="non-scaling-stroke"
            />
            {animada > 0 && (
              <polyline points={linha(p.vencido)} stroke="#ace5ff" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {marcas(formato, etapas).map((m, i) => (
            <span
              key={i}
              className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#0a1629]"
              style={{ ...em(m), background: (i + 1) / etapas <= animada + 1e-9 ? "#ace5ff" : "#6884a6" }}
            />
          ))}
          {/* Bandeira: a haste nasce no cume. */}
          <svg
            viewBox="0 0 16 22"
            width="16"
            height="22"
            focusable="false"
            className="absolute -translate-y-full"
            style={{ ...em(p.cume), marginLeft: -1 }}
          >
            <path d="M1.5 22V1.5" stroke="#f1f6ff" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M2 2.5h11l-3 3.6 3 3.6H2Z" fill={animada >= 1 ? "#70d9aa" : "#7bb8ff"} />
          </svg>
          <span
            className="absolute h-[13px] w-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#071528] bg-[#f1f6ff]"
            style={{ ...em(p.atual), boxShadow: "0 0 0 5px rgba(172, 229, 255, 0.28)" }}
          />
        </>
      )}
    </div>
  );
}
