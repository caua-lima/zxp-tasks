import type { MetadataRoute } from "next";
import { FUNDO } from "@/lib/marca";

// Convenção de arquivo do Next.js: isto vira /manifest.webmanifest e é
// linkado no <head> automaticamente.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ZXP Tasks",
    short_name: "ZXP Tasks",
    description:
      "Cronograma do dia com cronômetro e seus objetivos. Um produto ZXP Solutions.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: FUNDO,
    theme_color: FUNDO,
    shortcuts: [
      { name: "Estou com vontade", url: "/ajuda?sos=1" },
      { name: "Meus marcos", url: "/marcos" },
      { name: "Contagens", url: "/contagem" },
    ],
    icons: [
      { src: "/manifest-icon-192", sizes: "192x192", type: "image/png" },
      { src: "/manifest-icon-512", sizes: "512x512", type: "image/png" },
    ],
  };
}
