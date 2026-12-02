"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { TopNavbar } from "@/core/components/top-navbar";
import { NavLink } from "@/core/components/nav-link";
import {
  AnimatedProgressBar,
  EASE_FLUID,
  FadeSection,
  SPRING_SNAPPY,
} from "@/core/components/motion-primitives";
import { getLocalTodayIsoDate } from "@/lib/cashflow-engine";
import { formatShortDate } from "@/lib/format";
import {
  deleteBookAction,
  deleteReadingLogAction,
  logReadingSessionAction,
  updateBookAction,
} from "@/modules/library/actions";
import {
  BOOK_STATUS_META,
  READING_EVENT_META,
} from "@/modules/library/library-utils";
import type {
  BookDetailData,
  BookStatus,
  ReadingEventType,
} from "@/modules/library/types";
import { MarkdownWithLinks } from "@/modules/bujo/components/markdown-with-links";

export function BookDetailClient({
  initialDetail,
}: {
  initialDetail: BookDetailData;
}) {
  const router = useRouter();
  const [book, setBook] = useState(initialDetail.book);
  const [logs, setLogs] = useState(initialDetail.logs);
  const [coverErr, setCoverErr] = useState(false);

  // Quick Reading Session form
  const [logDate, setLogDate] = useState(() => getLocalTodayIsoDate());
  const [logType, setLogType] = useState<ReadingEventType>("progress");
  const [logPage, setLogPage] = useState(
    book.currentPage > 0 ? String(book.currentPage) : ""
  );
  const [logNotes, setLogNotes] = useState("");
  const [isSavingLog, setIsSavingLog] = useState(false);

  // General Notes
  const [notesDraft, setNotesDraft] = useState(book.notesMarkdown);
  const [isSavingNotes, setIsSavingNotes] = useState(false);

  // Inline Edit Metadata
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState(book.title);
  const [editAuthor, setEditAuthor] = useState(book.author);
  const [editPages, setEditPages] = useState(
    book.totalPages != null ? String(book.totalPages) : ""
  );
  const [editTags, setEditTags] = useState(book.tags.join(", "));
  const [editCoverUrl, setEditCoverUrl] = useState(book.coverUrl ?? "");
  const [isSavingMeta, setIsSavingMeta] = useState(false);

  async function handleChangeStatus(nextStatus: BookStatus) {
    const prev = book;
    setBook((b) => ({ ...b, status: nextStatus }));
    try {
      await updateBookAction({ id: book.id, status: nextStatus });
      toast.success(`Status alterado para ${BOOK_STATUS_META[nextStatus].label}.`);
      router.refresh();
    } catch {
      setBook(prev);
      toast.error("Erro ao atualizar status.");
    }
  }

  async function handleSetRating(rating: number) {
    const nextRating = book.rating === rating ? null : rating;
    const prev = book.rating;
    setBook((b) => ({ ...b, rating: nextRating }));
    try {
      await updateBookAction({ id: book.id, rating: nextRating });
    } catch {
      setBook((b) => ({ ...b, rating: prev }));
      toast.error("Erro ao salvar avaliação.");
    }
  }

  async function handleSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingMeta(true);
    try {
      const totalPages = editPages.trim() ? Number(editPages.trim()) : null;
      const tags = editTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      await updateBookAction({
        id: book.id,
        title: editTitle,
        author: editAuthor,
        totalPages: totalPages && Number.isFinite(totalPages) ? totalPages : null,
        tags,
        coverUrl: editCoverUrl || null,
      });
      setBook((b) => ({
        ...b,
        title: editTitle.trim() || b.title,
        author: editAuthor.trim(),
        totalPages:
          totalPages && Number.isFinite(totalPages)
            ? Math.round(totalPages)
            : null,
        tags,
        coverUrl: editCoverUrl.trim() || null,
      }));
      setCoverErr(false);
      setIsEditingMeta(false);
      toast.success("Metadados salvos.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setIsSavingMeta(false);
    }
  }

  async function handleSaveNotes() {
    setIsSavingNotes(true);
    try {
      await updateBookAction({ id: book.id, notesMarkdown: notesDraft });
      setBook((b) => ({ ...b, notesMarkdown: notesDraft }));
      toast.success("Anotações gerais salvas.");
    } catch {
      toast.error("Erro ao salvar anotações.");
    } finally {
      setIsSavingNotes(false);
    }
  }

  async function handleAddLog(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingLog(true);
    try {
      const parsedPage = logPage.trim() ? Number(logPage.trim()) : null;
      const validPage =
        parsedPage != null && Number.isFinite(parsedPage)
          ? Math.max(0, Math.round(parsedPage))
          : null;
      const res = await logReadingSessionAction({
        bookId: book.id,
        date: logDate,
        eventType: logType,
        pageNumber: validPage,
        notes: logNotes,
      });

      const delta =
        validPage != null ? Math.max(0, validPage - book.currentPage) : 0;
      const nowIso = new Date().toISOString();
      setLogs((prev) => [
        {
          id: res.logId,
          bookId: book.id,
          date: logDate,
          eventType: logType,
          pageNumber: validPage,
          pagesReadDelta: delta,
          notes: logNotes.trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        ...prev,
      ]);

      setBook((b) => {
        const nextPage =
          validPage != null && validPage > b.currentPage
            ? validPage
            : b.currentPage;
        const nextStatus: BookStatus =
          logType === "finished"
            ? "finished"
            : logType === "abandoned"
              ? "abandoned"
              : b.status === "to_read"
                ? "reading"
                : b.status;
        const nextPct =
          nextStatus === "finished"
            ? 100
            : b.totalPages && b.totalPages > 0
              ? Math.min(100, Math.round((nextPage / b.totalPages) * 100))
              : b.progressPct;
        return {
          ...b,
          currentPage: nextPage,
          status: nextStatus,
          progressPct: nextPct,
          sessionsCount: b.sessionsCount + 1,
        };
      });

      setLogNotes("");
      toast.success("Sessão de leitura registrada!");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao registrar.");
    } finally {
      setIsSavingLog(false);
    }
  }

  async function handleDeleteLog(logId: string) {
    const prev = logs;
    setLogs((l) => l.filter((x) => x.id !== logId));
    try {
      await deleteReadingLogAction(logId, book.id);
      toast.success("Registro removido.");
      router.refresh();
    } catch {
      setLogs(prev);
      toast.error("Erro ao remover registro.");
    }
  }

  async function handleDeleteBook() {
    if (!window.confirm(`Excluir "${book.title}" e todo seu histórico?`)) return;
    try {
      await deleteBookAction(book.id);
      toast.success("Livro excluído.");
      router.push("/biblioteca");
    } catch {
      toast.error("Erro ao excluir livro.");
    }
  }

  const statusMeta = BOOK_STATUS_META[book.status];

  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <TopNavbar />

      <main
        id="main-content"
        className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 py-4 pb-16 space-y-3.5"
      >
        {/* Top Back Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <NavLink
            href="/biblioteca"
            icon={<ArrowLeft className="w-3.5 h-3.5 text-[#2d6a3e]" />}
            spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e]"
            className="h-8 px-3 rounded-lg bg-white border border-[#cfd8d2] hover:bg-[#eff3f0] text-xs font-bold text-[#141f17] inline-flex items-center gap-1.5"
          >
            <span>Voltar para Biblioteca</span>
          </NavLink>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsEditingMeta((v) => !v)}
              className="h-8 px-2.5 rounded-lg bg-white border border-[#cfd8d2] hover:bg-[#eff3f0] text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteBook}
              className="h-8 px-2.5 rounded-lg bg-white border border-[#ef9a9a] hover:bg-[#ffebee] text-xs font-semibold text-[#9e1c1c] flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Book Hero Card */}
        <FadeSection className="bg-white rounded-xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row gap-4">
            {book.coverUrl && !coverErr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={book.coverUrl}
                alt={book.title}
                onError={() => setCoverErr(true)}
                className="w-28 h-40 object-cover rounded-xl border border-[#cfd8d2] bg-[#eff3f0] shrink-0"
              />
            ) : (
              <div className="w-28 h-40 rounded-xl border border-[#a5d6a7] bg-[#e8f5e9] p-3 flex flex-col justify-between text-[#1b5e20] shrink-0">
                <BookOpen className="w-5 h-5" />
                <div className="text-xs font-extrabold">{book.title}</div>
              </div>
            )}

            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="text-base sm:text-lg font-extrabold text-[#141f17] break-words">
                    {book.title}
                  </h1>
                  <p className="text-xs text-[#526657] font-medium">
                    {book.author || "Autor não informado"}
                    {book.publishedDate ? ` • Publicado em ${book.publishedDate}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.label}
                  </span>
                  <select
                    value={book.status}
                    onChange={(e) =>
                      handleChangeStatus(e.target.value as BookStatus)
                    }
                    className="h-7 px-2 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] text-xs font-semibold"
                  >
                    <option value="reading">Lendo</option>
                    <option value="to_read">Quero Ler</option>
                    <option value="finished">Concluído</option>
                    <option value="abandoned">Abandonado</option>
                  </select>
                </div>
              </div>

              {/* Tags + Rating */}
              <div className="flex flex-wrap items-center gap-2">
                {book.tags.map((t) => (
                  <span
                    key={t}
                    className="px-2 py-0.5 rounded bg-[#eff3f0] border border-[#d5ded8] text-[11px] font-semibold"
                  >
                    {t}
                  </span>
                ))}

                <div className="flex items-center gap-0.5 ml-auto">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <motion.button
                      key={star}
                      type="button"
                      whileTap={{ scale: 0.85 }}
                      whileHover={{ scale: 1.12 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => handleSetRating(star)}
                      className="p-0.5 cursor-pointer"
                      title={`Nota ${star}`}
                    >
                      <Star
                        className={`w-4 h-4 transition-colors ${
                          (book.rating ?? 0) >= star
                            ? "fill-[#d97706] text-[#d97706]"
                            : "text-[#cfd8d2]"
                        }`}
                      />
                    </motion.button>
                  ))}
                </div>
              </div>

              {/* Progress */}
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-xs font-bold tabular-nums">
                  <span>
                    Progresso: {book.currentPage}
                    {book.totalPages ? ` / ${book.totalPages} páginas` : " páginas"}
                  </span>
                  <span className="text-[#2d6a3e]">{book.progressPct}%</span>
                </div>
                <AnimatedProgressBar
                  percent={book.progressPct}
                  trackClassName="h-2 rounded-full bg-[#eff3f0] overflow-hidden"
                  barClassName="h-full w-full rounded-full bg-[#2d6a3e]"
                />
                <div className="flex flex-wrap gap-3 text-[11px] text-[#526657] pt-0.5">
                  {book.startedAt && (
                    <span>Início: {formatShortDate(book.startedAt)}</span>
                  )}
                  {book.finishedAt && (
                    <span>Conclusão: {formatShortDate(book.finishedAt)}</span>
                  )}
                  <span>{logs.length} sessão(ões) registrada(s)</span>
                </div>
              </div>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {isEditingMeta && (
              <motion.form
                key="edit-meta-form"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: EASE_FLUID }}
                onSubmit={handleSaveMeta}
                className="overflow-hidden"
              >
                <div className="pt-3 border-t border-[#e4ebe6] grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="Título"
                    className="sm:col-span-4 h-8 px-2.5 rounded-lg border border-[#c5d1c8]"
                  />
                  <input
                    type="text"
                    value={editAuthor}
                    onChange={(e) => setEditAuthor(e.target.value)}
                    placeholder="Autor"
                    className="sm:col-span-3 h-8 px-2.5 rounded-lg border border-[#c5d1c8]"
                  />
                  <input
                    type="number"
                    value={editPages}
                    onChange={(e) => setEditPages(e.target.value)}
                    placeholder="Páginas"
                    className="sm:col-span-2 h-8 px-2.5 rounded-lg border border-[#c5d1c8]"
                  />
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="Tags (vírgula)"
                    className="sm:col-span-3 h-8 px-2.5 rounded-lg border border-[#c5d1c8]"
                  />
                  <input
                    type="url"
                    value={editCoverUrl}
                    onChange={(e) => setEditCoverUrl(e.target.value)}
                    placeholder="URL da Capa"
                    className="sm:col-span-9 h-8 px-2.5 rounded-lg border border-[#c5d1c8]"
                  />
                  <button
                    type="submit"
                    disabled={isSavingMeta}
                    className="sm:col-span-3 h-8 px-3 rounded-lg bg-[#2d6a3e] text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {isSavingMeta && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Salvar Alterações</span>
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </FadeSection>

        {/* Two-Column Body: Register Log + Notes | Reading Journey Timeline */}
        <FadeSection delay={0.05} className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-5 space-y-3">
            {/* Register Reading Session */}
            <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2.5">
              <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-[#2d6a3e]" />
                <span>Nova Sessão de Leitura</span>
              </h2>

              <form onSubmit={handleAddLog} className="space-y-2 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <label className="font-semibold text-[#526657]">Data</label>
                    <input
                      type="date"
                      required
                      value={logDate}
                      onChange={(e) => setLogDate(e.target.value)}
                      className="mt-0.5 w-full min-w-0 h-8 px-2 rounded-lg border border-[#c5d1c8]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="font-semibold text-[#526657]">Tipo</label>
                    <select
                      value={logType}
                      onChange={(e) =>
                        setLogType(e.target.value as ReadingEventType)
                      }
                      className="mt-0.5 w-full min-w-0 h-8 px-2 rounded-lg border border-[#c5d1c8] bg-white"
                    >
                      <option value="progress">Progresso</option>
                      <option value="started">Iniciei</option>
                      <option value="finished">Concluí</option>
                      <option value="abandoned">Abandonei</option>
                      <option value="note">Resumo / Nota</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-[#526657]">
                    Página alcançada
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={book.totalPages ?? undefined}
                    value={logPage}
                    onChange={(e) => setLogPage(e.target.value)}
                    placeholder="Ex.: 95"
                    className="mt-0.5 w-full h-8 px-2.5 rounded-lg border border-[#c5d1c8]"
                  />
                </div>

                <div>
                  <label className="font-semibold text-[#526657]">
                    Resumo / Notas do dia
                  </label>
                  <textarea
                    rows={4}
                    value={logNotes}
                    onChange={(e) => setLogNotes(e.target.value)}
                    placeholder="Principais pontos lidos hoje..."
                    className="mt-0.5 w-full p-2.5 rounded-lg border border-[#c5d1c8] font-mono text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSavingLog}
                  className="w-full h-8 rounded-lg bg-[#2d6a3e] hover:bg-[#204f2d] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingLog ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Registrar no Livro & BuJo</span>
                </button>
              </form>
            </div>

            {/* General Book Notes */}
            <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider">
                  Resenha / Notas Gerais
                </h2>
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  disabled={isSavingNotes}
                  className="h-7 px-2.5 rounded-lg bg-[#2d6a3e] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  {isSavingNotes ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Save className="w-3 h-3" />
                  )}
                  <span>Salvar</span>
                </button>
              </div>
              <textarea
                rows={5}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Reflexões gerais sobre o livro..."
                className="w-full p-2.5 rounded-lg border border-[#c5d1c8] font-mono text-xs"
              />
            </div>
          </div>

          {/* Reading Journey & Resumos Timeline */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-3">
            <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Jornada de Leitura & Resumos ({logs.length})</span>
            </h2>

            {logs.length === 0 ? (
              <p className="text-xs italic text-[#526657] py-4">
                Nenhuma sessão registrada para este livro ainda.
              </p>
            ) : (
              <div className="space-y-2.5">
                <AnimatePresence initial={false}>
                  {logs.map((log) => {
                    const evMeta = READING_EVENT_META[log.eventType];
                    return (
                      <motion.div
                        key={log.id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.2, ease: EASE_FLUID }}
                        className="rounded-xl border border-[#e4ebe6] bg-[#f8faf8] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <NavLink
                              href={`/bujo/${log.date}`}
                              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e]"
                              className="px-2 py-0.5 rounded bg-white border border-[#cfd8d2] text-xs font-bold text-[#2d6a3e] hover:underline shrink-0"
                            >
                              <span>{formatShortDate(log.date)}</span>
                            </NavLink>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${evMeta.badgeClass}`}
                            >
                              {evMeta.label}
                            </span>
                            {log.pageNumber != null && (
                              <span className="text-xs font-bold text-[#141f17] tabular-nums shrink-0">
                                Pág. {log.pageNumber}
                              </span>
                            )}
                            {log.pagesReadDelta > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold tabular-nums shrink-0">
                                +{log.pagesReadDelta} pág.
                              </span>
                            )}
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.88 }}
                            onClick={() => handleDeleteLog(log.id)}
                            className="p-1 text-[#526657] hover:text-[#9e1c1c] shrink-0 cursor-pointer"
                            title="Excluir registro"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </motion.button>
                        </div>

                        {log.notes && (
                          <div className="p-2.5 rounded-lg bg-white border border-[#e4ebe6] min-w-0 overflow-hidden">
                            <MarkdownWithLinks content={log.notes} />
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </div>
        </FadeSection>
      </main>
    </div>
  );
}
