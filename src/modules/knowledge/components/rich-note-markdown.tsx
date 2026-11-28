"use client";

import React from "react";
import { NavLink } from "@/core/components/nav-link";

function renderInlineRichText(text: string): React.ReactNode[] {
  // Split by markdown links [label](href), bare https URLs, **bold**, and `code`
  const tokenRegex =
    /(\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+|\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith("[") && part.includes("](") && part.endsWith(")")) {
      const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m) {
        const label = m[1];
        const href = m[2];
        if (href.startsWith("/")) {
          return (
            <NavLink
              key={idx}
              href={href}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] inline"
              className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] font-semibold hover:underline"
            >
              <span>{label}</span>
            </NavLink>
          );
        }
        return (
          <a
            key={idx}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#0369a1] underline hover:text-[#0284c7] break-all"
          >
            {label}
          </a>
        );
      }
    }

    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#0369a1] underline hover:text-[#0284c7] break-all"
        >
          {part}
        </a>
      );
    }

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#141f17]">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-[#eff3f0] border border-[#d5ded8] font-mono text-[11px] text-[#141f17]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function RichNoteMarkdown({
  content,
  emptyText = "Nota vazia — clique em Editar para escrever.",
}: {
  content: string;
  emptyText?: string;
}) {
  if (!content.trim()) {
    return <p className="text-xs italic text-[#526657]">{emptyText}</p>;
  }

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced code blocks (including ```chess, ```sql, ```python, etc.)
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim().toLowerCase();
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && !lines[j].trim().startsWith("```")) {
        codeLines.push(lines[j]);
        j++;
      }
      i = j;

      blocks.push(
        <div
          key={`code_${i}`}
          className="my-2 rounded-xl border border-[#cfd8d2] bg-[#141f17] text-[#e8f0ea] overflow-hidden"
        >
          {lang && (
            <div className="px-3 py-1 bg-[#1f2e24] border-b border-[#2c4032] text-[10px] font-bold uppercase tracking-wider text-[#9ad69f]">
              {lang === "chess" ? "♟️ Xadrez / PGN" : lang}
            </div>
          )}
          <pre className="p-3 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {codeLines.join("\n")}
          </pre>
        </div>
      );
      continue;
    }

    // Display math $$...$$
    if (trimmed === "$$") {
      const mathLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== "$$") {
        mathLines.push(lines[j]);
        j++;
      }
      i = j;
      blocks.push(
        <div
          key={`math_${i}`}
          className="my-2 px-3 py-2.5 rounded-lg border border-[#d5ded8] bg-[#f8faf8] font-mono text-xs text-[#141f17] overflow-x-auto text-center"
        >
          {mathLines.join(" ").replace(/\\:/g, " ").trim()}
        </div>
      );
      continue;
    }

    if (!trimmed) {
      blocks.push(<div key={`sp_${i}`} className="h-1.5" />);
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr_${i}`} className="my-2 border-[#d8e0da]" />);
      continue;
    }

    // Embedded markdown image ![alt|width](/uploads/knowledge/...)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const altParts = imgMatch[1].split("|");
      const alt = altParts[0] || "Imagem da nota";
      const explicitW = altParts[1] && /^\d+$/.test(altParts[1].trim())
        ? Number(altParts[1].trim())
        : null;

      blocks.push(
        <div key={`img_${i}`} className="my-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgMatch[2]}
            alt={alt}
            style={explicitW ? { maxWidth: `${explicitW}px` } : undefined}
            className="max-w-full rounded-xl border border-[#cfd8d2] bg-white shadow-2xs"
            loading="lazy"
          />
        </div>
      );
      continue;
    }

    // Callouts: > [!important] or normal blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines = [trimmed.replace(/^>\s?/, "")];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith(">")) {
        i++;
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
      }
      const first = quoteLines[0] ?? "";
      const calloutM = first.match(/^\[!(important|warning|note|tip)\]/i);
      const isWarning = calloutM && /important|warning/i.test(calloutM[1]);
      const bodyLines = calloutM ? quoteLines.slice(1) : quoteLines;
      blocks.push(
        <div
          key={`qt_${i}`}
          className={`my-2 p-2.5 rounded-lg border-l-4 text-xs space-y-1 ${
            isWarning
              ? "bg-[#fff3cd]/60 border-[#d97706] text-[#5c4300]"
              : "bg-[#e8f5e9]/60 border-[#2d6a3e] text-[#141f17]"
          }`}
        >
          {calloutM && (
            <div className="text-[10px] font-extrabold uppercase tracking-wider">
              {calloutM[1]}
            </div>
          )}
          {bodyLines.map((ql, idx) => (
            <p key={idx}>{renderInlineRichText(ql)}</p>
          ))}
        </div>
      );
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const lvl = headingMatch[1].length;
      blocks.push(
        <div
          key={`h_${i}`}
          className={`font-extrabold text-[#141f17] pt-2 ${
            lvl === 1 ? "text-base" : lvl === 2 ? "text-sm" : "text-xs"
          }`}
        >
          {renderInlineRichText(headingMatch[2])}
        </div>
      );
      continue;
    }

    const taskMatch = line.match(/^(\s*)-\s+\[([ xX])\]\s*(.*)$/);
    if (taskMatch) {
      const indent = Math.min(36, Math.floor(taskMatch[1].length / 2) * 14);
      const done = taskMatch[2].toLowerCase() === "x";
      blocks.push(
        <div
          key={`tsk_${i}`}
          style={{ paddingLeft: `${indent}px` }}
          className="flex items-start gap-2 text-xs"
        >
          <span
            className={`mt-0.5 inline-flex items-center justify-center w-3.5 h-3.5 rounded border text-[10px] shrink-0 ${
              done
                ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                : "bg-white border-[#8fa395]"
            }`}
          >
            {done ? "✓" : ""}
          </span>
          <span className={done ? "line-through text-[#526657]" : ""}>
            {renderInlineRichText(taskMatch[3])}
          </span>
        </div>
      );
      continue;
    }

    const bulletMatch = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (bulletMatch) {
      const indent = Math.min(36, Math.floor(bulletMatch[1].length / 2) * 14);
      blocks.push(
        <div
          key={`bl_${i}`}
          style={{ paddingLeft: `${indent}px` }}
          className="flex items-start gap-1.5 text-xs"
        >
          <span className="text-[#2d6a3e] font-bold mt-0.5">•</span>
          <span className="flex-1">{renderInlineRichText(bulletMatch[2])}</span>
        </div>
      );
      continue;
    }

    blocks.push(
      <p key={`p_${i}`} className="text-xs text-[#141f17] leading-relaxed">
        {renderInlineRichText(line)}
      </p>
    );
  }

  return <div className="space-y-1">{blocks}</div>;
}
