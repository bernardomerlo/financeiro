"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { createNoteAction } from "@/modules/knowledge/actions";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import {
  CLEAN_NOTE_TYPE_META,
  KNOWLEDGE_SPACES,
  KNOWLEDGE_SPACE_MAP,
  type KnowledgeSpaceId,
} from "@/modules/knowledge/knowledge-spaces";
import type { NoteProperties, NoteType } from "@/modules/knowledge/types";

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
  work: "Ex: SEFAZ • Alpha ou Projeto Interno",
  projects: "Ex: Hub Pessoal",
  tech: "Ex: Backend, Bancos de Dados",
  study: "Ex: 2026-2",
  people: "Ex: Time Engenharia",
  personal: "Ex: Música, Xadrez, Ideias",
};

export function NewNoteModal({
  open,
  onClose,
  defaultSpace = "projects",
}: {
  open: boolean;
  onClose: () => void;
  defaultSpace?: KnowledgeSpaceId;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [spaceId, setSpaceId] = useState<KnowledgeSpaceId>(defaultSpace);
  const [contextGroup, setContextGroup] = useState("");
  const [noteType, setNoteType] = useState<NoteType>(
    KNOWLEDGE_SPACE_MAP[defaultSpace].defaultNoteType
  );
  const [tagsInput, setTagsInput] = useState("");
  const [statusInput, setStatusInput] = useState("Desenvolvimento");
  const [emailInput, setEmailInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [repoInput, setRepoInput] = useState("");
  const [semesterInput, setSemesterInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setSpaceId(defaultSpace);
      setNoteType(KNOWLEDGE_SPACE_MAP[defaultSpace].defaultNoteType);
      setContextGroup("");
    }
  }, [open, defaultSpace]);

  if (!open) return null;

  const handleSpaceChange = (nextSpace: KnowledgeSpaceId) => {
    setSpaceId(nextSpace);
    setNoteType(KNOWLEDGE_SPACE_MAP[nextSpace].defaultNoteType);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      toast.error("Informe o título da nota.");
      return;
    }

    const spaceDef = KNOWLEDGE_SPACE_MAP[spaceId];
    const cleanContext = contextGroup.trim();
    const folderPath = cleanContext
      ? `${spaceDef.label}/${cleanContext.replace(/\s*•\s*/g, "/")}`
      : spaceDef.label;

    const properties: NoteProperties = {};
    if (noteType === "contact") {
      properties.name = trimmed;
      if (emailInput.trim()) properties.email = [emailInput.trim()];
      if (phoneInput.trim()) properties.phone = [phoneInput.trim()];
    } else if (noteType === "ticket") {
      properties.status = statusInput.trim() || "Desenvolvimento";
    } else if (noteType === "system") {
      if (repoInput.trim()) properties.repo = repoInput.trim();
    } else if (noteType === "course") {
      const sem = semesterInput.trim() || cleanContext;
      if (sem) properties.semester = sem.replace("-", "/");
    }

    const tags = tagsInput
      .split(",")
      .map((t) => t.replace(/^#/, "").trim())
      .filter(Boolean);

    const initialMarkdown =
      noteType === "kanban"
        ? "## A Fazer\n\n- [ ] Primeira tarefa\n\n## Fazendo\n\n## Concluido\n"
        : "";

    setSubmitting(true);
    try {
      const res = await createNoteAction({
        title: trimmed,
        category: spaceDef.label,
        folderPath,
        noteType,
        tags,
        properties,
        contentMarkdown: initialMarkdown,
      });
      toast.success("Nota criada.");
      startNavProgress("note-create");
      onClose();
      setTitle("");
      setTagsInput("");
      setContextGroup("");
      router.push(`/notas/${res.slug}`);
    } catch (err) {
      stopNavProgress("note-create");
      toast.error(err instanceof Error ? err.message : "Erro ao criar nota.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#cfd8d2] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e5ebe7] bg-[#f8faf8]">
          <h2 className="text-sm font-extrabold text-[#141f17]">
            Criar Nova Nota
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[#e5ebe7] text-[#526657] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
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
              className="w-full h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs focus:outline-none focus:border-[#2d6a3e]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                Espaço
              </label>
              <select
                value={spaceId}
                onChange={(e) =>
                  handleSpaceChange(e.target.value as KnowledgeSpaceId)
                }
                className="w-full h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs bg-white focus:outline-none focus:border-[#2d6a3e]"
              >
                {KNOWLEDGE_SPACES.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                Formato
              </label>
              <select
                value={noteType}
                onChange={(e) => setNoteType(e.target.value as NoteType)}
                className="w-full h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs bg-white focus:outline-none focus:border-[#2d6a3e]"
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
              Contexto / Grupo (opcional)
            </label>
            <input
              type="text"
              value={contextGroup}
              onChange={(e) => setContextGroup(e.target.value)}
              placeholder={CONTEXT_PLACEHOLDERS[spaceId]}
              className="w-full h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs focus:outline-none focus:border-[#2d6a3e]"
            />
          </div>

          {noteType === "contact" && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="pessoa@empresa.com"
                  className="w-full h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                  Telefone
                </label>
                <input
                  type="text"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="(27) 99999-9999"
                  className="w-full h-9 px-2.5 rounded-xl border border-[#cfd8d2] text-xs"
                />
              </div>
            </div>
          )}

          {noteType === "ticket" && (
            <div>
              <label className="block text-[11px] font-bold text-[#37473b] mb-1">
                Status do Chamado
              </label>
              <input
                type="text"
                value={statusInput}
                onChange={(e) => setStatusInput(e.target.value)}
                placeholder="Desenvolvimento, Hom, Prod..."
                className="w-full h-9 px-3 rounded-xl border border-[#cfd8d2] text-xs"
              />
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

          <div>
            <label className="block text-[11px] font-bold text-[#37473b] mb-1">
              Tags (separadas por vírgula)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="nextjs, arquitetura, estudo"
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
              <span>{submitting ? "Criando..." : "Criar Nota"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
