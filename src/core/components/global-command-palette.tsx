"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Disc3,
  FileText,
  Home,
  Layers,
  Loader2,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import {
  MODAL_BACKDROP_TRANSITION,
  SPRING_SNAPPY,
} from "@/core/components/motion-primitives";
import type { GlobalSearchResultItem } from "@/modules/knowledge/queries";

interface QuickNavItem {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  kind: "route";
}

const QUICK_ROUTES: QuickNavItem[] = [
  {
    id: "route-hub",
    title: "Hub Central",
    subtitle: "Visão consolidada do dia",
    href: "/",
    kind: "route",
  },
  {
    id: "route-bujo",
    title: "Bullet Journal (Hoje)",
    subtitle: "Tarefas, hábitos e notas diárias",
    href: "/bujo",
    kind: "route",
  },
  {
    id: "route-notas",
    title: "Conhecimento & Wiki",
    subtitle: "Notas, sistemas, chamados, contatos e projetos",
    href: "/notas",
    kind: "route",
  },
  {
    id: "route-biblioteca",
    title: "Biblioteca & Leituras",
    subtitle: "Livros, logs e páginas lidas",
    href: "/biblioteca",
    kind: "route",
  },
  {
    id: "route-musica",
    title: "Música • 1001 Albums",
    subtitle: "Álbum do dia, Spotify, notas e histórico vinculado",
    href: "/musica",
    kind: "route",
  },
  {
    id: "route-financeiro",
    title: "Financeiro",
    subtitle: "Lançamentos, cartões e investimentos",
    href: "/financeiro",
    kind: "route",
  },
  {
    id: "route-insights",
    title: "Dashboards & Insights",
    subtitle: "Correlações cruzadas entre todos os módulos",
    href: "/financeiro/insights",
    kind: "route",
  },
  {
    id: "route-saude",
    title: "Saúde & Treinos",
    subtitle: "Sono, exercícios e Samsung Health",
    href: "/saude",
    kind: "route",
  },
];

export const OPEN_GLOBAL_SEARCH_EVENT = "hub:open-global-search";

export function openGlobalSearchPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_GLOBAL_SEARCH_EVENT));
  }
}

export function GlobalCommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GlobalSearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Never trigger on auth page
  const isLoginPage = pathname === "/login";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLoginPage) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onOpenEvent = () => {
      if (!isLoginPage) setOpen(true);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_GLOBAL_SEARCH_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_GLOBAL_SEARCH_EVENT, onOpenEvent);
    };
  }, [isLoginPage]);

  useEffect(() => {
    if (open) {
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setQuery("");
      setResults([]);
      setLoading(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(q)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setResults([]);
          return;
        }
        const json = (await res.json()) as {
          ok?: boolean;
          results?: GlobalSearchResultItem[];
        };
        setResults(json.results ?? []);
        setSelectedIndex(0);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setResults([]);
        }
      } finally {
        setLoading(false);
      }
    }, 170);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const matchingRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return QUICK_ROUTES;
    return QUICK_ROUTES.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q)
    );
  }, [query]);

  const combinedItems = useMemo(() => {
    return [
      ...results.map((r) => ({ ...r })),
      ...matchingRoutes.map((r) => ({ ...r })),
    ];
  }, [results, matchingRoutes]);

  const handleSelect = (href: string) => {
    setOpen(false);
    if (pathname !== href) {
      startNavProgress("cmd-k");
      router.push(href);
    } else {
      stopNavProgress("cmd-k");
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (combinedItems.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => (i + 1) % combinedItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex(
        (i) => (i - 1 + combinedItems.length) % combinedItems.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = combinedItems[selectedIndex];
      if (target) {
        handleSelect(target.href);
      }
    }
  };

  if (isLoginPage) return null;

  const renderIcon = (item: { kind: string; href: string }) => {
    if (item.kind === "note") return <FileText className="w-4 h-4 text-brand" />;
    if (item.kind === "book") return <BookOpen className="w-4 h-4 text-indigo-600" />;
    if (item.kind === "album") return <Disc3 className="w-4 h-4 text-[#1db954]" />;
    if (item.kind === "bujo_day") return <CalendarCheck className="w-4 h-4 text-amber-600" />;
    if (item.href === "/") return <Home className="w-4 h-4 text-brand" />;
    if (item.href.startsWith("/bujo")) return <CalendarCheck className="w-4 h-4 text-brand" />;
    if (item.href.startsWith("/notas")) return <Layers className="w-4 h-4 text-brand" />;
    if (item.href.startsWith("/biblioteca")) return <BookOpen className="w-4 h-4 text-brand" />;
    if (item.href.startsWith("/musica")) return <Disc3 className="w-4 h-4 text-[#1db954]" />;
    if (item.href.startsWith("/financeiro/insights")) return <BarChart3 className="w-4 h-4 text-brand" />;
    if (item.href.startsWith("/financeiro")) return <Wallet className="w-4 h-4 text-brand" />;
    return <Activity className="w-4 h-4 text-brand" />;
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="global-command-palette-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={MODAL_BACKDROP_TRANSITION}
          className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-[1px] flex items-start justify-center pt-[10vh] px-3"
          onClick={() => setOpen(false)}
        >
          <motion.div
            key="global-command-palette-dialog"
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={SPRING_SNAPPY}
            className="w-full max-w-xl bg-surface rounded-2xl border border-border shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-border-soft bg-surface-soft">
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin text-brand shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-content-muted shrink-0" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Buscar notas, livros, dias do BuJo ou ir para módulo..."
            className="flex-1 min-w-0 bg-transparent text-sm text-content placeholder:text-content-subtle focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-surface border border-border text-[10px] font-bold text-content-muted">
            ESC
          </kbd>
          <GlassButton
            type="button"
            size="sm"
            material="tinted"
            pull={false}
            onClick={() => setOpen(false)}
            className="!h-8 !w-8 !px-0 rounded-lg bg-surface-soft text-content-muted"
            aria-label="Fechar busca"
          >
            <X className="w-4 h-4" />
          </GlassButton>
        </div>

        <div className="max-h-[55dvh] sm:max-h-[60vh] overflow-y-auto p-2 space-y-1">
          {combinedItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-content-muted">
              {loading
                ? "Buscando em todo o Hub..."
                : "Nenhum resultado encontrado para essa busca."}
            </div>
          ) : (
            combinedItems.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <GlassButton
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  size="sm"
                  material="tinted"
                  pull={false}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleSelect(item.href)}
                  className={`!h-auto !min-h-10 w-full !px-3 !py-2 rounded-xl text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                    active
                      ? "bg-success-soft text-content"
                      : "bg-surface text-content hover:bg-app"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-surface border border-border-soft flex items-center justify-center shrink-0">
                      {renderIcon(item)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-content truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-content-muted truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-content-muted uppercase tracking-wider shrink-0">
                    {item.kind === "note"
                      ? "Nota"
                      : item.kind === "book"
                      ? "Livro"
                      : item.kind === "bujo_day"
                      ? "BuJo"
                      : "Módulo"}
                  </span>
                </GlassButton>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-border-soft bg-surface-soft flex flex-wrap items-center justify-between gap-1 text-[10px] font-semibold text-content-muted">
          <span>↑ ↓ navegar • Enter abrir</span>
          <span>Atalho: Ctrl + K</span>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
