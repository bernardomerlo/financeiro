"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { NavLink } from "@/core/components/nav-link";
import { slugifySegment } from "@/modules/knowledge/knowledge-utils";

function renderInlineRichText(text: string): React.ReactNode[] {
  // Split by markdown links [label](href), stray [[wikilink]], bare https URLs, **bold**, and `code`
  const tokenRegex =
    /(\[[^\]]+\]\([^)]+\)|!?\[\[[^\]]+\]\]|https?:\/\/[^\s)]+|\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith("![[") && part.endsWith("]]")) {
      const inner = part.slice(3, -2).split("|")[0]?.trim() ?? "";
      if (/\.(png|jpe?g|gif|webp|svg)$/i.test(inner)) {
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={idx}
            src={`/uploads/knowledge/${encodeURIComponent(inner)}`}
            alt={inner}
            className="my-2 max-w-full rounded-xl border border-[#cfd8d2] bg-white shadow-2xs"
            loading="lazy"
          />
        );
      }
      return (
        <span
          key={idx}
          className="inline-flex items-center max-w-full break-words px-1.5 py-0.5 rounded bg-[#eff3f0] border border-[#d5ded8] text-[11px] text-[#526657]"
        >
          {inner}
        </span>
      );
    }

    if (part.startsWith("[[") && part.endsWith("]]")) {
      const raw = part.slice(2, -2).trim();
      const [targetAndSec, alias] = raw.split("|");
      const target = (targetAndSec || raw).split("#")[0].trim();
      const label = (alias || targetAndSec || raw).trim();
      const isDate = /^\d{4}-\d{2}-\d{2}$/.test(target);
      const href = isDate
        ? `/bujo/${target}`
        : `/notas?q=${encodeURIComponent(target || slugifySegment(raw))}`;

      return (
        <NavLink
          key={idx}
          href={href}
          spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] inline"
          className="inline-flex items-center gap-1 max-w-full break-words px-1.5 py-0.2 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] font-semibold hover:underline"
        >
          <span>{label}</span>
        </NavLink>
      );
    }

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
              className="inline-flex items-center gap-1 max-w-full break-words px-1.5 py-0.2 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] font-semibold hover:underline"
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
            onClick={(e) => e.stopPropagation()}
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
          onClick={(e) => e.stopPropagation()}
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
          className="px-1 py-0.5 rounded bg-[#eff3f0] border border-[#d5ded8] font-mono text-[11.5px] text-[#141f17] break-all"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function CopyableCodeBlock({
  lang,
  code,
}: {
  lang: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="my-2 rounded-xl border border-[#cfd8d2] bg-[#141f17] text-[#e8f0ea] overflow-hidden">
      <div className="px-3 py-1.5 bg-[#1f2e24] border-b border-[#2c4032] flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#9ad69f]">
          {lang === "chess" ? "♟️ Xadrez / PGN" : lang || "código"}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }}
          className="text-[10px] font-semibold text-[#c5d1c8] hover:text-white inline-flex items-center gap-1 cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Copiado" : "Copiar"}</span>
        </button>
      </div>
      <pre className="p-3 text-xs font-mono overflow-x-auto leading-relaxed">
        {code}
      </pre>
    </div>
  );
}

export function RichNoteMarkdown({
  content,
  emptyText = "Nota vazia — comece a escrever abaixo.",
  lineOffset = 0,
  onToggleCheckboxLine,
}: {
  content: string;
  emptyText?: string;
  lineOffset?: number;
  onToggleCheckboxLine?: (absoluteLineIdx: number, nextChecked: boolean) => void;
}) {
  if (!content.trim()) {
    return <p className="text-xs italic text-[#526657]">{emptyText}</p>;
  }

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced code blocks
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
        <CopyableCodeBlock
          key={`code_${i}`}
          lang={lang}
          code={codeLines.join("\n")}
        />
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

    // GFM Markdown Table
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseRow(trimmed);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith("|")) {
        rows.push(parseRow(lines[j]));
        j++;
      }
      i = j - 1;

      blocks.push(
        <div
          key={`tbl_${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-[#cfd8d2]"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f4f6f4] border-b border-[#d8e0da]">
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="px-3 py-2 font-extrabold text-[#141f17]"
                  >
                    {renderInlineRichText(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0] bg-white">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-1.5 text-[#37473b]">
                      {renderInlineRichText(row[ci] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (!trimmed) {
      blocks.push(<div key={`sp_${i}`} className="h-1.5" />);
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr_${i}`} className="my-2.5 border-[#d8e0da]" />);
      continue;
    }

    // Embedded markdown image ![alt|width](/url)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const altParts = imgMatch[1].split("|");
      const alt = altParts[0] || "Imagem da nota";
      const explicitW =
        altParts[1] && /^\d+$/.test(altParts[1].trim())
          ? Number(altParts[1].trim())
          : null;

      blocks.push(
        <div key={`img_${i}`} className="my-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgMatch[2]}
            alt={alt}
            style={
              explicitW
                ? { width: `${explicitW}px`, maxWidth: "100%" }
                : undefined
            }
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
      const calloutM = first.match(/^\[!(important|warning|note|tip|bug)\]/i);
      const isWarning = calloutM && /important|warning|bug/i.test(calloutM[1]);
      const bodyLines = calloutM ? quoteLines.slice(1) : quoteLines;
      blocks.push(
        <div
          key={`qt_${i}`}
          className={`my-2 p-3 rounded-xl border-l-4 text-xs sm:text-sm space-y-1 min-w-0 break-words ${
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
            <p key={idx} className="min-w-0 break-words">
              {renderInlineRichText(ql)}
            </p>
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
          className={`font-extrabold text-[#141f17] pt-2 min-w-0 break-words ${
            lvl === 1 ? "text-lg" : lvl === 2 ? "text-base" : "text-sm"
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
      const absLine = lineOffset + i;
      blocks.push(
        <div
          key={`tsk_${i}`}
          style={{ paddingLeft: `${indent}px` }}
          className="flex items-start gap-2 text-xs sm:text-sm py-0.5 min-w-0"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCheckboxLine?.(absLine, !done);
            }}
            className={`mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded border text-[10px] shrink-0 transition-colors ${
              onToggleCheckboxLine ? "cursor-pointer hover:border-[#2d6a3e]" : ""
            } ${
              done
                ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                : "bg-white border-[#8fa395]"
            }`}
          >
            {done ? "✓" : ""}
          </button>
          <span
            className={`min-w-0 flex-1 break-words ${
              done ? "line-through text-[#526657]" : "text-[#141f17]"
            }`}
          >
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
          className="flex items-start gap-2 text-xs sm:text-sm min-w-0"
        >
          <span className="text-[#2d6a3e] font-bold mt-0.5 shrink-0">•</span>
          <span className="flex-1 min-w-0 break-words text-[#141f17]">
            {renderInlineRichText(bulletMatch[2])}
          </span>
        </div>
      );
      continue;
    }

    blocks.push(
      <p
        key={`p_${i}`}
        className="text-xs sm:text-sm text-[#141f17] leading-relaxed min-w-0 break-words"
      >
        {renderInlineRichText(line)}
      </p>
    );
  }

  return <div className="space-y-1 min-w-0 break-words">{blocks}</div>;
}
