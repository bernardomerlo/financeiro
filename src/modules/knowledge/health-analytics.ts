/**
 * Knowledge Base Health & Personal CRM Analytics (RN-32).
 * 100% pure deterministic TypeScript — zero DB or React dependencies.
 */

import { diffCalendarDays } from "@/core/bi/period";
import type { NoteProperties, NoteType } from "./types";

export interface HealthNoteInput {
  id: string;
  slug: string;
  title: string;
  category: string;
  folderPath: string;
  noteType: NoteType;
  properties: NoteProperties;
  contentMarkdown: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HealthEntityLinkInput {
  sourceType: string;
  sourceId: string;
  targetSlug: string;
}

export interface HealthAssetInput {
  id: string;
  filename: string;
  sizeBytes: number;
}

export type ContactStalenessLevel = "ok" | "warning" | "critical";

export interface ContactHealthItem {
  id: string;
  slug: string;
  title: string;
  isCritical: boolean;
  linkedSystemsOrProjects: string[];
  lastContact: string | null;
  daysSinceContact: number | null;
  status: ContactStalenessLevel;
  statusLabel: string;
}

export interface OpenCheckboxNoteItem {
  noteId: string;
  slug: string;
  title: string;
  category: string;
  openCount: number;
  samples: string[];
}

export interface OrphanNoteItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  noteType: NoteType;
  ageDays: number;
  updatedAt: string;
}

export interface BrokenLinkItem {
  sourceType: string;
  sourceId: string;
  targetSlug: string;
}

export interface OrphanAssetItem {
  id: string;
  filename: string;
  sizeBytes: number;
}

export interface KnowledgeHealthReport {
  todayIso: string;
  totalActiveNotes: number;
  healthScore: number; // 0..100
  contacts: {
    total: number;
    criticalTotal: number;
    warningCount: number;
    criticalCount: number;
    items: ContactHealthItem[];
  };
  checkboxes: {
    totalOpen: number;
    notesWithOpenCount: number;
    items: OpenCheckboxNoteItem[];
  };
  orphans: {
    total: number;
    items: OrphanNoteItem[];
  };
  brokenLinks: {
    total: number;
    items: BrokenLinkItem[];
  };
  orphanAssets: {
    total: number;
    totalBytes: number;
    items: OrphanAssetItem[];
  };
  staleNotesCount: number; // > 90d without update
  byType: Array<{ noteType: NoteType; count: number }>;
}

/**
 * Strips fenced code blocks (```...``` or ~~~...~~~) and extracts unchecked
 * markdown checkboxes `- [ ]` / `* [ ]` / `+ [ ]` (RN-32).
 */
export function extractOpenCheckboxesFromMarkdown(markdown: string): string[] {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const items: string[] = [];
  let inFence = false;
  let fenceMarker = "";

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inFence = false;
        fenceMarker = "";
      }
      continue;
    }
    if (inFence) continue;

    // Ignore 4-space indented code lines unless it's clearly a nested list item
    const checkboxMatch = /^\s*[-*+]\s+\[\s\]\s+(.+)$/.exec(rawLine);
    if (checkboxMatch) {
      const text = checkboxMatch[1].trim();
      if (text) items.push(text);
    }
  }
  return items;
}

function hasTypedStructuralRef(props: NoteProperties): boolean {
  return (
    (Array.isArray(props.systemRef) && props.systemRef.length > 0) ||
    (Array.isArray(props.stack) && props.stack.length > 0) ||
    (Array.isArray(props.stakeholders) && props.stakeholders.length > 0) ||
    (Array.isArray(props.professors) && props.professors.length > 0) ||
    (Array.isArray(props.child) && props.child.length > 0) ||
    Boolean(props.canvasRef)
  );
}

function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (iso) return iso[1];
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

export function computeKnowledgeHealthReport(input: {
  todayIso: string;
  notes: HealthNoteInput[];
  entityLinks: HealthEntityLinkInput[];
  assets: HealthAssetInput[];
}): KnowledgeHealthReport {
  const { todayIso, entityLinks, assets } = input;
  const activeNotes = input.notes.filter((n) => !n.isArchived);
  const activeSlugSet = new Set(activeNotes.map((n) => n.slug.toLowerCase()));

  // 1) Identify critical stakeholders from active systems & projects (RN-32)
  const criticalMap = new Map<string, Set<string>>(); // slug or lower title -> set of system/project titles
  for (const n of activeNotes) {
    if (n.noteType !== "system" && n.noteType !== "project" && n.noteType !== "kanban") {
      continue;
    }
    const statusLower = (n.properties.status ?? "").toLowerCase();
    if (
      statusLower === "done" ||
      statusLower === "concluido" ||
      statusLower === "concluído" ||
      statusLower === "arquivado" ||
      statusLower === "inativo"
    ) {
      continue;
    }
    for (const ref of n.properties.stakeholders ?? []) {
      const slugKey = ref.slug?.trim().toLowerCase();
      const labelKey = ref.label?.trim().toLowerCase();
      if (slugKey) {
        const s = criticalMap.get(slugKey) ?? new Set<string>();
        s.add(n.title);
        criticalMap.set(slugKey, s);
      }
      if (labelKey) {
        const s = criticalMap.get(labelKey) ?? new Set<string>();
        s.add(n.title);
        criticalMap.set(labelKey, s);
      }
    }
  }

  // 2) Structural links index + broken links audit
  const structurallyLinked = new Set<string>();
  const brokenLinks: BrokenLinkItem[] = [];

  for (const l of entityLinks) {
    structurallyLinked.add(l.sourceId);
    const targetLower = l.targetSlug.trim().toLowerCase();
    structurallyLinked.add(targetLower);
    const isDateSlug = /^\d{4}-\d{2}-\d{2}$/.test(targetLower);
    if (!isDateSlug && !activeSlugSet.has(targetLower)) {
      brokenLinks.push({
        sourceType: l.sourceType,
        sourceId: l.sourceId,
        targetSlug: l.targetSlug,
      });
    }
  }

  // 3) Evaluate Contacts, Open Checkboxes, Orphans, Staleness, and Type Breakdown
  const contactItems: ContactHealthItem[] = [];
  const checkboxItems: OpenCheckboxNoteItem[] = [];
  const orphanItems: OrphanNoteItem[] = [];
  const typeCounts = new Map<NoteType, number>();
  let totalOpenCheckboxes = 0;
  let staleNotesCount = 0;

  const allMarkdownChunks: string[] = [];

  for (const n of activeNotes) {
    allMarkdownChunks.push(n.contentMarkdown || "");
    typeCounts.set(n.noteType, (typeCounts.get(n.noteType) ?? 0) + 1);

    const updatedAge = diffCalendarDays(n.updatedAt.slice(0, 10), todayIso);
    if (updatedAge > 90) staleNotesCount += 1;

    // Contacts CRM (RN-32)
    if (n.noteType === "contact") {
      const linkedSet = new Set<string>([
        ...(criticalMap.get(n.slug.toLowerCase()) ?? []),
        ...(criticalMap.get(n.title.trim().toLowerCase()) ?? []),
      ]);
      const isCritical = linkedSet.size > 0;
      const lastContactIso = normalizeIsoDate(n.properties.lastContact);
      const daysSince = lastContactIso
        ? Math.max(0, diffCalendarDays(lastContactIso, todayIso))
        : null;

      let status: ContactStalenessLevel = "ok";
      let statusLabel = "Em dia";

      if (isCritical) {
        if (daysSince == null) {
          status = "warning";
          statusLabel = "Sem lastContact (crítico)";
        } else if (daysSince > 60) {
          status = "critical";
          statusLabel = `${daysSince}d sem contato (> 60d)`;
        } else if (daysSince > 30) {
          status = "warning";
          statusLabel = `${daysSince}d sem contato (> 30d)`;
        } else {
          statusLabel = `Há ${daysSince}d`;
        }
      } else {
        if (daysSince == null) {
          status = "ok";
          statusLabel = "Sem data registrada";
        } else if (daysSince > 90) {
          status = "critical";
          statusLabel = `${daysSince}d sem contato (> 90d)`;
        } else if (daysSince > 60) {
          status = "warning";
          statusLabel = `${daysSince}d sem contato (> 60d)`;
        } else {
          statusLabel = `Há ${daysSince}d`;
        }
      }

      contactItems.push({
        id: n.id,
        slug: n.slug,
        title: n.title,
        isCritical,
        linkedSystemsOrProjects: Array.from(linkedSet),
        lastContact: lastContactIso,
        daysSinceContact: daysSince,
        status,
        statusLabel,
      });
    }

    // Open checkboxes radar (RN-32: ignores archived, kanban, and code blocks)
    if (n.noteType !== "kanban") {
      const openBoxes = extractOpenCheckboxesFromMarkdown(n.contentMarkdown);
      if (openBoxes.length > 0) {
        totalOpenCheckboxes += openBoxes.length;
        checkboxItems.push({
          noteId: n.id,
          slug: n.slug,
          title: n.title,
          category: n.category,
          openCount: openBoxes.length,
          samples: openBoxes.slice(0, 5),
        });
      }
    }

    // Orphan notes (RN-32: active, > 7d old, no structural link; loose #tag does NOT count)
    const createdAge = Math.max(
      0,
      diffCalendarDays(n.createdAt.slice(0, 10), todayIso)
    );
    const hasLink =
      hasTypedStructuralRef(n.properties) ||
      structurallyLinked.has(n.id) ||
      structurallyLinked.has(n.slug.toLowerCase()) ||
      structurallyLinked.has(n.title.trim().toLowerCase());

    if (createdAge > 7 && !hasLink) {
      orphanItems.push({
        id: n.id,
        slug: n.slug,
        title: n.title,
        category: n.category,
        noteType: n.noteType,
        ageDays: createdAge,
        updatedAt: n.updatedAt,
      });
    }
  }

  // 4) Orphan assets
  const joinedMarkdown = allMarkdownChunks.join("\n");
  const orphanAssets: OrphanAssetItem[] = [];
  let orphanAssetsBytes = 0;
  for (const a of assets) {
    if (!joinedMarkdown.includes(a.id)) {
      orphanAssets.push(a);
      orphanAssetsBytes += a.sizeBytes;
    }
  }

  // Sort lists by urgency
  const contactRank: Record<ContactStalenessLevel, number> = {
    critical: 0,
    warning: 1,
    ok: 2,
  };
  contactItems.sort(
    (a, b) =>
      contactRank[a.status] - contactRank[b.status] ||
      Number(b.isCritical) - Number(a.isCritical) ||
      (b.daysSinceContact ?? -1) - (a.daysSinceContact ?? -1)
  );
  checkboxItems.sort((a, b) => b.openCount - a.openCount);
  orphanItems.sort((a, b) => b.ageDays - a.ageDays);

  const contactsWarning = contactItems.filter((c) => c.status === "warning").length;
  const contactsCritical = contactItems.filter((c) => c.status === "critical").length;

  // Overall Knowledge Health score (0..100)
  let penalty = 0;
  penalty += Math.min(25, contactsCritical * 8 + contactsWarning * 3);
  penalty += Math.min(25, orphanItems.length > 10 ? 15 : orphanItems.length);
  penalty += Math.min(20, brokenLinks.length * 4);
  penalty += Math.min(15, orphanAssets.length * 3);
  penalty += Math.min(15, totalOpenCheckboxes > 20 ? 15 : Math.floor(totalOpenCheckboxes / 2));

  const byType = Array.from(typeCounts.entries())
    .map(([noteType, count]) => ({ noteType, count }))
    .sort((a, b) => b.count - a.count);

  return {
    todayIso,
    totalActiveNotes: activeNotes.length,
    healthScore: Math.max(0, 100 - penalty),
    contacts: {
      total: contactItems.length,
      criticalTotal: contactItems.filter((c) => c.isCritical).length,
      warningCount: contactsWarning,
      criticalCount: contactsCritical,
      items: contactItems,
    },
    checkboxes: {
      totalOpen: totalOpenCheckboxes,
      notesWithOpenCount: checkboxItems.length,
      items: checkboxItems,
    },
    orphans: {
      total: orphanItems.length,
      items: orphanItems,
    },
    brokenLinks: {
      total: brokenLinks.length,
      items: brokenLinks,
    },
    orphanAssets: {
      total: orphanAssets.length,
      totalBytes: orphanAssetsBytes,
      items: orphanAssets,
    },
    staleNotesCount,
    byType,
  };
}
