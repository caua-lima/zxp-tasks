/**
 * Os ícones do app: traço uniforme de 1,8 numa grade de 24, na cor do texto em
 * volta. São sempre decorativos; o nome da ação vem do texto ou do
 * `aria-label` de quem os usa.
 */
const DESENHOS = {
  cronograma: "M12 7v5l3.2 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z",
  hoje: "M12 3.8v2.4M12 17.8v2.4M3.8 12h2.4M17.8 12h2.4M6.2 6.2l1.7 1.7M16.1 16.1l1.7 1.7M6.2 17.8l1.7-1.7M16.1 7.9l1.7-1.7M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z",
  projetos: "M3.8 7.2c0-.9.7-1.6 1.6-1.6h4l2 2.3h7.2c.9 0 1.6.7 1.6 1.6v7.3c0 .9-.7 1.6-1.6 1.6H5.4c-.9 0-1.6-.7-1.6-1.6V7.2Z",
  metas: "M6 20.5V4M6 4.8h10.8l-2.4 3.7 2.4 3.7H6",
  mais: "M4.5 7h15M4.5 12h15M4.5 17h15",
  relatorio: "M5 20V11M12 20V4.5M19 20v-6.5",
  revisao: "M5.5 5h13c.6 0 1 .4 1 1v12.5c0 .6-.4 1-1 1h-13c-.6 0-1-.4-1-1V6c0-.6.4-1 1-1ZM4.5 9.5h15M8.5 3.5V6M15.5 3.5V6M9 14.2l2 2 4-4",
  mapa: "M12 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4ZM5 4.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM19 4.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM19 16.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM6.4 7.2l3.5 3M17.6 7.2l-3.5 3M17.6 16.8l-3.5-3",
  acessos: "M9 5a3.3 3.3 0 1 0 0 6.6A3.3 3.3 0 0 0 9 5ZM3.2 19c.4-3 2.8-4.8 5.8-4.8s5.4 1.8 5.8 4.8M15.8 5.4a3 3 0 0 1 0 5.8M17.6 14.6c1.8.6 3 2.2 3.2 4.4",
  marcos: "M4 19.5 9.6 9l3.4 5.6 2-3 5 7.9H4ZM15.8 5.2l1 1.9 2.1.3-1.5 1.5.3 2.1",
  contagem: "M7 3.8h10M7 20.2h10M8 3.8c0 4.4 8 5 8 8.2s-8 3.8-8 8.2M16 3.8c0 4.4-8 5-8 8.2s8 3.8 8 8.2",
  sono: "M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z",
  ajuda: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM9.6 9.4c.2-1.4 1.2-2.2 2.5-2.2 1.4 0 2.4.9 2.4 2.1 0 1.8-2.4 2-2.4 3.8M12 16.5v.1",
  busca: "M10.8 4.5a6.3 6.3 0 1 0 0 12.6 6.3 6.3 0 0 0 0-12.6ZM15.5 15.5l4.3 4.3",
  filtro: "M4.5 6.5h15M7.5 12h9M10.5 17.5h3",
  dados: "M12 4c4.1 0 7 1.2 7 2.7s-2.9 2.7-7 2.7-7-1.2-7-2.7S7.9 4 12 4ZM5 6.7v10.6C5 18.8 7.9 20 12 20s7-1.2 7-2.7V6.7M5 12c0 1.5 2.9 2.7 7 2.7s7-1.2 7-2.7",
  conta: "M12 4.2a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8ZM4.8 20c.5-3.7 3.4-5.6 7.2-5.6s6.7 1.9 7.2 5.6",
  iniciar: "M8 5.2v13.6L18.8 12 8 5.2Z",
  pausar: "M8.5 5.5v13M15.5 5.5v13",
  concluir: "m5 12.6 4.6 4.6L19.2 7",
  reabrir: "M4.8 5v5h5M5.3 10A7.4 7.4 0 1 1 4.7 14",
  editar: "M4.5 19.5l.9-4L15.9 5a2 2 0 0 1 2.9 0l.2.2a2 2 0 0 1 0 2.9L8.5 18.6l-4 .9ZM14.2 6.8l3 3",
  fechar: "m6.5 6.5 11 11M17.5 6.5l-11 11",
  adicionar: "M12 5v14M5 12h14",
  menos: "M5 12h14",
  opcoes: "M12 5.6v.1M12 12v.1M12 18.4v.1",
  voz: "M12 3.8a2.8 2.8 0 0 0-2.8 2.8v4.8a2.8 2.8 0 0 0 5.6 0V6.6A2.8 2.8 0 0 0 12 3.8ZM5.8 11.4a6.2 6.2 0 0 0 12.4 0M12 17.6v3",
  aviso: "M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.7H5l1.5-1.7ZM10 20.6h4",
  foco: "M4.5 9V5.5c0-.6.4-1 1-1H9M15 4.5h3.5c.6 0 1 .4 1 1V9M19.5 15v3.5c0 .6-.4 1-1 1H15M9 19.5H5.5c-.6 0-1-.4-1-1V15",
  intervalo: "M5 9h11v5.5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9ZM16 10.5h1.6a2.2 2.2 0 0 1 0 4.4H16M8.5 3.8v2M12.5 3.8v2",
  agenda: "M5.5 5h13c.6 0 1 .4 1 1v12.5c0 .6-.4 1-1 1h-13c-.6 0-1-.4-1-1V6c0-.6.4-1 1-1ZM4.5 9.5h15M8.5 3.5V6M15.5 3.5V6",
  esperar: "M6 4h12M6 20h12M12 4v11M8 11.5l4 4 4-4",
  pular: "M5.5 6v12l8-6-8-6ZM17.5 6v12",
  excluir: "M5 7h14M9.5 7V4.8h5V7M7 7l.8 12.2h8.4L17 7M10.3 10.5v5.5M13.7 10.5v5.5",
  arquivar: "M4 5.5h16v4H4v-4ZM5.5 9.5v9h13v-9M10 13h4",
  restaurar: "M12 15.5V9.8M9.4 12.2 12 9.6l2.6 2.6M4 5.5h16M5.5 5.5v13h13v-13",
  anterior: "m14.5 5.5-6.5 6.5 6.5 6.5",
  proximo: "m9.5 5.5 6.5 6.5-6.5 6.5",
  abrir: "m5.5 9.5 6.5 6.5 6.5-6.5",
  recolher: "m5.5 14.5 6.5-6.5 6.5 6.5",
  subir: "M12 19V5M6 11l6-6 6 6",
  descer: "M12 5v14M6 13l6 6 6-6",
  juntos: "M8.8 6v12M15.2 6v12M4 9v6M20 9v6",
  link: "M10 14a3.6 3.6 0 0 0 5.2.2l3-3a3.6 3.6 0 0 0-5.1-5.1l-1 1M14 10a3.6 3.6 0 0 0-5.2-.2l-3 3a3.6 3.6 0 0 0 5.1 5.1l1-1",
  alerta: "M12 4.2 21 19.5H3L12 4.2ZM12 10v4.4M12 17v.1",
  copiar: "M8.5 8.5h10v11h-10v-11ZM5.5 15.5v-11h10",
  baixar: "M12 4v10.5M7.6 10.4l4.4 4.4 4.4-4.4M5 19.5h14",
  sacola: "M6 8h12l1 11.5H5L6 8ZM9 10.5V7a3 3 0 0 1 6 0v3.5",
  camera: "M4 8h3.4l1.5-2.4h6.2L16.6 8H20v10.5H4V8ZM12 10.2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
} as const;

export type NomeDoIcone = keyof typeof DESENHOS;

export function Icone({ nome, tamanho = 20, className }: { nome: NomeDoIcone; tamanho?: number; className?: string }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill={nome === "iniciar" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={nome === "opcoes" ? 2.6 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className ?? ""}`}
    >
      <path d={DESENHOS[nome]} />
    </svg>
  );
}
