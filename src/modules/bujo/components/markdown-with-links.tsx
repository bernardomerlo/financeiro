"use client";

import React from "react";
import Link from "next/link";
import { useBujoNavigation } from "./bujo-navigation-context";

interface MarkdownWithLinksProps {
  content: string;
  emptyText?: string;
}

function DateWikilink({ target, label }: { target: string; label: string }) {
  const nav = useBujoNavigation();

  return (
    <Link
      href={`/bujo/${target}`}
      onClick={(e) => {
        if (nav?.navigateToDay(target)) {
          e.preventDefault();
        }
      }}
      className="inline-flex items-center max-w-full break-words px-1.5 py-0.2 rounded bg-success-soft border border-success-border text-success font-semibold hover:underline"
    >
      📅 {label}
    </Link>
  );
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  // Split by [[wikilink]], [label](url), bare https://... URLs, **bold**, and `code`
  const tokenRegex =
    /(!?\[\[[^\]]+\]\]|\[[^\]]+\]\(https?:\/\/[^)]+\)|https?:\/\/[^\s)]+|\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    // Image embed ![[...]]
    if (part.startsWith("![[") && part.endsWith("]]")) {
      const inner = part.slice(3, -2).trim();
      return (
        <span
          key={idx}
          className="inline-flex items-center max-w-full break-words px-1.5 py-0.5 rounded bg-surface-raised border border-border text-[11px] font-mono text-content-muted"
        >
          📎 {inner}
        </span>
      );
    }

    // [[Wikilink]]
    if (part.startsWith("[[") && part.endsWith("]]")) {
      const raw = part.slice(2, -2).trim();
      const [targetAndSection, alias] = raw.split("|");
      const target = (targetAndSection || raw).split("#")[0].trim();
      const label = (alias || targetAndSection || raw).trim();
      const isDate = /^\d{4}-\d{2}-\d{2}$/.test(target);

      if (isDate) {
        return <DateWikilink key={idx} target={target} label={label} />;
      }

      return (
        <span
          key={idx}
          className="inline-flex items-center max-w-full break-words px-1.5 py-0.2 rounded bg-surface-raised border border-border text-brand font-semibold"
          title={`Referência: ${target}`}
        >
          {label}
        </span>
      );
    }

    // Markdown link [label](url)
    if (part.startsWith("[") && part.includes("](") && part.endsWith(")")) {
      const match = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (match) {
        return (
          <a
            key={idx}
            href={match[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-info underline hover:text-info break-all"
          >
            {match[1]}
          </a>
        );
      }
    }

    // Bare URL
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-info underline hover:text-info break-all"
        >
          {part}
        </a>
      );
    }

    // **Bold**
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-content">
          {part.slice(2, -2)}
        </strong>
      );
    }

    // `Code`
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-surface-raised border border-border font-mono text-[11px] text-content break-all"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownWithLinks({
  content,
  emptyText = "Nenhum registro escrito.",
}: MarkdownWithLinksProps) {
  const trimmed = content.trim();
  if (!trimmed) {
    return (
      <p className="text-xs italic text-content-muted">{emptyText}</p>
    );
  }

  const lines = content.split(/\r?\n/);

  return (
    <div className="space-y-1 text-xs text-content leading-relaxed min-w-0 break-words">
      {lines.map((line, i) => {
        const lineTrim = line.trim();
        if (!lineTrim) {
          return <div key={i} className="h-1.5" />;
        }

        const headingMatch = lineTrim.match(/^(#{1,4})\s+(.*)$/);
        if (headingMatch) {
          const level = headingMatch[1].length;
          return (
            <div
              key={i}
              className={`font-extrabold text-content pt-1 break-words ${
                level <= 2 ? "text-sm" : "text-xs"
              }`}
            >
              {renderInlineMarkdown(headingMatch[2])}
            </div>
          );
        }

        const taskMatch = line.match(/^(\s*)-\s+\[([ xX])\]\s*(.*)$/);
        if (taskMatch) {
          const indentPx = Math.min(36, Math.floor(taskMatch[1].length / 2) * 14);
          const done = taskMatch[2].toLowerCase() === "x";
          return (
            <div
              key={i}
              style={{ paddingLeft: `${indentPx}px` }}
              className="flex items-start gap-1.5 min-w-0"
            >
              <span
                className={`mt-0.5 inline-flex items-center justify-center w-3.5 h-3.5 rounded border text-[10px] shrink-0 ${
                  done
                    ? "bg-brand-bg border-brand text-white"
                    : "border-border bg-surface"
                }`}
              >
                {done ? "✓" : ""}
              </span>
              <span className={`min-w-0 break-words ${done ? "line-through text-content-muted" : ""}`}>
                {renderInlineMarkdown(taskMatch[3])}
              </span>
            </div>
          );
        }

        const bulletMatch = line.match(/^(\s*)[-*]\s+(.*)$/);
        if (bulletMatch) {
          const indentPx = Math.min(36, Math.floor(bulletMatch[1].length / 2) * 14);
          return (
            <div
              key={i}
              style={{ paddingLeft: `${indentPx}px` }}
              className="flex items-start gap-1.5 min-w-0"
            >
              <span className="text-brand font-bold mt-0.5 shrink-0">•</span>
              <span className="flex-1 min-w-0 break-words">{renderInlineMarkdown(bulletMatch[2])}</span>
            </div>
          );
        }

        return <p key={i} className="break-words">{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}
