import type { Metadata, Viewport } from "next";
import { Inter, Sora } from "next/font/google";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { FUNDO } from "@/lib/marca";
import "./globals.css";

// Inter no operacional; Sora nos números e títulos de impacto.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ZXP Tasks",
  description:
    "Cronograma do dia com cronômetro e seus objetivos. Um produto ZXP Solutions.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ZXP Tasks",
  },
};

export const viewport: Viewport = {
  themeColor: FUNDO,
  width: "device-width",
  initialScale: 1,
  // O conteúdo vai até as bordas do aparelho; quem toca nelas (topo, barra
  // inferior, diálogos) soma `env(safe-area-inset-*)`. Zoom continua liberado.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} ${sora.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
