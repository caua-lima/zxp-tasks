import { useId } from "react";

/**
 * A serra antes do amanhecer. É cenário: não informa nada, não recebe toque e o
 * leitor de tela passa direto.
 *
 * - `ampla` e `compacta` são as faixas onde a trilha do dia é desenhada por cima
 *   (`Trilha`). Esticam até a caixa, porque a rota é medida em frações dela.
 * - `recortada` é a paisagem sozinha (entrada, rodapé do menu): mantém a
 *   proporção e corta o que sobra.
 */
type Versao = "ampla" | "compacta" | "recortada";

/** Encosta da frente. A da `compacta` abre mais cedo, pra rota caber dentro dela. */
const FRENTE: Record<Versao, string> = {
  ampla: "M18 100 27 88 34 82 41 73 48 65 52 58 57 54 63 47 68 40 73 36 78 32 82 27 85 25 88 32 91 37 94 46 100 53V100Z",
  compacta: "M6 100 15 90 22 80 30 72 38 63 45 56 52 51 60 43 67 38 74 32 80 28 85 25 88 33 92 41 96 47 100 55V100Z",
  recortada: "M0 100V84L9 78 17 80 26 70 34 66 43 55 50 57 58 47 66 40 73 31 78 34 85 44 92 50 100 60V100Z",
};
/** Faces viradas pra lua: é a luz que dá volume, não o contorno. */
const LUZ: Record<Versao, string> = {
  ampla: "M85 25 82 27 78 32 73 36 76 45 71 56 77 49 80 58 82 44ZM57 54 52 58 48 65 41 73 47 74 45 84 52 74 55 68Z",
  compacta: "M85 25 80 28 74 32 67 38 72 46 66 58 74 50 78 60 81 43ZM45 56 38 63 30 72 37 73 34 84 42 73 47 66Z",
  recortada: "M73 31 66 40 58 47 63 54 57 68 66 58 70 70 72 50ZM43 55 34 66 26 70 34 72 31 84 39 73 43 66Z",
};
const CRISTA: Record<Versao, string> = {
  ampla: "M48 65 52 58 57 54 63 47 68 40 73 36 78 32 82 27 85 25 88 32 91 37",
  compacta: "M38 63 45 56 52 51 60 43 67 38 74 32 80 28 85 25 88 33 92 41",
  recortada: "M43 55 50 57 58 47 66 40 73 31 78 34 85 44",
};
const ESTRELAS = [
  [8, 14, 0.5], [17, 30, 0.35], [24, 9, 0.6], [33, 22, 0.4], [41, 12, 0.5], [49, 31, 0.35],
  [55, 8, 0.45], [71, 13, 0.6], [79, 7, 0.35], [92, 16, 0.5], [97, 30, 0.35],
] as const;

export function Serra({ versao, className }: { versao: Versao; className?: string }) {
  const id = useId().replace(/[^\w-]/g, "");
  const estica = versao !== "recortada";
  return (
    <span aria-hidden="true" className={`pointer-events-none absolute inset-0 block overflow-hidden ${className ?? ""}`}>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio={estica ? "none" : "xMidYMax slice"}
        focusable="false"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id={`${id}ceu`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0a1424" />
            <stop offset="0.55" stopColor="#12294a" />
            <stop offset="1" stopColor="#27517f" />
          </linearGradient>
          <linearGradient id={`${id}longe`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2b5480" />
            <stop offset="1" stopColor="#1d3d63" />
          </linearGradient>
          <linearGradient id={`${id}meio`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1c3a5f" />
            <stop offset="1" stopColor="#132a48" />
          </linearGradient>
          <linearGradient id={`${id}frente`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor="#142c4c" />
            <stop offset="1" stopColor="#0a1629" />
          </linearGradient>
          <linearGradient id={`${id}nevoa`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ace5ff" stopOpacity="0" />
            <stop offset="0.6" stopColor="#ace5ff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#ace5ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill={`url(#${id}ceu)`} />
        <path
          d="M0 62 7 55 13 58 21 46 27 50 35 39 40 44 48 36 54 43 61 38 68 46 76 40 84 48 91 43 100 50V100H0Z"
          fill={`url(#${id}longe)`}
        />
        <path d="M35 39 40 44 37 56 32 60ZM21 46 27 50 24 60 18 62ZM48 36 54 43 51 55 46 58ZM76 40 84 48 80 58 74 56Z" fill="#7bb8ff" opacity="0.13" />
        <rect y="48" width="100" height="24" fill={`url(#${id}nevoa)`} />
        <path
          d="M0 78 6 72 12 74 20 63 26 67 33 58 39 64 46 60 53 66 60 58 67 62 75 54 83 61 92 56 100 64V100H0Z"
          fill={`url(#${id}meio)`}
        />
        <path d="M33 58 39 64 35 76 29 78ZM20 63 26 67 22 78 16 80ZM60 58 67 62 63 74 57 76Z" fill="#7bb8ff" opacity="0.1" />
        <rect y="66" width="100" height="26" fill={`url(#${id}nevoa)`} />
        <path d={FRENTE[versao]} fill={`url(#${id}frente)`} />
        <path d={LUZ[versao]} fill="#7bb8ff" opacity="0.12" />
        <path
          d={CRISTA[versao]}
          fill="none"
          stroke="#ace5ff"
          strokeOpacity="0.55"
          strokeWidth="1.4"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Fora do SVG esticado, senão a lua viraria um ovo. */}
      {ESTRELAS.map(([x, y, opacidade]) => (
        <span
          key={x}
          className="absolute h-[2px] w-[2px] rounded-full bg-[#dff3ff]"
          style={{ left: `${x}%`, top: `${y}%`, opacity: opacidade }}
        />
      ))}
      <span
        className="absolute h-[15px] w-[15px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e6f5ff]"
        style={{ left: "62%", top: "24%", boxShadow: "0 0 22px 5px rgba(172, 229, 255, 0.28)" }}
      />
    </span>
  );
}
