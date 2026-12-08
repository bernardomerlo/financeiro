"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Ban,
  BookOpenCheck,
  CheckCircle2,
  Disc3,
  ExternalLink,
  Globe,
  Headphones,
  Loader2,
  MessageSquareText,
  Music,
  Play,
  RefreshCw,
  Save,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { formatShortDate } from "@/lib/format";
import {
  saveLocalAlbumRatingAction,
  syncMusicAlbumsAction,
  toggleAlbumListenedAction,
} from "@/modules/music/actions";
import { formatGenreLabel, formatOriginLabel } from "@/modules/music/analytics";
import type { DailyAlbumDTO } from "@/modules/music/types";

interface DailyAlbumCardProps {
  album: DailyAlbumDTO;
  variant?: "compact" | "hero" | "hub";
  showBujoLink?: boolean;
  showMusicLink?: boolean;
  onAlbumUpdated?: (updated: DailyAlbumDTO) => void;
  onSynced?: () => void;
}

export function AlbumCoverArt({
  coverUrl,
  albumName,
  artist,
  sizeClass = "w-16 h-16",
}: {
  coverUrl: string | null;
  albumName: string;
  artist: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl]);

  if (coverUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={coverUrl}
        alt={`${albumName} — ${artist}`}
        onError={() => setFailed(true)}
        loading="lazy"
        className={`${sizeClass} rounded-xl object-cover border border-border bg-surface-raised shrink-0 shadow-2xs`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl border border-success-border bg-gradient-to-br from-[#1b5e20] via-[#2d6a3e] to-[#141f17] text-white flex flex-col items-center justify-center p-1.5 shrink-0 shadow-2xs`}
    >
      <Disc3 className="w-6 h-6 opacity-85" />
    </div>
  );
}

export function DailyAlbumCard({
  album: initialAlbum,
  variant = "compact",
  showBujoLink = false,
  showMusicLink = false,
  onAlbumUpdated,
  onSynced,
}: DailyAlbumCardProps) {
  const [album, setAlbum] = useState<DailyAlbumDTO>(initialAlbum);
  const [hoverStar, setHoverStar] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showReviewEditor, setShowReviewEditor] = useState(false);
  const [reviewDraft, setReviewDraft] = useState(
    initialAlbum.localReview || initialAlbum.remoteReview || ""
  );
  const [showEmbed, setShowEmbed] = useState(false);

  useEffect(() => {
    setAlbum(initialAlbum);
    setReviewDraft(initialAlbum.localReview || initialAlbum.remoteReview || "");
    setShowReviewEditor(false);
    setShowEmbed(false);
  }, [initialAlbum]);

  const isHero = variant === "hero";
  const isHub = variant === "hub";
  const displayedRating = hoverStar ?? album.effectiveRating ?? 0;

  async function handleSelectStar(stars: number) {
    if (saving) return;
    // Allow clearing local rating if clicking the exact same local star again (only when no remote rating)
    const nextRating =
      album.remoteRating == null && album.localRating === stars ? null : stars;

    const optimistic: DailyAlbumDTO = {
      ...album,
      localRating: nextRating,
      localDidNotListen: false,
      listened: nextRating != null ? true : album.listened,
      effectiveRating: album.remoteRating ?? nextRating,
      effectiveDidNotListen: album.remoteDidNotListen,
      ratingSource:
        album.remoteRating != null
          ? "remote"
          : nextRating != null
            ? "local"
            : "none",
      needsRemoteSubmit:
        album.remoteRating == null &&
        !album.remoteDidNotListen &&
        (nextRating != null || album.localReview.trim().length > 0),
      isPendingRating:
        (album.remoteRating ?? nextRating) == null && !album.remoteDidNotListen,
    };

    const prev = album;
    setAlbum(optimistic);
    setSaving(true);
    try {
      const res = await saveLocalAlbumRatingAction({
        albumId: album.id,
        rating: nextRating,
        didNotListen: false,
      });
      if (res.ok && res.album) {
        setAlbum(res.album);
        onAlbumUpdated?.(res.album);
        if (nextRating != null) {
          toast.success(
            album.remoteRating != null
              ? `Nota local (${nextRating}★) salva.`
              : `Nota ${nextRating}★ salva localmente!`
          );
        } else {
          toast.info("Nota local removida.");
        }
      }
    } catch {
      setAlbum(prev);
      toast.error("Não foi possível salvar a nota do álbum.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleDidNotListen() {
    if (saving) return;
    const nextFlag = !album.localDidNotListen;
    const prev = album;
    setSaving(true);
    try {
      const res = await saveLocalAlbumRatingAction({
        albumId: album.id,
        rating: nextFlag ? null : album.localRating,
        didNotListen: nextFlag,
        listened: nextFlag ? false : album.listened,
      });
      if (res.ok && res.album) {
        setAlbum(res.album);
        onAlbumUpdated?.(res.album);
        toast.info(
          nextFlag
            ? "Marcado como não ouvido (local)."
            : "Marcação de não ouvido removida."
        );
      }
    } catch {
      setAlbum(prev);
      toast.error("Erro ao atualizar status do álbum.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleListened() {
    if (saving) return;
    const nextListened = !album.listened;
    const prev = album;
    setAlbum({ ...album, listened: nextListened });
    setSaving(true);
    try {
      const res = await toggleAlbumListenedAction({
        albumId: album.id,
        listened: nextListened,
      });
      if (res.ok && res.album) {
        setAlbum(res.album);
        onAlbumUpdated?.(res.album);
      }
    } catch {
      setAlbum(prev);
      toast.error("Erro ao atualizar status de escuta.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await saveLocalAlbumRatingAction({
        albumId: album.id,
        rating: album.localRating,
        review: reviewDraft,
        didNotListen: album.localDidNotListen,
      });
      if (res.ok && res.album) {
        setAlbum(res.album);
        onAlbumUpdated?.(res.album);
        setShowReviewEditor(false);
        toast.success("Impressões do álbum salvas!");
      }
    } catch {
      toast.error("Erro ao salvar resenha.");
    } finally {
      setSaving(false);
    }
  }

  async function handleOpen1001ToSubmit() {
    const textToCopy = (album.localReview || reviewDraft).trim();
    if (textToCopy && typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(textToCopy);
        toast.success(
          "Resenha copiada! Cole e registre sua nota no 1001 Albums Generator."
        );
      } catch {
        toast.info("Abrindo 1001 Albums Generator para registrar sua nota.");
      }
    }
    window.open(album.projectPageUrl, "_blank", "noopener,noreferrer");
  }

  async function handleManualSync() {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await syncMusicAlbumsAction({ force: true });
      if (!res.ok) {
        toast.error(res.error || "Falha ao sincronizar com o 1001 Albums.");
      } else if (res.skipped) {
        toast.info(res.reason || "Já sincronizado recentemente.");
      } else {
        toast.success(`Sincronizado (${res.albumsUpserted} álbuns atualizados).`);
        onSynced?.();
      }
    } catch {
      toast.error("Erro ao sincronizar 1001 Albums.");
    } finally {
      setSyncing(false);
    }
  }

  const coverSize = isHero
    ? "w-24 h-24 sm:w-32 sm:h-32"
    : isHub
      ? "w-16 h-16 sm:w-20 sm:h-20"
      : "w-14 h-14 sm:w-16 sm:h-16";

  const wrapperClass = isHero
    ? "bg-surface rounded-2xl border border-border p-4 sm:p-5 shadow-2xs space-y-4 min-w-0"
    : isHub
      ? "space-y-3 min-w-0"
      : "bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2.5 min-w-0";

  return (
    <div className={wrapperClass}>
      {/* Compact Header (shown in BuJo day view) */}
      {!isHub && !isHero && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
            <Disc3 className="w-3.5 h-3.5 text-[#1db954] shrink-0" />
            <span>Álbum do Dia (1001 Albums)</span>
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncing}
              className="p-1 rounded-md text-content-muted hover:text-brand hover:bg-surface-raised transition-colors cursor-pointer disabled:opacity-50"
              title="Sincronizar com 1001 Albums Generator"
              aria-label="Sincronizar com 1001 Albums Generator"
            >
              <RefreshCw
                className={`w-3 h-3 ${syncing ? "animate-spin text-brand" : ""}`}
              />
            </button>
            {showMusicLink && (
              <Link
                href="/musica"
                className="text-[11px] font-bold text-brand hover:underline shrink-0"
              >
                Histórico →
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Main Album Row */}
      <div className="flex items-start gap-3 min-w-0">
        <a
          href={album.spotifyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
          title={`Abrir "${album.albumName}" no Spotify`}
        >
          <AlbumCoverArt
            coverUrl={isHero ? album.coverUrl : album.coverThumbUrl ?? album.coverUrl}
            albumName={album.albumName}
            artist={album.artist}
            sizeClass={coverSize}
          />
          <span className="absolute inset-0 rounded-xl bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
            <Play className="w-5 h-5 text-white fill-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
          </span>
        </a>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-surface-raised border border-border text-[10px] font-extrabold text-content-muted tabular-nums">
              #{album.dayNumber}
            </span>
            {album.isCurrent && (
              <span className="px-1.5 py-0.5 rounded bg-success-soft border border-success-border text-[10px] font-bold text-success">
                Álbum de Hoje
              </span>
            )}
            {album.releaseDate && (
              <span className="text-[11px] font-semibold text-content-muted tabular-nums">
                {album.releaseDate}
              </span>
            )}
            {album.artistOrigin && (
              <span className="text-[10px] font-semibold text-content-muted">
                • {formatOriginLabel(album.artistOrigin)}
              </span>
            )}
            {album.globalRating != null && (
              <span
                className="px-1.5 py-0.5 rounded bg-surface-soft border border-border-soft text-[10px] font-bold text-content-muted tabular-nums"
                title="Nota média global na comunidade 1001 Albums"
              >
                Global {album.globalRating.toFixed(2)}★
              </span>
            )}
          </div>

          <div
            className={`${
              isHero ? "text-base sm:text-lg" : "text-sm"
            } font-extrabold text-content leading-snug break-words`}
          >
            {album.albumName}
          </div>
          <div className="text-xs font-semibold text-content-muted truncate">
            {album.artist}
          </div>

          {album.genres.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {album.genres.slice(0, isHero ? 5 : 3).map((g) => (
                <span
                  key={g}
                  className="px-1.5 py-0.5 rounded-md bg-surface-soft border border-border-soft text-[10px] font-semibold text-content-muted"
                >
                  {formatGenreLabel(g)}
                </span>
              ))}
              {isHero &&
                album.styles.slice(0, 3).map((st) => (
                  <span
                    key={st}
                    className="px-1.5 py-0.5 rounded-md bg-success-soft border border-[#cce3d2] text-[10px] font-semibold text-brand"
                  >
                    {formatGenreLabel(st)}
                  </span>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Primary Actions Row: Spotify + Listened + Embed + BuJo Date Link */}
      <div className="flex flex-wrap items-center gap-1.5">
        <a
          href={album.spotifyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="h-8 px-3 rounded-lg bg-[#1db954] hover:bg-[#169c46] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors shrink-0"
        >
          <Music className="w-3.5 h-3.5 shrink-0" />
          <span>Ouvir no Spotify</span>
          <ExternalLink className="w-3 h-3 opacity-85 shrink-0" />
        </a>

        {album.spotifyEmbedUrl && (
          <button
            type="button"
            onClick={() => setShowEmbed((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
              showEmbed
                ? "bg-success-soft border-success-border text-success"
                : "bg-surface-soft border-border text-content-muted hover:bg-surface-raised"
            }`}
            title="Abrir player embutido do Spotify"
          >
            <Play className="w-3 h-3 shrink-0" />
            <span>Player</span>
          </button>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={handleToggleListened}
          className={`h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 disabled:opacity-50 ${
            album.listened
              ? "bg-success-soft border-success-border text-success"
              : "bg-surface border-border text-content-muted hover:bg-surface-soft"
          }`}
          title="Marcar álbum como ouvido"
        >
          <Headphones className="w-3.5 h-3.5 shrink-0" />
          <span>{album.listened ? "Ouvido" : "Marcar ouvido"}</span>
        </button>

        {showBujoLink && (
          <Link
            href={`/bujo/${album.date}`}
            className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-xs font-semibold text-brand inline-flex items-center gap-1 transition-colors shrink-0"
            title={`Abrir dia ${album.date} no Bullet Journal`}
          >
            <BookOpenCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{formatShortDate(album.date)}</span>
          </Link>
        )}
      </div>

      {/* Interactive Rating Strip (1-5 Stars + Sync Status) */}
      <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-bold text-content-muted mr-1">
              Sua nota:
            </span>
            <div
              className="flex items-center gap-0.5"
              onMouseLeave={() => setHoverStar(null)}
              role="radiogroup"
              aria-label={`Avaliar ${album.albumName} de 1 a 5 estrelas`}
            >
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = star <= displayedRating;
                return (
                  <motion.button
                    key={star}
                    type="button"
                    whileTap={{ scale: 0.88 }}
                    disabled={saving}
                    onMouseEnter={() => setHoverStar(star)}
                    onClick={() => handleSelectStar(star)}
                    aria-label={`${star} estrela${star > 1 ? "s" : ""}`}
                    aria-checked={album.effectiveRating === star}
                    role="radio"
                    className="p-0.5 rounded cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    title={
                      album.remoteRating != null
                        ? `Nota oficial no 1001: ${album.remoteRating}★`
                        : `Avaliar com ${star} estrela${star > 1 ? "s" : ""}`
                    }
                  >
                    <Star
                      className={`w-4 h-4 transition-colors ${
                        filled
                          ? "text-warning fill-[#f59e0b]"
                          : "text-[#b8c4bc] hover:text-warning"
                      }`}
                    />
                  </motion.button>
                );
              })}
            </div>

            {album.effectiveRating != null && (
              <span className="ml-1 text-xs font-extrabold text-content tabular-nums">
                {album.effectiveRating}/5
              </span>
            )}

            {saving && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-brand ml-1" />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {album.ratingSource === "remote" && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-[10px] font-bold text-success"
                title="Nota oficial sincronizada do 1001 Albums Generator"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>Sync 1001</span>
              </span>
            )}

            {album.needsRemoteSubmit && (
              <button
                type="button"
                onClick={handleOpen1001ToSubmit}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft border border-warning-border hover:bg-warning-soft text-[10px] font-bold text-warning cursor-pointer transition-colors"
                title={
                  album.isCurrent
                    ? "Salvo localmente! O 1001 libera a votação oficial amanhã após o próximo sorteio."
                    : "Salvo localmente — clique para abrir o 1001 e registrar oficialmente"
                }
              >
                <span>
                  {album.isCurrent
                    ? "Rascunho • 1001 amanhã ↗"
                    : "Enviar no 1001 ↗"}
                </span>
              </button>
            )}

            {album.ratingSource === "none" && (
              <button
                type="button"
                disabled={saving}
                onClick={handleToggleDidNotListen}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold cursor-pointer transition-colors ${
                  album.effectiveDidNotListen
                    ? "bg-danger-soft border-danger-border text-danger"
                    : "bg-surface border-border text-content-muted hover:bg-surface-raised"
                }`}
                title="Marcar como não ouvi"
              >
                <Ban className="w-2.5 h-2.5" />
                <span>{album.effectiveDidNotListen ? "Não ouvido" : "Pular"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowReviewEditor((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-border hover:border-brand text-[10px] font-bold text-content-muted cursor-pointer transition-colors"
              title="Escrever ou editar impressões sobre o álbum"
            >
              <MessageSquareText className="w-3 h-3 text-brand" />
              <span>{album.effectiveReview ? "Nota" : "Resenha"}</span>
            </button>
          </div>
        </div>

        {/* Display Existing Review */}
        {!showReviewEditor && album.effectiveReview.trim() && (
          <p className="text-[11.5px] text-content-muted leading-relaxed whitespace-pre-line break-words bg-surface rounded-lg border border-border-soft px-2.5 py-2">
            {album.effectiveReview}
          </p>
        )}

        {/* Inline Review Editor */}
        {showReviewEditor && (
          <form onSubmit={handleSaveReview} className="space-y-1.5 pt-1">
            <textarea
              value={reviewDraft}
              onChange={(e) => setReviewDraft(e.target.value)}
              rows={3}
              placeholder="Suas impressões, faixas favoritas, vibe do álbum..."
              className="w-full p-2 rounded-lg border border-border bg-surface text-xs text-content focus:outline-none focus:ring-2 focus:ring-brand resize-y"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] text-content-muted">
                {album.remoteRating == null
                  ? "API do 1001 é somente leitura — salvo localmente com atalho de envio."
                  : "Nota oficial já sincronizada; texto salvo como anotação pessoal."}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowReviewEditor(false)}
                  className="h-7 px-2.5 rounded-lg border border-border bg-surface text-[11px] font-semibold text-content-muted cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-7 px-2.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3 h-3" />
                  <span>Salvar</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Secondary Links (Hero & Compact) */}
        {(isHero || !isHub) && (album.wikipediaUrl || album.globalReviewsUrl) && (
          <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-border-soft text-[10.5px] font-semibold text-content-muted">
            <a
              href={album.projectPageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-brand hover:underline"
            >
              <ExternalLink className="w-3 h-3" />
              <span>1001 ({album.projectSlug})</span>
            </a>
            {album.globalReviewsUrl && (
              <a
                href={album.globalReviewsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-brand hover:underline"
              >
                <Globe className="w-3 h-3" />
                <span>Reviews Globais</span>
              </a>
            )}
            {album.wikipediaUrl && (
              <a
                href={album.wikipediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-brand hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Wikipedia</span>
              </a>
            )}
          </div>
        )}
      </div>

      {/* On-demand Spotify Embed Player */}
      {showEmbed && album.spotifyEmbedUrl && (
        <div className="rounded-xl overflow-hidden border border-border bg-[#141f17]">
          <iframe
            src={album.spotifyEmbedUrl}
            width="100%"
            height="152"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            title={`Spotify player — ${album.albumName}`}
            className="block w-full"
          />
        </div>
      )}
    </div>
  );
}
