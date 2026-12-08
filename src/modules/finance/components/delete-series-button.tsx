"use client";

import React, { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatBRL } from "@/lib/format";
import { executeRecurringDeleteTarget } from "../execute-recurring-delete";
import type { RecurringDeleteTarget } from "../recurring-delete-utils";

interface DeleteSeriesButtonProps {
  target: RecurringDeleteTarget;
  compact?: boolean;
  disabled?: boolean;
  onDone?: () => void;
}

export function DeleteSeriesButton({
  target,
  compact = false,
  disabled = false,
  onDone,
}: DeleteSeriesButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const buttonText =
    target.kind === "recurring_rule"
      ? "Excluir fixa (todas)"
      : `Excluir todas (${target.count}x)`;

  const confirmText =
    target.kind === "recurring_rule"
      ? "Excluir de todos os meses?"
      : `Excluir ${target.count}x (${formatBRL(target.totalAmount)})?`;

  async function handleConfirm() {
    setIsDeleting(true);
    try {
      const res = await executeRecurringDeleteTarget(target);
      toast.success(res.message);
      setConfirming(false);
      onDone?.();
    } catch (err) {
      console.error(err);
      toast.error("Erro ao excluir série de transações.");
    } finally {
      setIsDeleting(false);
    }
  }

  if (confirming) {
    return (
      <div className="inline-flex items-center gap-1 bg-danger-soft border border-danger-border rounded-md px-1.5 py-0.5 text-[10px]">
        <span className="font-bold text-danger whitespace-nowrap">
          {confirmText}
        </span>
        <button
          type="button"
          disabled={isDeleting || disabled}
          onClick={handleConfirm}
          className="h-6 px-2 rounded bg-[#9e1c1c] hover:bg-[#7f1515] text-white font-bold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1 shrink-0"
        >
          {isDeleting && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
          <span>Confirmar</span>
        </button>
        <button
          type="button"
          disabled={isDeleting}
          onClick={() => setConfirming(false)}
          className="h-6 px-1.5 rounded border border-border bg-surface hover:bg-surface-raised text-content-muted font-semibold cursor-pointer shrink-0"
        >
          Não
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled || isDeleting}
      onClick={() => setConfirming(true)}
      className={`${
        compact ? "h-7 px-2 text-[10.5px]" : "h-7 px-2 text-[11px]"
      } rounded-md border border-[#e57373] bg-surface hover:bg-danger-soft text-danger font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50`}
      title={`Excluir todas as ocorrências (${target.summaryLabel})`}
    >
      <Trash2 className="w-3 h-3 shrink-0" />
      <span>{buttonText}</span>
    </button>
  );
}
