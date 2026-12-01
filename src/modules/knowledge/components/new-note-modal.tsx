"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { FileText, Loader2, Plus, Ticket, X } from "lucide-react";
import { toast } from "sonner";
import {
  MODAL_BACKDROP_TRANSITION,
  SPRING_SNAPPY,
  TabPill,
} from "@/core/components/motion-primitives";
import {
  createNoteAction,
  createTicketAction,
} from "@/modules/knowledge/actions";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import {
  CLEAN_NOTE_TYPE_META,
  KNOWLEDGE_SPACES,
  KNOWLEDGE_SPACE_MAP,
  type KnowledgeSpaceId,
} from "@/modules/knowledge/knowledge-spaces";
import {
  TICKET_STAGES,
  TICKET_STAGE_ORDER,
  type TicketStage,
} from "@/modules/knowledge/ticket-lifecycle";
import type {
  NoteProperties,
  NoteSummaryDTO,
  NoteType,
} from "@/modules/knowledge/types";

const NOTE_TYPE_OPTIONS: NoteType[] = [
  "general",
  "project",
  "system",
  "ticket",
  "tech",
  "course",
  "contact",
  "kanban",
];

const CONTEXT_PLACEHOLDERS: Record<KnowledgeSpaceId, string> = {
  work: "Ex: Empresas/SEFAZ/Alpha/Agência Virtual",
  projects: "Ex: Projetos/Hub Pessoal",
  tech: "Ex: Tecnologias",
  study: "Ex: Faculdade/2026-02",
  people: "Ex: Contatos",
  personal: "Ex: Extra ou Música",
};

export function NewNoteModal({
  open,
  onClose,
  defaultSpace = "projects",
  initialFolderPath = "",
  initialMode = "note",
  initialTicketStage = "todo",
  allNotes = [],
  onCreatedNote,
}: {
  open: boolean;
  onClose: () => void;
  defaultSpace?: KnowledgeSpaceId;
  initialFolderPath?: string;
  initialMode?: "note" | "ticket";
  initialTicketStage?: TicketStage;
  allNotes?: NoteSummaryDTO[];
  onCreatedNote?: () => void;
}) {
  const router = useRouter();
  const [modalMode, setModalMode] = useState<"note" | "ticket">(initialMode);

  // Regular Note fields
  const [title, setTitle] = useState("");
  const [spaceId, setSpaceId] = useState<KnowledgeSpaceId>(defaultSpace);
  const [folderPathInput, setFolderPathInput] = useState(initialFolderPath);
  const [noteType, setNoteType] = useState<NoteType>(
    KNOWLEDGE_SPACE_MAP[defaultSpace].defaultNoteType
  );
  const [tagsInput, setTagsInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [repoInput, setRepoInput] = useState("");
  const [semesterInput, setSemesterInput] = useState("");

  // Life Manager Ticket fields
  const [ticketKind, setTicketKind] = useState<"css" | "bg" | "tk">("css");
  const [ticketCode, setTicketCode] = useState("");
  const [ticketSystemSlug, setTicketSystemSlug] = useState("");
  const [ticketStage, setTicketStage] = useState<TicketStage>(initialTicketStage);
  const [ticketChild, setTicketChild] = useState("");
  const [ticketExternalUrl, setTicketExternalUrl] = useState("");
  const [ticketDescription, setTicketDescription] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const systemNotes = useMemo(
    () =>
      allNotes
        .filter((n) => n.noteType === "system")
        .sort((a, b) => a.title.localeCompare(b.title, "pt-BR")),
    [allNotes]
  );

  useEffect(() => {
    if (open) {
      setModalMode(initialMode);
      setSpaceId(defaultSpace);
      setNoteType(KNOWLEDGE_SPACE_MAP[defaultSpace].defaultNoteType);
      setFolderPathInput(initialFolderPath);
      setTicketStage(initialTicketStage);
      if (!ticketSystemSlug && systemNotes[0]) {
        setTicketSystemSlug(systemNotes[0].slug);
      }
    }
  }, [
    open,
    defaultSpace,
    initialFolderPath,
    initialMode,
    initialTicketStage,
    systemNotes,
    ticketSystemSlug,
  ]);

  const handleSpaceChange = (nextSpace: KnowledgeSpaceId) => {
    setSpaceId(nextSpace);
    setNoteType(KNOWLEDGE_SPACE_MAP[nextSpace].defaultNoteType);
    if (!folderPathInput.trim()) {
      setFolderPathInput(KNOWLEDGE_SPACE_MAP[nextSpace].storageCategory);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      if (modalMode === "ticket") {
        const trimmedCode = ticketCode.trim();
        if (!trimmedCode) {
          toast.error("Informe o número ou nome do chamado.");
          setSubmitting(false);
          return;
        }
        const selectedSystem = systemNotes.find(
          (s) => s.slug === ticketSystemSlug
        );
        const childClean = ticketChild.trim().replace(/^\[\[|\]\]$/g, "");
        const matchedChild = childClean
          ? allNotes.find(
              (n) => n.title.toLowerCase() === childClean.toLowerCase()
            )
          : null;

        const tags = tagsInput
          .split(",")
          .map((t) => t.replace(/^#/, "").trim())
          .filter(Boolean);

        const res = await createTicketAction({
          kind: ticketKind,
          codeOrTitle: trimmedCode,
          systemNote: selectedSystem
            ? {
                title: selectedSystem.title,
                slug: selectedSystem.slug,
                folderPath: selectedSystem.folderPath,
              }
            : null,
          childTicket: childClean
            ? { label: childClean, slug: matchedChild?.slug ?? null }
            : null,
          status: ticketStage,
          externalUrl: ticketExternalUrl.trim() || undefined,
          description: ticketDescription.trim() || undefined,
          tags,
        });

        toast.success("Chamado criado com histórico automático.");
        onCreatedNote?.();
        startNavProgress("ticket-create");
        onClose();
        setTicketCode("");
        setTicketChild("");
        setTicketExternalUrl("");
        setTicketDescription("");
        setTagsInput("");
        router.push(`/notas/${res.slug}`);
        router.refresh();
        return;
      }

      const trimmed = title.trim();
      if (!trimmed) {
        toast.error("Informe o título da nota.");
        setSubmitting(false);
        return;
      }

      const spaceDef = KNOWLEDGE_SPACE_MAP[spaceId];
      const cleanFolder = folderPathInput.trim();
      const folderPath = cleanFolder || spaceDef.storageCategory;
      const category = folderPath.split(/[\\/]/)[0]?.trim() || spaceDef.storageCategory;

      const properties: NoteProperties = {};
      if (noteType === "contact") {
        properties.name = trimmed;
        if (emailInput.trim()) properties.email = [emailInput.trim()];
        if (phoneInput.trim()) properties.phone = [phoneInput.trim()];
      } else if (noteType === "ticket") {
        properties.status = "todo";
      } else if (noteType === "system") {
        if (repoInput.trim()) properties.repo = repoInput.trim();
      } else if (noteType === "course") {
        const sem = semesterInput.trim();
        if (sem) properties.semester = sem.replace("-", "/");
      }

      const tags = tagsInput
        .split(",")
        .map((t) => t.replace(/^#/, "").trim())
        .filter(Boolean);

      const initialMarkdown =
        noteType === "kanban"
          ? "## A Fazer\n\n- [ ] Primeira tarefa\n\n## Fazendo\n\n## Concluído\n"
          : "";

      const res = await createNoteAction({
        title: trimmed,
        category,
        folderPath,
        noteType,
        tags,
        properties,
        contentMarkdown: initialMarkdown,
      });
      toast.success("Nota criada.");
      onCreatedNote?.();
      startNavProgress("note-create");
      onClose();
      setTitle("");
      setTagsInput("");
      router.push(`/notas/${res.slug}`);
      router.refresh();
    } catch (err) {
      stopNavProgress("note-create");
      toast.error(err instanceof Error ? err.message : "Erro ao criar.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="new-note-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={MODAL_BACKDROP_TRANSITION}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3"
          onClick={onClose}
        >
          <motion.div
            key="new-note-modal-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={SPRING_SNAPPY}
            className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-white rounded-2xl border border-[#cfd8d2] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-[#e5ebe7] bg-[#f8faf8]">
              <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-xl border border-[#d5ded8] max-w-full min-w-0 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setModalMode("note")}
                  className={`relative px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    modalMode === "note" ? "text-[#141f17]" : "text-[#526657]"
                  }`}
                >
                  {modalMode === "note" && (
                    <TabPill
                      layoutId="new-note-mode-pill"
                      className="absolute inset-0 rounded-lg bg-white shadow-2xs"
                    />
                  )}
                  <FileText className="w-3.5 h-3.5 text-[#2d6a3e] relative z-10 shrink-0" />
                  <span className="relative z-10">Nova Nota</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalMode("ticket")}
                  className={`relative px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    modalMode === "ticket" ? "text-[#141f17]" : "text-[#526657]"
                  }`}
                >
                  {modalMode === "ticket" && (
                    <TabPill
                      layoutId="new-note-mode-pill"
                      className="absolute inset-0 rounded-lg bg-white shadow-2xs"
                    />
                  )}
                  <Ticket className="w-3.5 h-3.5 text-[#d97706] relative z-10 shrink-0" />
                  <span className="relative z-10">Novo Chamado</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg hover:bg-[#e5ebe7] text-[#526657] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-4 space-y-3 overflow-y-auto min-w-0"
            >
              {modalMode === "ticket" ? (
                <>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    {(
                      [
                        { id: "css", short: "CSS", extra: " (Suporte)" },
                        { id: "bg", short: "BG", extra: " (Backlog)" },
                        { id: "tk", short: "TK", extra: " / PBI" },
                      ] as const
                    ).map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => setTicketKind(k.id)}
                        className={`relative h-8 px-1 rounded-xl border text-xs font-bold cursor-pointer transition-colors min-w-0 truncate ${
                          ticketKind === k.id
                            ? "border-[#2d6a3e] text-white"
                            : "bg-[#f8faf8] border-[#cfd8d2] text-[#37473b]"
                        }`}
                      >
                        {ticketKind === k.id && (
                          <TabPill
                            layoutId="new-ticket-kind-pill"
                            className="absolute inset-0 rounded-[11px] bg-[#2d6a3e]"
                          />
                        )}
                        <span className="relative z-10">
                          {k.short}
                          <span className="hidden sm:inline">{k.extra}</span>
                        </span>
                      </button>
                    ))}
                  </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                    Número ou Título *
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={ticketCode}
                    onChange={(e) => setTicketCode(e.target.value)}
                    placeholder={
                      ticketKind === "css"
                        ? "Ex: 225500"
                        : ticketKind === "bg"
                        ? "Ex: 9012"
                        : "Ex: TK-9015"
                    }
                    className="w-full min-w-0 h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs focus:outline-none focus:border-[#2d6a3e]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                    Status Inicial
                  </label>
                  <select
                    value={ticketStage}
                    onChange={(e) => setTicketStage(e.target.value as TicketStage)}
                    className="w-full min-w-0 h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs bg-white"
                  >
                    {TICKET_STAGE_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {TICKET_STAGES[s].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                    Sistema / Projeto
                  </label>
                  <select
                    value={ticketSystemSlug}
                    onChange={(e) => setTicketSystemSlug(e.target.value)}
                    className="w-full min-w-0 h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs bg-white"
                  >
                    <option value="">Sem sistema específico</option>
                    {systemNotes.map((s) => (
                      <option key={s.id} value={s.slug}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                {ticketKind === "bg" ? (
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                      TK Filha (opcional)
                    </label>
                    <input
                      type="text"
                      value={ticketChild}
                      onChange={(e) => setTicketChild(e.target.value)}
                      placeholder="Ex: TK-9015"
                      className="w-full min-w-0 h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs"
                    />
                  </div>
                ) : (
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                      URL Externa (auto para CSS/Azure)
                    </label>
                    <input
                      type="text"
                      value={ticketExternalUrl}
                      onChange={(e) => setTicketExternalUrl(e.target.value)}
                      placeholder="Automático se informar número"
                      className="w-full min-w-0 h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                  Descrição inicial (opcional)
                </label>
                <textarea
                  rows={3}
                  value={ticketDescription}
                  onChange={(e) => setTicketDescription(e.target.value)}
                  placeholder="Contexto do chamado... (# History será gerado automaticamente)"
                  className="w-full min-w-0 p-2.5 rounded-xl border border-[#cfd8d2] text-xs focus:outline-none focus:border-[#2d6a3e]"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                  Título *
                </label>
                <input
                  type="text"
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Notas de Arquitetura, API Pix, Resumo P1..."
                  className="w-full min-w-0 h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs focus:outline-none focus:border-[#2d6a3e]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                    Área Base
                  </label>
                  <select
                    value={spaceId}
                    onChange={(e) =>
                      handleSpaceChange(e.target.value as KnowledgeSpaceId)
                    }
                    className="w-full min-w-0 h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs bg-white focus:outline-none focus:border-[#2d6a3e]"
                  >
                    {KNOWLEDGE_SPACES.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                    Formato
                  </label>
                  <select
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as NoteType)}
                    className="w-full min-w-0 h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs bg-white focus:outline-none focus:border-[#2d6a3e]"
                  >
                    {NOTE_TYPE_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {CLEAN_NOTE_TYPE_META[t].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                  Pasta na Árvore
                </label>
                <input
                  type="text"
                  value={folderPathInput}
                  onChange={(e) => setFolderPathInput(e.target.value)}
                  placeholder={CONTEXT_PLACEHOLDERS[spaceId]}
                  className="w-full min-w-0 h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs focus:outline-none focus:border-[#2d6a3e]"
                />
              </div>

              {noteType === "contact" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="pessoa@empresa.com"
                      className="w-full min-w-0 h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                      Telefone
                    </label>
                    <input
                      type="text"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="(27) 99999-9999"
                      className="w-full min-w-0 h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs"
                    />
                  </div>
                </div>
              )}

              {noteType === "system" && (
                <div>
                  <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                    Repositório Git
                  </label>
                  <input
                    type="text"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    placeholder="https://github.com/..."
                    className="w-full h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs"
                  />
                </div>
              )}

              {noteType === "course" && (
                <div>
                  <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                    Semestre
                  </label>
                  <input
                    type="text"
                    value={semesterInput}
                    onChange={(e) => setSemesterInput(e.target.value)}
                    placeholder="Ex: 2026/2"
                    className="w-full h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs"
                  />
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-[11px] font-bold text-[#37473b] mb-1">
              Tags (separadas por vírgula)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="nextjs, arquitetura, sefaz"
              className="w-full h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e5ebe7]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs font-bold text-[#526657] hover:bg-[#f4f6f4] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>
                {submitting
                  ? "Criando..."
                  : modalMode === "ticket"
                  ? "Criar Chamado"
                  : "Criar Nota"}
              </span>
            </button>
          </div>
        </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
