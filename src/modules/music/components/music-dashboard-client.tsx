"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Disc3,
  ExternalLink,
  Flame,
  Loader2,
  MessageSquareText,
  Music,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { TopNavbar } from "@/core/components/top-navbar";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import {
  AnimatedProgressBar,
  FadeSection,
  MODAL_BACKDROP_TRANSITION,
  SPRING_SNAPPY,
} from "@/core/components/motion-primitives";
import { formatFullDate, formatShortDate } from "@/lib/format";
import {
  saveLocalAlbumRatingAction,
  saveMusicProjectConfigAction,
  syncMusicAlbumsAction,
} from "@/modules/music/actions";
import { computeMusicAnalytics, formatGenreLabel } from "@/modules/music/analytics";
import type { DailyAlbumDTO, MusicDashboardData } from "@/modules/music/types";
import { AlbumCoverArt, DailyAlbumCard } from "./daily-album-card";

interface MusicDashboardClientProps {
  initialData: MusicDashboardData;
}

type RatingFilter =
  | "all"
  | "5"
  | "4"
  | "3"
  | "1-2"
  | "unrated"
  | "drafts"
  | "reviewed";

type SortMode =
  | "date_desc"
  | "date_asc"
  | "rating_desc"
  | "rating_asc"
  | "year_asc"
  | "year_desc";

function formatRelativeSync(iso: string | null): string {
  if (!iso) return "Nunca sincronizado";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `há ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  return `há ${diffD}d`;
}

export function MusicDashboardClient({
  initialData,
}: MusicDashboardClientProps) {
  const router = useRouter();
  const [albums, setAlbums] = useState<DailyAlbumDTO[]>(initialData.albums);
  const [viewTab, setViewTab] = useState<"albums" | "stats">("albums");
  const [searchQuery, setSearchQuery] = useState("");
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("date_desc");
  const [isSyncing, setIsSyncing] = useState(false);
  const [savingAlbumId, setSavingAlbumId] = useState<string | null>(null);

  // Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [slugInput, setSlugInput] = useState(initialData.config.projectSlug);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const todayAlbum = useMemo(() => {
    return (
      albums.find((a) => a.date === initialData.todayIso) ??
      albums.find((a) => a.isCurrent) ??
      albums[0] ??
      null
    );
  }, [albums, initialData.todayIso]);

  const pendingAlbums = useMemo(
    () => albums.filter((a) => a.isPendingRating && !a.isCurrent),
    [albums]
  );

  const localDraftAlbums = useMemo(
    () => albums.filter((a) => a.needsRemoteSubmit),
    [albums]
  );

  const liveAnalytics = useMemo(
    () => computeMusicAnalytics([...albums].reverse(), initialData.todayIso),
    [albums, initialData.todayIso]
  );

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = albums.filter((a) => {
      if (ratingFilter === "5" && a.effectiveRating !== 5) return false;
      if (ratingFilter === "4" && a.effectiveRating !== 4) return false;
      if (ratingFilter === "3" && a.effectiveRating !== 3) return false;
      if (
        ratingFilter === "1-2" &&
        (a.effectiveRating == null || a.effectiveRating > 2)
      ) {
        return false;
      }
      if (ratingFilter === "unrated" && !a.isPendingRating) return false;
      if (ratingFilter === "drafts" && !a.needsRemoteSubmit) return false;
      if (ratingFilter === "reviewed" && !a.effectiveReview.trim()) return false;

      if (q) {
        return (
          a.albumName.toLowerCase().includes(q) ||
          a.artist.toLowerCase().includes(q) ||
          a.date.includes(q) ||
          (a.releaseDate ?? "").includes(q) ||
          a.genres.some((g) => g.toLowerCase().includes(q)) ||
          a.effectiveReview.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortMode) {
        case "date_asc":
          return a.date.localeCompare(b.date);
        case "rating_desc":
          return (
            (b.effectiveRating ?? -1) - (a.effectiveRating ?? -1) ||
            b.date.localeCompare(a.date)
          );
        case "rating_asc":
          return (
            (a.effectiveRating ?? 99) - (b.effectiveRating ?? 99) ||
            b.date.localeCompare(a.date)
          );
        case "year_asc":
          return (
            Number(a.releaseDate || 9999) - Number(b.releaseDate || 9999) ||
            b.date.localeCompare(a.date)
          );
        case "year_desc":
          return (
            Number(b.releaseDate || 0) - Number(a.releaseDate || 0) ||
            b.date.localeCompare(a.date)
          );
        case "date_desc":
        default:
          return b.date.localeCompare(a.date);
      }
    });
    return sorted;
  }, [albums, searchQuery, ratingFilter, sortMode]);

  function handleAlbumUpdated(updated: DailyAlbumDTO) {
    setAlbums((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }

  async function handleQuickStar(album: DailyAlbumDTO, stars: number) {
    if (savingAlbumId) return;
    setSavingAlbumId(album.id);
    try {
      const nextRating =
        album.remoteRating == null && album.localRating === stars ? null : stars;
      const res = await saveLocalAlbumRatingAction({
        albumId: album.id,
        rating: nextRating,
        didNotListen: false,
      });
      if (res.ok && res.album) {
        handleAlbumUpdated(res.album);
        toast.success(
          nextRating != null
            ? `${album.albumName}: ${nextRating}★ salvo localmente!`
            : `Nota local removida de ${album.albumName}.`
        );
      }
    } catch {
      toast.error("Erro ao salvar nota.");
    } finally {
      setSavingAlbumId(null);
    }
  }

  async function handleManualSync() {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await syncMusicAlbumsAction({ force: true });
      if (!res.ok) {
        toast.error(res.error || "Falha ao sincronizar.");
      } else if (res.skipped) {
        toast.info(res.reason || "Sincronizado recentemente.");
      } else {
        toast.success(
          `Sincronizado! ${res.albumsUpserted} álbuns atualizados de ${res.projectSlug}.`
        );
        router.refresh();
      }
    } catch {
      toast.error("Erro ao sincronizar 1001 Albums.");
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (isSavingConfig) return;
    setIsSavingConfig(true);
    try {
      const res = await saveMusicProjectConfigAction({
        projectSlug: slugInput,
      });
      if (res.ok) {
        toast.success(
          `Projeto "${res.projectSlug}" sincronizado (${res.syncResult.albumsUpserted} álbuns).`
        );
        setIsSettingsOpen(false);
        router.refresh();
      } else {
        toast.error(
          res.syncResult.error || "Não foi possível sincronizar o projeto."
        );
      }
    } catch {
      toast.error("Erro ao salvar configuração do projeto.");
    } finally {
      setIsSavingConfig(false);
    }
  }

  async function handleOpen1001(album: DailyAlbumDTO) {
    const text = album.localReview.trim();
    if (text && typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        toast.success("Resenha copiada! Abrindo 1001 Albums Generator.");
      } catch {
        // fallback open directly
      }
    }
    window.open(album.projectPageUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="min-h-dvh flex flex-col bg-app text-content">
      <TopNavbar />

      <main
        id="main-content"
        className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 pb-16 space-y-4"
      >
        {/* Top Header */}
        <FadeSection className="bg-surface rounded-2xl border border-border p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-success-soft border border-success-border text-success flex items-center justify-center shrink-0">
              <Disc3 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold text-content tracking-tight">
                  1001 Albums Generator
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-surface-raised border border-border text-[11px] font-bold text-content-muted">
                  {initialData.config.projectSlug}
                </span>
                {initialData.config.groupSlug && (
                  <span className="px-2 py-0.5 rounded-full bg-surface-soft border border-border-soft text-[10px] font-semibold text-content-muted">
                    Grupo: {initialData.config.groupSlug}
                  </span>
                )}
              </div>
              <p className="text-xs text-content-muted flex flex-wrap items-center gap-2">
                <span className="tabular-nums font-semibold text-content">
                  {liveAnalytics.totalAlbums} / {liveAnalytics.totalCatalogSize}{" "}
                  álbuns ({liveAnalytics.progressPct}%)
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Sync {formatRelativeSync(initialData.config.lastSyncAt)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <GlassTabs<"albums" | "stats">
              size="sm"
              value={viewTab}
              onValueChange={setViewTab}
              aria-label="Visões do módulo de música"
              highlightClassName="bg-brand-soft"
              options={[
                {
                  value: "albums",
                  label: "Álbuns",
                  icon: <Disc3 className="w-3.5 h-3.5" />,
                },
                {
                  value: "stats",
                  label: "Estatísticas",
                  icon: <BarChart3 className="w-3.5 h-3.5" />,
                },
              ]}
            />

            <button
              type="button"
              onClick={handleManualSync}
              disabled={isSyncing}
              className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
              />
              <span>{isSyncing ? "Sincronizando..." : "Sincronizar"}</span>
            </button>

            <a
              href={initialData.config.projectPageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-xs font-semibold text-content inline-flex items-center gap-1 transition-colors"
            >
              <span>1001 Site</span>
              <ExternalLink className="w-3 h-3 text-brand" />
            </a>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="h-8 w-8 rounded-lg border border-border bg-surface hover:bg-surface-raised text-content-muted inline-flex items-center justify-center cursor-pointer transition-colors"
              title="Configurações & Logs de Sync"
              aria-label="Configurações & Logs de Sync"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </FadeSection>

        {viewTab === "albums" ? (
          <>
            {/* Album of the Day Hero */}
            {todayAlbum ? (
              <FadeSection>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-brand flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        Álbum do Dia • {formatFullDate(todayAlbum.date)}
                      </span>
                    </span>
                    <Link
                      href={`/bujo/${todayAlbum.date}`}
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      Abrir dia no BuJo →
                    </Link>
                  </div>
                  <DailyAlbumCard
                    album={todayAlbum}
                    variant="hero"
                    showBujoLink
                    onAlbumUpdated={handleAlbumUpdated}
                    onSynced={() => router.refresh()}
                  />
                </div>
              </FadeSection>
            ) : (
              <FadeSection className="bg-surface rounded-2xl border border-dashed border-border p-8 text-center space-y-3">
                <Disc3 className="w-10 h-10 text-brand mx-auto opacity-75" />
                <div className="space-y-1">
                  <h2 className="text-sm font-extrabold text-content">
                    Nenhum álbum sincronizado ainda
                  </h2>
                  <p className="text-xs text-content-muted">
                    Clique em Sincronizar para importar o histórico e o álbum do
                    dia de <strong>{initialData.config.projectSlug}</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={isSyncing}
                  className="h-9 px-4 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
                  />
                  <span>Sincronizar agora</span>
                </button>
              </FadeSection>
            )}

            {/* Pending Ratings & Local Drafts Attention Strip */}
            {(pendingAlbums.length > 0 || localDraftAlbums.length > 0) && (
              <FadeSection className="bg-surface rounded-2xl border border-warning-border p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-warning" />
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                      Fila de Avaliações ({pendingAlbums.length} sem nota •{" "}
                      {localDraftAlbums.length} rascunho
                      {localDraftAlbums.length !== 1 ? "s" : ""} pendente
                      {localDraftAlbums.length !== 1 ? "s" : ""} no 1001)
                    </h2>
                  </div>
                  <a
                    href={initialData.config.projectPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-bold text-warning hover:underline inline-flex items-center gap-1"
                  >
                    <span>Votar no 1001 Albums</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {[
                    ...pendingAlbums,
                    ...localDraftAlbums.filter(
                      (d) => !pendingAlbums.some((p) => p.id === d.id)
                    ),
                  ]
                    .slice(0, 6)
                    .map((alb) => (
                      <div
                        key={alb.id}
                        className="p-2.5 rounded-xl bg-warning-soft border border-warning-border flex items-start gap-2.5 min-w-0"
                      >
                        <AlbumCoverArt
                          coverUrl={alb.coverThumbUrl}
                          albumName={alb.albumName}
                          artist={alb.artist}
                          sizeClass="w-12 h-12"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <Link
                              href={`/bujo/${alb.date}`}
                              className="text-[10px] font-bold text-brand hover:underline"
                            >
                              {formatShortDate(alb.date)} • #{alb.dayNumber}
                            </Link>
                            {alb.needsRemoteSubmit && (
                              <button
                                type="button"
                                onClick={() => handleOpen1001(alb)}
                                className="text-[10px] font-bold text-warning hover:underline cursor-pointer"
                              >
                                Enviar 1001 ↗
                              </button>
                            )}
                          </div>
                          <div className="text-xs font-extrabold text-content truncate">
                            {alb.albumName}
                          </div>
                          <div className="text-[11px] text-content-muted truncate">
                            {alb.artist}
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  disabled={savingAlbumId === alb.id}
                                  onClick={() => handleQuickStar(alb, star)}
                                  className="p-0.5 cursor-pointer disabled:opacity-50"
                                  title={`Dar ${star}★`}
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      star <= (alb.effectiveRating ?? 0)
                                        ? "text-warning fill-[#f59e0b]"
                                        : "text-[#c5d1c8] hover:text-warning"
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                            <a
                              href={alb.spotifyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-[#169c46] hover:underline inline-flex items-center gap-0.5"
                            >
                              <Music className="w-3 h-3" />
                              <span>Spotify</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </FadeSection>
            )}

            {/* Search, Filter & Chronological Daily Archive */}
            <FadeSection className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                    Histórico Diário Vinculado ({filteredAlbums.length} de{" "}
                    {albums.length})
                  </h2>
                  <p className="text-[11px] text-content-muted">
                    Cada álbum conectado 1:1 ao seu dia no Bullet Journal e ao
                    Spotify
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar álbum, artista, gênero, data..."
                      className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-border bg-surface-soft focus:bg-surface text-xs text-content focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                  </div>
                  <select
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="Ordenar álbuns"
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft text-xs font-semibold text-content cursor-pointer"
                  >
                    <option value="date_desc">Mais recentes</option>
                    <option value="date_asc">Mais antigos</option>
                    <option value="rating_desc">Maior nota</option>
                    <option value="rating_asc">Menor nota</option>
                    <option value="year_asc">Ano (antigos)</option>
                    <option value="year_desc">Ano (recentes)</option>
                  </select>
                </div>
              </div>

              {/* Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "Todos"],
                    ["5", "5★"],
                    ["4", "4★"],
                    ["3", "3★"],
                    ["1-2", "1–2★"],
                    ["unrated", "Sem nota"],
                    ["drafts", "Rascunhos locais"],
                    ["reviewed", "Com resenha"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRatingFilter(id)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                      ratingFilter === id
                        ? "bg-success-soft border-success-border text-success"
                        : "bg-surface-soft border-border-soft text-content-muted hover:bg-surface-raised"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Albums Grid */}
              {filteredAlbums.length === 0 ? (
                <div className="py-10 text-center text-xs text-content-muted border border-dashed border-border rounded-xl">
                  Nenhum álbum encontrado com os filtros atuais.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredAlbums.map((alb) => (
                    <article
                      key={alb.id}
                      className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 min-w-0 ${
                        alb.isCurrent
                          ? "bg-[#f5fbf6] border-success-border"
                          : "bg-surface-soft border-border-soft hover:border-[#b7cabd]"
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <a
                          href={alb.spotifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0"
                          title={`Abrir "${alb.albumName}" no Spotify`}
                        >
                          <AlbumCoverArt
                            coverUrl={alb.coverThumbUrl}
                            albumName={alb.albumName}
                            artist={alb.artist}
                            sizeClass="w-16 h-16"
                          />
                        </a>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <Link
                              href={`/bujo/${alb.date}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface border border-border hover:border-brand text-[10px] font-bold text-brand tabular-nums transition-colors"
                              title={`Abrir ${alb.date} no Bullet Journal`}
                            >
                              <BookOpenCheck className="w-3 h-3" />
                              <span>{formatShortDate(alb.date)}</span>
                            </Link>
                            <span className="text-[10px] font-bold text-content-muted tabular-nums">
                              #{alb.dayNumber}
                              {alb.releaseDate ? ` • ${alb.releaseDate}` : ""}
                            </span>
                          </div>

                          <h3 className="text-xs sm:text-sm font-extrabold text-content leading-tight line-clamp-2 break-words">
                            {alb.albumName}
                          </h3>
                          <p className="text-[11px] font-semibold text-content-muted truncate">
                            {alb.artist}
                          </p>

                          {alb.genres.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {alb.genres.slice(0, 2).map((g) => (
                                <span
                                  key={g}
                                  className="px-1.5 py-0.2 rounded bg-surface border border-border-soft text-[9.5px] font-semibold text-content-muted"
                                >
                                  {formatGenreLabel(g)}
                                </span>
                              ))}
                              {alb.globalRating != null && (
                                <span className="px-1.5 py-0.2 rounded bg-surface border border-border-soft text-[9.5px] font-bold text-content-muted tabular-nums">
                                  Global {alb.globalRating.toFixed(2)}★
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {alb.effectiveReview.trim() && (
                        <p className="text-[11px] text-content-muted bg-surface rounded-lg border border-border-soft px-2.5 py-1.5 line-clamp-3 whitespace-pre-line break-words">
                          <MessageSquareText className="w-3 h-3 text-brand inline mr-1 -mt-0.5" />
                          {alb.effectiveReview}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-soft">
                        <div className="flex items-center gap-1">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                disabled={savingAlbumId === alb.id}
                                onClick={() => handleQuickStar(alb, star)}
                                className="p-0.5 cursor-pointer disabled:opacity-50"
                                title={
                                  alb.remoteRating != null
                                    ? `Nota oficial: ${alb.remoteRating}★`
                                    : `Avaliar ${star}★`
                                }
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    star <= (alb.effectiveRating ?? 0)
                                      ? "text-warning fill-[#f59e0b]"
                                      : "text-[#c5d1c8] hover:text-warning"
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                          {alb.ratingSource === "remote" && (
                            <span
                              className="text-[9.5px] font-bold text-success"
                              title="Sincronizado com 1001"
                            >
                              <CheckCircle2 className="w-3 h-3 inline" />
                            </span>
                          )}
                          {alb.needsRemoteSubmit && (
                            <button
                              type="button"
                              onClick={() => handleOpen1001(alb)}
                              className="text-[9.5px] font-bold text-warning bg-warning-soft border border-warning-border px-1.5 py-0.2 rounded-full cursor-pointer hover:bg-warning-soft"
                            >
                              Enviar 1001 ↗
                            </button>
                          )}
                        </div>

                        <a
                          href={alb.spotifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-7 px-2.5 rounded-lg bg-[#1db954] hover:bg-[#169c46] text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0"
                        >
                          <Music className="w-3 h-3" />
                          <span>Spotify</span>
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </FadeSection>
          </>
        ) : (
          /* STATS & BI TAB */
          <div className="space-y-4">
            {/* KPI Row */}
            <FadeSection className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1.5">
                <div className="text-[11px] font-bold text-content-muted">
                  Progresso da Jornada
                </div>
                <div className="text-xl font-black text-content tabular-nums">
                  {liveAnalytics.totalAlbums}{" "}
                  <span className="text-xs font-bold text-content-muted">
                    / {liveAnalytics.totalCatalogSize}
                  </span>
                </div>
                <AnimatedProgressBar
                  percent={liveAnalytics.progressPct}
                  barClassName="h-full w-full rounded-full bg-brand-bg"
                />
                <div className="text-[10.5px] text-content-muted tabular-nums">
                  {liveAnalytics.progressPct}% • ETA:{" "}
                  {liveAnalytics.estimatedCompletionDate
                    ? formatShortDate(liveAnalytics.estimatedCompletionDate)
                    : "—"}
                </div>
              </div>

              <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
                <div className="text-[11px] font-bold text-content-muted">
                  Sua Média vs Global
                </div>
                <div className="text-xl font-black text-content tabular-nums">
                  {liveAnalytics.avgPersonalRating != null
                    ? `${liveAnalytics.avgPersonalRating.toFixed(2)}★`
                    : "--"}
                </div>
                <div className="text-[11px] text-content-muted tabular-nums">
                  Global:{" "}
                  <strong>
                    {liveAnalytics.avgGlobalRating != null
                      ? `${liveAnalytics.avgGlobalRating.toFixed(2)}★`
                      : "--"}
                  </strong>
                  {liveAnalytics.avgDiffVsGlobal != null && (
                    <span
                      className={`ml-1.5 font-bold ${
                        liveAnalytics.avgDiffVsGlobal >= 0
                          ? "text-success"
                          : "text-danger"
                      }`}
                    >
                      ({liveAnalytics.avgDiffVsGlobal >= 0 ? "+" : ""}
                      {liveAnalytics.avgDiffVsGlobal.toFixed(2)})
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
                <div className="text-[11px] font-bold text-content-muted">
                  Avaliações & Resenhas
                </div>
                <div className="text-xl font-black text-content tabular-nums">
                  {liveAnalytics.ratedCount}{" "}
                  <span className="text-xs font-bold text-content-muted">
                    avaliados
                  </span>
                </div>
                <div className="text-[11px] text-content-muted tabular-nums">
                  {liveAnalytics.withReviewCount} com resenha escrita •{" "}
                  {liveAnalytics.remoteRatedCount} no 1001
                </div>
              </div>

              <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
                <div className="text-[11px] font-bold text-content-muted">
                  Pendências
                </div>
                <div className="text-xl font-black text-content tabular-nums">
                  {liveAnalytics.pendingCount}{" "}
                  <span className="text-xs font-bold text-content-muted">
                    sem nota
                  </span>
                </div>
                <div className="text-[11px] text-content-muted tabular-nums">
                  {liveAnalytics.localDraftCount} rascunho(s) local(is)
                </div>
              </div>
            </FadeSection>

            {/* Distribution + Decades */}
            <FadeSection className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-5 bg-surface rounded-2xl border border-border p-4 space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                  Distribuição de Notas (1★ a 5★)
                </h2>
                <div className="space-y-2">
                  {liveAnalytics.ratingDistribution.map((item) => (
                    <div
                      key={item.stars}
                      className="flex items-center gap-2 text-xs tabular-nums"
                    >
                      <span className="w-10 font-extrabold text-content flex items-center gap-0.5">
                        {item.stars}
                        <Star className="w-3 h-3 fill-[#f59e0b] text-warning" />
                      </span>
                      <div className="flex-1 h-3 rounded-full bg-surface-raised overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brand-bg"
                          style={{ width: `${item.pct}%` }}
                        />
                      </div>
                      <span className="w-16 text-right font-bold text-content-muted">
                        {item.count} ({item.pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 bg-surface rounded-2xl border border-border p-4 space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                  Álbuns por Década & Nota Média
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {liveAnalytics.byDecade.map((dec) => (
                    <div
                      key={dec.key}
                      className="p-2.5 rounded-xl bg-surface-soft border border-border-soft space-y-0.5 tabular-nums"
                    >
                      <div className="text-xs font-extrabold text-content">
                        {dec.label}
                      </div>
                      <div className="text-[11px] text-content-muted">
                        {dec.count} álbum{dec.count !== 1 ? "ns" : ""}
                      </div>
                      <div className="text-xs font-bold text-brand">
                        {dec.avgRating != null
                          ? `Média ${dec.avgRating.toFixed(2)}★`
                          : "Sem nota"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </FadeSection>

            {/* Disagreements vs World */}
            <FadeSection className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="bg-surface rounded-2xl border border-border p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-success flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  <span>Amei Mais Que o Mundo</span>
                </h2>
                {liveAnalytics.lovedMoreThanWorld.length === 0 ? (
                  <p className="text-xs text-content-muted">
                    Sem comparações suficientes ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {liveAnalytics.lovedMoreThanWorld.map((item) => (
                      <div
                        key={item.id}
                        className="p-2 rounded-xl bg-surface-soft border border-border-soft flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/bujo/${item.date}`}
                            className="font-bold text-content hover:text-brand truncate block"
                          >
                            {item.albumName}
                          </Link>
                          <div className="text-[11px] text-content-muted truncate">
                            {item.artist} • {formatShortDate(item.date)}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-extrabold text-success">
                            +{item.diff.toFixed(2)}
                          </div>
                          <div className="text-[10px] text-content-muted">
                            Você {item.personalRating}★ vs{" "}
                            {item.globalRating.toFixed(2)}★
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-surface rounded-2xl border border-border p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-danger flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Curti Menos Que o Mundo</span>
                </h2>
                {liveAnalytics.likedLessThanWorld.length === 0 ? (
                  <p className="text-xs text-content-muted">
                    Sem comparações suficientes ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {liveAnalytics.likedLessThanWorld.map((item) => (
                      <div
                        key={item.id}
                        className="p-2 rounded-xl bg-surface-soft border border-border-soft flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/bujo/${item.date}`}
                            className="font-bold text-content hover:text-brand truncate block"
                          >
                            {item.albumName}
                          </Link>
                          <div className="text-[11px] text-content-muted truncate">
                            {item.artist} • {formatShortDate(item.date)}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-extrabold text-danger">
                            {item.diff.toFixed(2)}
                          </div>
                          <div className="text-[10px] text-content-muted">
                            Você {item.personalRating}★ vs{" "}
                            {item.globalRating.toFixed(2)}★
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </FadeSection>

            {/* Genres & Origins */}
            <FadeSection className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="bg-surface rounded-2xl border border-border p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                  Top Gêneros
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {liveAnalytics.topGenres.map((g) => (
                    <span
                      key={g.key}
                      className="px-2.5 py-1 rounded-lg bg-surface-soft border border-border-soft text-xs font-semibold text-content tabular-nums"
                    >
                      {g.label}{" "}
                      <span className="text-content-muted">({g.count})</span>
                      {g.avgRating != null && (
                        <span className="ml-1 font-bold text-brand">
                          {g.avgRating.toFixed(1)}★
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <div className="bg-surface rounded-2xl border border-border p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                  Origem dos Artistas
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {liveAnalytics.topOrigins.map((o) => (
                    <span
                      key={o.key}
                      className="px-2.5 py-1 rounded-lg bg-surface-soft border border-border-soft text-xs font-semibold text-content tabular-nums"
                    >
                      {o.label}{" "}
                      <span className="text-content-muted">({o.count})</span>
                      {o.avgRating != null && (
                        <span className="ml-1 font-bold text-brand">
                          {o.avgRating.toFixed(1)}★
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            </FadeSection>
          </div>
        )}
      </main>

      {/* Settings & Sync Logs Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MODAL_BACKDROP_TRANSITION}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3"
            onClick={() => setIsSettingsOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={SPRING_SNAPPY}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-2xl border border-border shadow-xl max-w-lg w-full p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-content">
                  Configurações — 1001 Albums Generator
                </h2>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="p-1 rounded-lg text-content-muted hover:bg-surface-raised cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveConfig} className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="music-project-slug"
                    className="text-xs font-bold text-content block"
                  >
                    Nome do Projeto ou URL do 1001 Albums Generator
                  </label>
                  <input
                    id="music-project-slug"
                    type="text"
                    value={slugInput}
                    onChange={(e) => setSlugInput(e.target.value)}
                    placeholder="bernamusic ou https://1001albumsgenerator.com/bernamusic"
                    className="w-full h-9 px-3 rounded-lg border border-border text-xs text-content focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                  <p className="text-[11px] text-content-muted">
                    A API pública do 1001 é somente leitura (GET, ~3 req/min).
                    Suas notas e resenhas feitas aqui ficam salvas no Turso e
                    são conciliadas automaticamente quando o voto oficial chega.
                  </p>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    className="h-8 px-3 rounded-lg border border-border text-xs font-semibold text-content-muted cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingConfig}
                    className="h-8 px-3.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingConfig && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Salvar & Sincronizar</span>
                  </button>
                </div>
              </form>

              <div className="pt-3 border-t border-border-soft space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-content-muted">
                  Últimas Sincronizações
                </div>
                {initialData.syncLogs.length === 0 ? (
                  <div className="text-xs text-content-muted">
                    Nenhuma sincronização registrada ainda.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto thin-scroll">
                    {initialData.syncLogs.map((log) => (
                      <div
                        key={log.id}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-soft border border-border-soft text-[11px] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span
                            className={`font-bold ${
                              log.status === "ok"
                                ? "text-success"
                                : "text-danger"
                            }`}
                          >
                            {log.status === "ok" ? "OK" : "Erro"}
                          </span>{" "}
                          <span className="text-content-muted">
                            • {log.albumsUpserted} álbuns
                          </span>
                          {log.errorMessage && (
                            <div className="text-[10px] text-danger truncate">
                              {log.errorMessage}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] text-content-muted shrink-0 tabular-nums">
                          {formatRelativeSync(log.syncedAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
