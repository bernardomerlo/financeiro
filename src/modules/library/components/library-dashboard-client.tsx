"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Library,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { LibraryGoals } from "@/core/bi/config";
import { TopNavbar } from "@/core/components/top-navbar";
import { NavLink } from "@/core/components/nav-link";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import {
  AnimatedProgressBar,
  EASE_FLUID,
  FADE_UP_VARIANTS,
  FadeSection,
  MODAL_BACKDROP_TRANSITION,
  SPRING_SNAPPY,
  StaggerGrid,
  StaggerItem,
} from "@/core/components/motion-primitives";
import { getLocalTodayIsoDate } from "@/lib/cashflow-engine";
import { formatShortDate } from "@/lib/format";
import {
  createBookAction,
  logReadingSessionAction,
  saveLibraryGoalsAction,
} from "@/modules/library/actions";
import {
  BookEtaBadge,
  LibraryBiPanel,
  LibraryGoalsModal,
} from "./library-bi-panel";
import { BOOK_STATUS_META } from "@/modules/library/library-utils";
import type {
  BookDTO,
  BookStatus,
  LibraryDashboardData,
  ReadingEventType,
} from "@/modules/library/types";

interface LibraryDashboardClientProps {
  initialData: LibraryDashboardData;
}

function BookCover({
  coverUrl,
  title,
  author,
}: {
  coverUrl: string | null;
  title: string;
  author: string;
}) {
  const [imgError, setImgError] = useState(false);

  if (coverUrl && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={coverUrl}
        alt={title}
        onError={() => setImgError(true)}
        className="w-16 h-24 sm:w-20 sm:h-28 object-cover rounded-lg border border-border bg-surface-raised shrink-0 shadow-2xs"
        loading="lazy"
      />
    );
  }

  return (
    <div className="w-16 h-24 sm:w-20 sm:h-28 rounded-lg border border-success-border bg-gradient-to-br from-[#e8f5e9] to-[#dce8df] p-2 flex flex-col justify-between shrink-0 text-success">
      <BookOpen className="w-4 h-4 opacity-70" />
      <div className="space-y-0.5">
        <div className="text-[10px] font-extrabold leading-tight line-clamp-3">
          {title}
        </div>
        {author && (
          <div className="text-[9px] text-content-muted truncate">{author}</div>
        )}
      </div>
    </div>
  );
}

export function LibraryDashboardClient({
  initialData,
}: LibraryDashboardClientProps) {
  const router = useRouter();
  const [books, setBooks] = useState<BookDTO[]>(initialData.books);
  const [libraryView, setLibraryView] = useState<"shelf" | "bi">("shelf");
  const [goals, setGoals] = useState<LibraryGoals>(initialData.goals);
  const [isGoalsModalOpen, setIsGoalsModalOpen] = useState(false);
  const [isSavingGoals, setIsSavingGoals] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | BookStatus>("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // Create Book Modal
  const [isNewBookOpen, setIsNewBookOpen] = useState(false);
  const [isCreatingBook, setIsCreatingBook] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newAuthor, setNewAuthor] = useState("");
  const [newPages, setNewPages] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newCoverUrl, setNewCoverUrl] = useState("");
  const [newStatus, setNewStatus] = useState<BookStatus>("reading");

  // Quick Reading Log Modal
  const [logBook, setLogBook] = useState<BookDTO | null>(null);
  const [logDate, setLogDate] = useState(() => getLocalTodayIsoDate());
  const [logEventType, setLogEventType] =
    useState<ReadingEventType>("progress");
  const [logPageNumber, setLogPageNumber] = useState("");
  const [logNotes, setLogNotes] = useState("");
  const [isSavingLog, setIsSavingLog] = useState(false);

  const allTags = useMemo(() => {
    const tagCount = new Map<string, number>();
    for (const b of books) {
      for (const t of b.tags) {
        tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
      }
    }
    return Array.from(tagCount.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }));
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (tagFilter && !b.tags.includes(tagFilter)) return false;
      if (q) {
        return (
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [books, statusFilter, tagFilter, query]);

  const liveCounts = useMemo(() => {
    return {
      total: books.length,
      reading: books.filter((b) => b.status === "reading").length,
      finished: books.filter((b) => b.status === "finished").length,
      to_read: books.filter((b) => b.status === "to_read").length,
      abandoned: books.filter((b) => b.status === "abandoned").length,
    };
  }, [books]);

  async function handleSaveGoals(next: LibraryGoals) {
    setIsSavingGoals(true);
    try {
      const res = await saveLibraryGoalsAction(next);
      if (res?.ok) {
        setGoals(res.goals);
        setIsGoalsModalOpen(false);
        toast.success("Metas de leitura salvas!");
        router.refresh();
      }
    } catch {
      toast.error("Erro ao salvar metas de leitura.");
    } finally {
      setIsSavingGoals(false);
    }
  }

  function openQuickLog(book: BookDTO) {
    setLogBook(book);
    setLogDate(getLocalTodayIsoDate());
    setLogEventType("progress");
    setLogPageNumber(book.currentPage > 0 ? String(book.currentPage) : "");
    setLogNotes("");
  }

  async function handleCreateBook(e: React.FormEvent) {
    e.preventDefault();
    const cleanedTitle = newTitle.trim();
    if (!cleanedTitle) return;

    setIsCreatingBook(true);
    try {
      const totalPagesNum = newPages.trim() ? Number(newPages.trim()) : null;
      const tagsList = newTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await createBookAction({
        title: cleanedTitle,
        author: newAuthor.trim(),
        tags: tagsList,
        totalPages:
          totalPagesNum && Number.isFinite(totalPagesNum) ? totalPagesNum : null,
        status: newStatus,
        coverUrl: newCoverUrl.trim() || null,
      });

      const nowIso = new Date().toISOString();
      const created: BookDTO = {
        id: res.id,
        title: cleanedTitle,
        author: newAuthor.trim(),
        tags: tagsList,
        totalPages:
          totalPagesNum && Number.isFinite(totalPagesNum)
            ? Math.round(totalPagesNum)
            : null,
        currentPage: 0,
        progressPct: newStatus === "finished" ? 100 : 0,
        status: newStatus,
        publishedDate: null,
        coverUrl: newCoverUrl.trim() || null,
        rating: null,
        notesMarkdown: "",
        startedAt: null,
        finishedAt: null,
        sessionsCount: 0,
        lastReadDate: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setBooks((prev) => [created, ...prev]);
      setIsNewBookOpen(false);
      setNewTitle("");
      setNewAuthor("");
      setNewPages("");
      setNewTags("");
      setNewCoverUrl("");
      toast.success(`"${cleanedTitle}" adicionado à Biblioteca.`);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao cadastrar livro."
      );
    } finally {
      setIsCreatingBook(false);
    }
  }

  async function handleSaveQuickLog(e: React.FormEvent) {
    e.preventDefault();
    if (!logBook) return;

    setIsSavingLog(true);
    try {
      const parsedPage = logPageNumber.trim()
        ? Number(logPageNumber.trim())
        : null;
      await logReadingSessionAction({
        bookId: logBook.id,
        date: logDate,
        eventType: logEventType,
        pageNumber:
          parsedPage != null && Number.isFinite(parsedPage) ? parsedPage : null,
        notes: logNotes,
      });

      // Optimistic local update
      setBooks((prev) =>
        prev.map((b) => {
          if (b.id !== logBook.id) return b;
          const nextPage =
            logEventType === "finished" && b.totalPages
              ? b.totalPages
              : parsedPage != null && parsedPage > b.currentPage
                ? Math.round(parsedPage)
                : b.currentPage;
          const nextStatus: BookStatus =
            logEventType === "finished" ||
            (b.totalPages && nextPage >= b.totalPages)
              ? "finished"
              : logEventType === "abandoned"
                ? "abandoned"
                : "reading";
          const nextPct =
            nextStatus === "finished"
              ? 100
              : b.totalPages && b.totalPages > 0
                ? Math.min(100, Math.round((nextPage / b.totalPages) * 100))
                : 15;
          return {
            ...b,
            currentPage: nextPage,
            status: nextStatus,
            progressPct: nextPct,
            sessionsCount: b.sessionsCount + 1,
            lastReadDate: logDate,
          };
        })
      );

      toast.success(`Leitura registrada em "${logBook.title}"!`);
      setLogBook(null);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao registrar leitura."
      );
    } finally {
      setIsSavingLog(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-app text-content">
      <TopNavbar />

      <main
        id="main-content"
        className="flex-1 max-w-7xl w-full mx-auto px-3 py-4 pb-16 space-y-3.5"
      >
        {/* Header Bar */}
        <FadeSection className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-success-soft border border-success-border text-success flex items-center justify-center shrink-0">
              <Library className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold text-content">
                Biblioteca Pessoal & Logs de Leitura
              </h1>
              <p className="text-[11px] text-content-muted">
                Estante de livros, progresso por página, resumos e integração automática com o hábito Leitura no BuJo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <SegmentedTabs<"shelf" | "bi">
              size="sm"
              desktopWrap={false}
              value={libraryView}
              onChange={setLibraryView}
              ariaLabel="Visualização da Biblioteca"
              layoutId="library-view-tabs"
              tabs={[
                { id: "shelf", label: "Estante" },
                {
                  id: "bi",
                  label: "BI & Métricas",
                  icon: <BarChart3 className="w-3.5 h-3.5" />,
                },
              ]}
            />

            <button
              type="button"
              onClick={() => setIsGoalsModalOpen(true)}
              className="h-8 px-2.5 rounded-lg border border-brand/40 bg-success-soft hover:bg-success-soft text-success text-xs font-bold flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              title="Editar metas de livros/ano e páginas/dia (RN-30)"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Metas</span>
            </button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={() => setIsNewBookOpen(true)}
              className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Livro</span>
            </motion.button>
          </div>
        </FadeSection>

        {/* KPI Cards (only in Shelf view to avoid duplicating LibraryBiPanel metrics) */}
        {libraryView === "shelf" && (
          <StaggerGrid className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
            <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs">
              <div className="text-[11px] font-semibold text-content-muted">
                Lendo Agora
              </div>
              <div className="text-xl font-extrabold text-success mt-0.5 tabular-nums">
                {liveCounts.reading}
              </div>
              <div className="text-[10px] text-content-muted">
                {liveCounts.to_read} na fila (&quot;Quero Ler&quot;)
              </div>
            </StaggerItem>

            <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs">
              <div className="text-[11px] font-semibold text-content-muted">
                Concluídos ({initialData.currentYear})
              </div>
              <div className="text-xl font-extrabold text-info mt-0.5 tabular-nums">
                {initialData.summary.finishedCurrentYearCount}
              </div>
              <div className="text-[10px] text-content-muted">
                Total geral: {liveCounts.finished} concluídos
              </div>
            </StaggerItem>

            <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs">
              <div className="text-[11px] font-semibold text-content-muted">
                Páginas Lidas ({initialData.currentYear})
              </div>
              <div className="text-xl font-extrabold text-content mt-0.5 tabular-nums">
                {initialData.summary.pagesReadCurrentYear}
              </div>
              <div className="text-[10px] text-content-muted">
                Em {initialData.summary.readingDaysCurrentYear} dia(s) com log
              </div>
            </StaggerItem>

            <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs">
              <div className="text-[11px] font-semibold text-content-muted">
                Acervo Total
              </div>
              <div className="text-xl font-extrabold text-content mt-0.5 tabular-nums">
                {liveCounts.total} livros
              </div>
              <div className="text-[10px] text-content-muted">
                {liveCounts.abandoned} abandonado(s)
              </div>
            </StaggerItem>
          </StaggerGrid>
        )}

        {/* BI & Reading Analytics Panel (RN-30) */}
        {libraryView === "bi" && (
          <LibraryBiPanel
            analytics={{ ...initialData.analytics, goals }}
            onOpenGoals={() => setIsGoalsModalOpen(true)}
          />
        )}

        {/* Filters & Search */}
        {libraryView === "shelf" && (
        <div className="bg-surface rounded-xl border border-border p-3 shadow-2xs space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <SegmentedTabs<"all" | BookStatus>
              size="sm"
              desktopWrap
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel="Filtrar livros por status"
              layoutId="library-status-tabs"
              className="max-w-full"
              tabs={[
                { id: "all", label: "Todos", badge: liveCounts.total },
                { id: "reading", label: "Lendo", badge: liveCounts.reading },
                { id: "finished", label: "Concluídos", badge: liveCounts.finished },
                { id: "to_read", label: "Quero Ler", badge: liveCounts.to_read },
                { id: "abandoned", label: "Abandonados", badge: liveCounts.abandoned },
              ]}
            />

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar título, autor ou tag..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-border bg-surface-soft text-xs"
              />
            </div>
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTagFilter(null)}
                className={`px-2 py-0.5 rounded-full border font-semibold cursor-pointer ${
                  tagFilter === null
                    ? "bg-brand-bg border-brand text-white"
                    : "bg-surface-soft border-border text-content-muted"
                }`}
              >
                Todas as tags
              </button>
              {allTags.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() =>
                    setTagFilter(tagFilter === t.tag ? null : t.tag)
                  }
                  className={`px-2 py-0.5 rounded-full border font-semibold cursor-pointer ${
                    tagFilter === t.tag
                      ? "bg-brand-bg border-brand text-white"
                      : "bg-surface-soft border-border text-content-muted hover:bg-surface-raised"
                  }`}
                >
                  {t.tag} ({t.count})
                </button>
              ))}
            </div>
          )}
        </div>
        )}

        {/* Books Grid */}
        {libraryView === "shelf" && (filteredBooks.length === 0 ? (
          <div className="bg-surface rounded-xl border border-border p-8 text-center text-xs text-content-muted">
            Nenhum livro encontrado com os filtros atuais.
          </div>
        ) : (
          <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredBooks.map((book) => {
              const statusMeta = BOOK_STATUS_META[book.status];
              return (
                <motion.div
                  key={book.id}
                  layout="position"
                  variants={FADE_UP_VARIANTS}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.2, ease: EASE_FLUID }}
                  className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-3"
                >
                  <div className="flex gap-3">
                    <NavLink href={`/biblioteca/${book.id}`} className="shrink-0">
                      <BookCover
                        coverUrl={book.coverUrl}
                        title={book.title}
                        author={book.author}
                      />
                    </NavLink>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-1.5 min-w-0">
                        <NavLink
                          href={`/biblioteca/${book.id}`}
                          spinnerClassName="w-3 h-3 animate-spin text-brand inline mr-1"
                          className="block text-xs sm:text-sm font-extrabold text-content hover:text-brand leading-snug line-clamp-2 break-words"
                        >
                          <span>{book.title}</span>
                        </NavLink>
                      </div>

                      {book.author && (
                        <div className="text-[11px] font-medium text-content-muted truncate">
                          {book.author}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {book.status === "reading" && (
                          <BookEtaBadge eta={initialData.analytics.etas[book.id]} />
                        )}
                        {book.tags.slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 rounded bg-surface-raised border border-border text-[10px] font-semibold text-content-muted"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between text-[10px] font-semibold text-content-muted tabular-nums">
                          <span>
                            {book.currentPage}
                            {book.totalPages ? ` / ${book.totalPages} pág.` : " pág."}
                          </span>
                          <span className="font-bold text-content">
                            {book.progressPct}%
                          </span>
                        </div>
                        <AnimatedProgressBar
                          percent={book.progressPct}
                          trackClassName="h-1.5 rounded-full bg-surface-raised overflow-hidden"
                          barClassName={`h-full w-full rounded-full ${
                            book.status === "finished"
                              ? "bg-[#0284c7]"
                              : book.status === "abandoned"
                                ? "bg-[#d97706]"
                                : "bg-brand-bg"
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border-soft flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-content-muted truncate">
                      {book.lastReadDate
                        ? `Último log: ${formatShortDate(book.lastReadDate)}`
                        : `${book.sessionsCount} sessão(ões)`}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => openQuickLog(book)}
                        className="h-7 px-2 rounded-lg bg-success-soft hover:bg-success-soft border border-success-border text-[11px] font-bold text-success cursor-pointer"
                      >
                        + Ler hoje
                      </motion.button>
                      <NavLink
                        href={`/biblioteca/${book.id}`}
                        spinnerClassName="w-3 h-3 animate-spin text-brand"
                        className="h-7 px-2 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-[11px] font-semibold text-content flex items-center gap-1"
                      >
                        <span>Abrir</span>
                      </NavLink>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </StaggerGrid>
        ))}

        {/* Recent Reading Logs Across Library */}
        {initialData.recentLogs.length > 0 && (
          <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                <BookOpenCheck className="w-3.5 h-3.5 text-brand" />
                <span>Últimas Sessões de Leitura</span>
              </h2>
            </div>

            <div className="divide-y divide-[#eff3f0] text-xs">
              {initialData.recentLogs.slice(0, 8).map((log) => (
                <div
                  key={log.id}
                  className="py-2 flex flex-wrap items-center justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <NavLink
                      href={`/bujo/${log.date}`}
                      spinnerClassName="w-3 h-3 animate-spin text-brand"
                      className="px-1.5 py-0.5 rounded bg-surface-raised border border-border text-[10px] font-bold text-content hover:text-brand shrink-0"
                    >
                      <span>{formatShortDate(log.date)}</span>
                    </NavLink>
                    <NavLink
                      href={`/biblioteca/${log.bookId}`}
                      className="font-bold text-content hover:text-brand truncate min-w-0"
                    >
                      <span>{log.bookTitle}</span>
                    </NavLink>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-content-muted tabular-nums shrink-0">
                    {log.pageNumber != null && <span>Pág. {log.pageNumber}</span>}
                    {log.pagesReadDelta > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-success-soft text-success font-bold">
                        +{log.pagesReadDelta} pág.
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Modal: Novo Livro */}
      <AnimatePresence>
        {isNewBookOpen && (
          <motion.div
            key="new-book-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MODAL_BACKDROP_TRANSITION}
            onClick={() => setIsNewBookOpen(false)}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-3"
          >
            <motion.div
              key="new-book-modal-dialog"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={SPRING_SNAPPY}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-2xl border border-border max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 shadow-xl space-y-3"
            >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-content flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-brand" />
                <span>Cadastrar Novo Livro</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsNewBookOpen(false)}
                className="p-1 rounded-lg hover:bg-surface-raised cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBook} className="space-y-2.5 text-xs">
              <div>
                <label className="font-bold text-content-muted">Título *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ex.: O Problema dos Três Corpos"
                  className="mt-1 w-full min-w-0 h-8 px-2.5 rounded-lg border border-border"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="font-bold text-content-muted">Autor</label>
                  <input
                    type="text"
                    value={newAuthor}
                    onChange={(e) => setNewAuthor(e.target.value)}
                    placeholder="Ex.: Cixin Liu"
                    className="mt-1 w-full min-w-0 h-8 px-2.5 rounded-lg border border-border"
                  />
                </div>
                <div className="min-w-0">
                  <label className="font-bold text-content-muted">Total Pág.</label>
                  <input
                    type="number"
                    min={1}
                    value={newPages}
                    onChange={(e) => setNewPages(e.target.value)}
                    placeholder="Ex.: 320"
                    className="mt-1 w-full min-w-0 h-8 px-2.5 rounded-lg border border-border"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="font-bold text-content-muted">Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as BookStatus)}
                    className="mt-1 w-full min-w-0 h-8 px-2 rounded-lg border border-border bg-surface"
                  >
                    <option value="reading">Lendo</option>
                    <option value="to_read">Quero Ler</option>
                    <option value="finished">Concluído</option>
                    <option value="abandoned">Abandonado</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="font-bold text-content-muted">
                    Tags (vírgula)
                  </label>
                  <input
                    type="text"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="sci-fi, arquitetura"
                    className="mt-1 w-full min-w-0 h-8 px-2.5 rounded-lg border border-border"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-content-muted">
                  URL da Capa (opcional)
                </label>
                <input
                  type="url"
                  value={newCoverUrl}
                  onChange={(e) => setNewCoverUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full h-8 px-2.5 rounded-lg border border-border"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsNewBookOpen(false)}
                  className="h-8 px-3 rounded-lg border border-border font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingBook || !newTitle.trim()}
                  className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {isCreatingBook && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Cadastrar</span>
                </button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal: Quick Reading Log */}
      <AnimatePresence>
        {logBook && (
          <motion.div
            key="quick-log-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MODAL_BACKDROP_TRANSITION}
            onClick={() => setLogBook(null)}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-3"
          >
            <motion.div
              key="quick-log-modal-dialog"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={SPRING_SNAPPY}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-2xl border border-border max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 shadow-xl space-y-3"
            >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-content">
                  Registrar Leitura
                </h2>
                <p className="text-[11px] text-content-muted truncate">{logBook.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setLogBook(null)}
                className="p-1 rounded-lg hover:bg-surface-raised cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickLog} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="font-bold text-content-muted">Data</label>
                  <input
                    type="date"
                    required
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="mt-1 w-full min-w-0 h-8 px-2 rounded-lg border border-border"
                  />
                </div>
                <div className="min-w-0">
                  <label className="font-bold text-content-muted">Evento</label>
                  <select
                    value={logEventType}
                    onChange={(e) =>
                      setLogEventType(e.target.value as ReadingEventType)
                    }
                    className="mt-1 w-full min-w-0 h-8 px-2 rounded-lg border border-border bg-surface"
                  >
                    <option value="progress">Progresso (Pág.)</option>
                    <option value="started">Iniciei</option>
                    <option value="finished">Concluí</option>
                    <option value="abandoned">Abandonei</option>
                    <option value="note">Anotação</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-content-muted">
                  Página atual alcançada (atual: {logBook.currentPage}
                  {logBook.totalPages ? ` de ${logBook.totalPages}` : ""})
                </label>
                <input
                  type="number"
                  min={0}
                  max={logBook.totalPages ?? undefined}
                  value={logPageNumber}
                  onChange={(e) => setLogPageNumber(e.target.value)}
                  placeholder="Ex.: 65"
                  className="mt-1 w-full h-8 px-2.5 rounded-lg border border-border"
                />
              </div>

              <div>
                <label className="font-bold text-content-muted">
                  Resumo / Impressões da Sessão (Markdown)
                </label>
                <textarea
                  rows={4}
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="O que aconteceu nos capítulos lidos hoje..."
                  className="mt-1 w-full p-2.5 rounded-lg border border-border font-mono text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogBook(null)}
                  className="h-8 px-3 rounded-lg border border-border font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingLog}
                  className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {isSavingLog ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Salvar Leitura</span>
                </button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {isGoalsModalOpen && (
        <LibraryGoalsModal
          goals={goals}
          isSaving={isSavingGoals}
          onClose={() => setIsGoalsModalOpen(false)}
          onSave={handleSaveGoals}
        />
      )}
    </div>
  );
}
