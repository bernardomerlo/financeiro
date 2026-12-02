import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import { NavigationProgress } from "@/core/components/navigation-progress";
import { GlobalCommandPalette } from "@/core/components/global-command-palette";
import { MotionProvider } from "@/core/components/motion-provider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Personal Hub • Finanças & Saúde",
  description: "Hub Pessoal — Fluxo de Caixa & Samsung Health",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Personal Hub",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2d6a3e",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="font-sans tabular-nums antialiased min-w-0 overflow-x-clip selection:bg-[#2d5a3c] selection:text-white">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-[#2d6a3e] focus:text-white focus:text-xs focus:font-bold focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
        >
          Pular para o conteúdo principal
        </a>
        <MotionProvider>
          <Suspense fallback={null}>
            <NavigationProgress />
            <GlobalCommandPalette />
          </Suspense>
          {children}
          <Toaster position="top-center" richColors closeButton />
        </MotionProvider>
      </body>
    </html>
  );
}
