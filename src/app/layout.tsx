import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Inter } from "next/font/google";
import Script from "next/script";
import { NavigationProgress } from "@/core/components/navigation-progress";
import { GlobalCommandPalette } from "@/core/components/global-command-palette";
import { MotionProvider } from "@/core/components/motion-provider";
import { ThemeProvider } from "@/core/components/theme-provider";
import { ThemeToaster } from "@/core/components/theme-toaster";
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
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={inter.variable} suppressHydrationWarning>
      <head>
        <meta id="theme-color" name="theme-color" content="#2d6a3e" />
        <Script id="theme-preference" strategy="beforeInteractive">
          {`try {
          const saved = localStorage.getItem("personal-hub-theme");
          const preference = ["system", "light", "dark"].includes(saved) ? saved : "system";
          const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
          document.documentElement.dataset.themePreference = preference;
          document.documentElement.dataset.theme = preference === "system" ? (dark ? "dark" : "light") : preference;
          document.documentElement.classList.toggle("dark", document.documentElement.dataset.theme === "dark");
          document.getElementById("theme-color").content = document.documentElement.dataset.theme === "dark" ? "#101611" : "#2d6a3e";
        } catch {
          const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
          document.documentElement.dataset.themePreference = "system";
          document.documentElement.dataset.theme = dark ? "dark" : "light";
          document.documentElement.classList.toggle("dark", dark);
          document.getElementById("theme-color").content = dark ? "#101611" : "#2d6a3e";
        }`}
        </Script>
      </head>
      <body className="font-sans tabular-nums antialiased min-w-0 overflow-x-clip selection:bg-[#2d5a3c] selection:text-white">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-brand-bg focus:text-white focus:text-xs focus:font-bold focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
        >
          Pular para o conteúdo principal
        </a>
        <ThemeProvider>
          <MotionProvider>
            <Suspense fallback={null}>
              <NavigationProgress />
              <GlobalCommandPalette />
            </Suspense>
            {children}
            <ThemeToaster />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
