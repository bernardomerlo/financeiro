"use client";

import React, { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  TrendingDown,
  TrendingUp,
  Wallet,
  Banknote,
  CreditCard,
  Check,
  Loader2,
  X,
  Trash2,
  Plus,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { EASE_FLUID, TabPill } from "@/core/components/motion-primitives";
import { useCashflowStore } from "@/store/use-cashflow-store";
import {
  calculateCreditCardInstallmentDates,
  classifyLiquidity,
  type CashflowSettings,
  type ComputedDayRow,
  type DailyOverrideRecord,
  type DayLineItem,
  type TransactionRecord,
} from "@/lib/cashflow-engine";
import {
  CATEGORIES,
  formatBRL,
  formatFullDate,
  formatShortDate,
} from "@/lib/format";
import {
  createRealTransactionAction,
  createTagAction,
  deleteTransactionAction,
  fetchInitialCashflowData,
  updateTransactionAction,
} from "@/app/actions";
import { resolveRecurringDeleteTarget } from "../recurring-delete-utils";
import { DeleteSeriesButton } from "./delete-series-button";

interface MobileQuickEntryProps {
  currentBalance: number;
  currentMonthEndBalance: number;
  simulationImpact: number;
  settings: CashflowSettings;
  allDaysMap: Record<string, ComputedDayRow>;
  transactions: TransactionRecord[];
  dailyOverrides: DailyOverrideRecord[];
}

export function MobileQuickEntry({
  currentBalance,
  currentMonthEndBalance,
  settings,
  allDaysMap,
  transactions,
}: MobileQuickEntryProps) {
  const {
    stageDeleteTransaction,
    updateStagedSimulation,
    hydrateFromServer,
    setLocalTags,
  } = useCashflowStore();

  const availableTags = useMemo(
    () =>
      settings.tags && settings.tags.length > 0
        ? settings.tags
        : [...CATEGORIES],
    [settings.tags]
  );

  const amountInputRef = useRef<HTMLInputElement>(null);
  const date = settings.referenceToday;

  const [txType, setTxType] = useState<
    "expense_daily" | "expense_fixed" | "income"
  >("expense_daily");
  const [amountStr, setAmountStr] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "credit_card">(
    "cash"
  );
  const [installments, setInstallments] = useState(1);
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Inline edit state for mobile transaction cards (RN-07)
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editType, setEditType] = useState<
    "expense_daily" | "expense_fixed" | "income"
  >("expense_daily");
  const [editAmountStr, setEditAmountStr] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [isCreatingTagNew, setIsCreatingTagNew] = useState(false);
  const [newTagInput, setNewTagInput] = useState("");
  const [isSavingTag, setIsSavingTag] = useState(false);

  async function handleQuickCreateTag(tagName: string) {
    const cleaned = tagName.trim();
    if (!cleaned) {
      toast.error("Informe o nome da tag.");
      return;
    }
    setIsSavingTag(true);
    try {
      const updated = await createTagAction(cleaned);
      setLocalTags(updated);
      setCategory(cleaned);
      setNewTagInput("");
      setIsCreatingTagNew(false);
      toast.success(`Tag "${cleaned}" cadastrada.`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao cadastrar tag.");
    } finally {
      setIsSavingTag(false);
    }
  }

  const parsedAmount = useMemo(() => {
    const cleaned = amountStr.replace(/[^\d,.-]/g, "").replace(",", ".");
    const val = parseFloat(cleaned);
    return isNaN(val) || val < 0 ? 0 : val;
  }, [amountStr]);

  const parsedEditAmount = useMemo(() => {
    const cleaned = editAmountStr.replace(/[^\d,.-]/g, "").replace(",", ".");
    const val = parseFloat(cleaned);
    return isNaN(val) || val < 0 ? 0 : val;
  }, [editAmountStr]);

  const hasAmountInput = amountStr.trim().length > 0;
  const selectedDayRow = allDaysMap[date] ?? null;

  const installmentDates = useMemo(() => {
    if (paymentMethod !== "credit_card" || txType !== "expense_fixed") {
      return [date];
    }
    return calculateCreditCardInstallmentDates(
      date,
      installments,
      settings.creditCardClosingDay,
      settings.creditCardDueDay
    );
  }, [
    paymentMethod,
    txType,
    date,
    installments,
    settings.creditCardClosingDay,
    settings.creditCardDueDay,
  ]);

  const todayLiquidity = classifyLiquidity(currentBalance);
  const endLiquidity = classifyLiquidity(currentMonthEndBalance);
  const selectedDayItems = selectedDayRow?.items ?? [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (parsedAmount <= 0) {
      toast.error("Informe um valor maior que zero.");
      amountInputRef.current?.focus();
      return;
    }

    const effectiveMethod =
      txType === "expense_fixed" ? paymentMethod : "cash";
    const effectiveInstallments =
      effectiveMethod === "credit_card" ? installments : 1;

    setIsSubmitting(true);
    try {
      await createRealTransactionAction({
        date,
        type: txType,
        amount: parsedAmount,
        description: description.trim() || undefined,
        category: category || undefined,
        paymentMethod: effectiveMethod,
        installments: effectiveInstallments,
        isSimulation: false,
      });
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      const label =
        txType === "income"
          ? "Entrada"
          : txType === "expense_daily"
          ? "Diário"
          : "Saída";
      toast.success(
        `${label} adicionado (${formatShortDate(date)}): ${formatBRL(
          parsedAmount
        )}`
      );
      setAmountStr("");
      setDescription("");
      setCategory("");
      setInstallments(1);
    } catch (err) {
      console.error(err);
      toast.error("Falha ao salvar.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function startInlineEdit(item: DayLineItem) {
    setEditingItemId(item.id);
    setEditType(item.type);
    setEditAmountStr(String(item.amount).replace(".", ","));
    const isDefaultLabel =
      item.title === "Saída" ||
      item.title === "Entrada" ||
      item.title === "Diário" ||
      item.title === item.category;
    setEditDescription(isDefaultLabel ? "" : item.title);
    setEditCategory(item.category || "");
  }

  async function handleSaveInlineEdit(item: DayLineItem) {
    if (parsedEditAmount <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }

    if (item.isInMemory || item.id.startsWith("sim_")) {
      updateStagedSimulation(item.id, {
        type: editType,
        amount: parsedEditAmount,
        description: editDescription.trim() || null,
        category: editCategory || null,
      });
      setEditingItemId(null);
      toast.success("Simulação atualizada.");
      return;
    }

    setIsSavingEdit(true);
    try {
      await updateTransactionAction({
        id: item.id,
        type: editType,
        amount: parsedEditAmount,
        description: editDescription.trim() || null,
        category: editCategory || null,
      });
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      setEditingItemId(null);
      toast.success("Transação atualizada.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao atualizar.");
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleDeleteDayItem(id: string, isInMemory?: boolean) {
    if (isInMemory || id.startsWith("sim_")) {
      stageDeleteTransaction(id);
      if (editingItemId === id) setEditingItemId(null);
      toast.info("Simulação removida.");
      return;
    }
    setDeletingId(id);
    try {
      await deleteTransactionAction(id);
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      if (editingItemId === id) setEditingItemId(null);
      toast.success("Transação excluída.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao excluir.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* 1. Ultra-compact Balance Bar */}
      <div className="bg-surface rounded-xl border border-border px-3 py-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] sm:text-xs tabular-nums">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: todayLiquidity.hex }}
          />
          <span className="text-content-muted">Hoje:</span>
          <span className="font-bold text-content">
            {formatBRL(currentBalance)}
          </span>
        </div>

        <span className="hidden min-[360px]:block w-px h-3.5 bg-[#d8e0da]" />

        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: endLiquidity.hex }}
          />
          <span className="text-content-muted">Fim Mês:</span>
          <span className="font-bold text-content">
            {formatBRL(currentMonthEndBalance)}
          </span>
        </div>
      </div>

      {/* 2. Minimalist Launch Card (Individual transactions with Valor, Descrição, Categoria - RN-03, RN-04, RN-05) */}
      <form
        onSubmit={handleSubmit}
        className="bg-surface rounded-xl border border-border p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-content">
            Adicionar transação • Hoje ({formatFullDate(date)})
          </span>
        </div>

        {/* Type Selector: Diário | Saída | Entrada */}
        <div className="grid grid-cols-3 gap-1 bg-surface-raised p-0.5 rounded-lg border border-border">
          {(
            [
              {
                id: "expense_daily",
                label: "Diário",
                icon: Wallet,
                color: "text-warning",
              },
              {
                id: "expense_fixed",
                label: "Saída",
                icon: TrendingDown,
                color: "text-danger",
              },
              {
                id: "income",
                label: "Entrada",
                icon: TrendingUp,
                color: "text-success",
              },
            ] as const
          ).map((tab) => {
            const active = txType === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTxType(tab.id)}
                className={`relative h-9 rounded-md text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  active ? tab.color : "text-content-muted"
                }`}
              >
                {active && (
                  <TabPill
                    layoutId="mobile-qe-kind-pill"
                    className="absolute inset-0 rounded-md bg-surface shadow-2xs"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Amount Input + Add Button */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex-1 min-w-0 flex items-center rounded-xl border border-border focus-within:border-brand bg-surface-soft focus-within:bg-surface px-3 h-12">
            <span className="text-sm font-bold text-content-muted mr-1.5 shrink-0">R$</span>
            <input
              ref={amountInputRef}
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="w-full min-w-0 bg-transparent text-xl font-bold text-content tabular-nums focus:outline-none"
            />
            {hasAmountInput && (
              <button
                type="button"
                onClick={() => setAmountStr("")}
                className="text-content-muted p-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="h-12 px-4 rounded-xl bg-brand-bg active:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>Adicionar</span>
          </button>
        </div>

        {/* Properties: Descrição & Categoria (Available for Diário, Saída, and Entrada - RN-05) */}
        <div className="space-y-2 pt-1">
          {txType === "expense_fixed" && (
            <div className="flex items-center gap-1.5">
              <div className="grid grid-cols-2 gap-1 bg-surface-raised p-0.5 rounded-lg border border-border flex-1">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod("cash");
                    setInstallments(1);
                  }}
                  className={`relative h-7 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    paymentMethod === "cash"
                      ? "text-white"
                      : "text-content-muted"
                  }`}
                >
                  {paymentMethod === "cash" && (
                    <TabPill
                      layoutId="mobile-qe-pay-pill"
                      className="absolute inset-0 rounded bg-brand-bg"
                    />
                  )}
                  <Banknote className="w-3 h-3 relative z-10" />
                  <span className="relative z-10">À Vista / Pix</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("credit_card")}
                  className={`relative h-7 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    paymentMethod === "credit_card"
                      ? "text-white"
                      : "text-content-muted"
                  }`}
                >
                  {paymentMethod === "credit_card" && (
                    <TabPill
                      layoutId="mobile-qe-pay-pill"
                      className="absolute inset-0 rounded bg-brand-bg"
                    />
                  )}
                  <CreditCard className="w-3 h-3 relative z-10" />
                  <span className="relative z-10">Cartão</span>
                </button>
              </div>

              {paymentMethod === "credit_card" && (
                <select
                  value={installments}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                  className="h-8 px-2 rounded-lg border border-border bg-surface text-xs font-bold"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <input
              type="text"
              placeholder="Descrição (opcional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-border text-xs text-content"
            />
            {isCreatingTagNew ? (
              <div className="flex items-center gap-1 min-w-0">
                <input
                  type="text"
                  autoFocus
                  placeholder="Nova tag..."
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleQuickCreateTag(newTagInput);
                    }
                  }}
                  className="flex-1 min-w-0 w-full h-9 px-2.5 rounded-lg border border-brand bg-surface text-xs text-content"
                />
                <button
                  type="button"
                  disabled={isSavingTag}
                  onClick={() => handleQuickCreateTag(newTagInput)}
                  className="h-9 px-2.5 rounded-lg bg-brand-bg text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => setIsCreatingTagNew(false)}
                  className="h-9 px-2 rounded-lg border border-border text-xs text-content-muted shrink-0 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 min-w-0">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="min-w-0 flex-1 h-9 px-2 rounded-lg border border-border bg-surface text-xs text-content"
                >
                  <option value="">Tag (opcional)</option>
                  {availableTags.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setIsCreatingTagNew(true)}
                  className="h-9 px-2.5 rounded-lg border border-border bg-surface-soft text-xs font-bold text-brand flex items-center gap-0.5 shrink-0 cursor-pointer"
                  title="Cadastrar nova tag"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tag</span>
                </button>
              </div>
            )}
          </div>

          {txType === "expense_fixed" && paymentMethod === "credit_card" && (
            <div className="text-[11px] text-brand font-semibold">
              1º vencimento no cartão: {formatFullDate(installmentDates[0])}
            </div>
          )}
        </div>
      </form>

      {/* 3. Transações do Dia com Edição Inline (RN-04, RN-07) */}
      <section className="bg-surface rounded-xl border border-border overflow-hidden">
        <div className="px-3 py-2 bg-surface-raised border-b border-border flex flex-wrap items-center justify-between gap-1">
          <span className="text-xs font-bold text-content">
            Transações em {formatFullDate(date)} ({selectedDayItems.length})
          </span>
          <span className="text-[11px] text-content-muted">
            Edição rápida no item
          </span>
        </div>

        {selectedDayItems.length === 0 ? (
          <div className="p-4 text-center text-xs text-content-muted">
            Nenhuma transação lançada hoje.
          </div>
        ) : (
          <div className="divide-y divide-[#e4ebe6]">
            {selectedDayItems.map((item) => {
              const isEditingThis = editingItemId === item.id;
              const seriesTarget = resolveRecurringDeleteTarget(
                item,
                transactions
              );
              const badgeStyle =
                item.type === "income"
                  ? "bg-success-soft text-success"
                  : item.type === "expense_daily"
                  ? "bg-warning-soft text-warning"
                  : "bg-danger-soft text-danger";
              const badgeLabel =
                item.type === "income"
                  ? "Entrada"
                  : item.type === "expense_daily"
                  ? "Diário"
                  : "Saída";

              return (
                <div key={item.id} className="overflow-hidden">
                  <AnimatePresence mode="wait" initial={false}>
                    {isEditingThis ? (
                      <motion.div
                        key={`edit-${item.id}`}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: EASE_FLUID }}
                        className="p-3 bg-success-soft border-l-4 border-l-[#2d6a3e] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-[11px] font-bold text-success flex items-center gap-1.5 min-w-0">
                            <span className="w-2 h-2 rounded-full bg-brand-bg animate-pulse shrink-0" />
                            <span className="truncate">Editando: {item.title}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="text-[11px] font-semibold text-content-muted shrink-0"
                          >
                            Cancelar
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1 bg-surface p-1 rounded-lg border border-border">
                          {(
                            [
                              { id: "expense_fixed", label: "Saída" },
                              { id: "expense_daily", label: "Diário" },
                              { id: "income", label: "Entrada" },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setEditType(opt.id)}
                              className={`py-1 rounded text-[11px] font-bold ${
                                editType === opt.id
                                  ? "bg-brand-bg text-white"
                                  : "text-content-muted"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            autoFocus
                            value={editAmountStr}
                            onChange={(e) => setEditAmountStr(e.target.value)}
                            placeholder="Valor (R$)"
                            className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-brand bg-surface text-right text-sm font-bold"
                          />
                          <input
                            type="text"
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            placeholder="Descrição"
                            className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-border bg-surface text-xs"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value)}
                            className="h-8 px-2 rounded-lg border border-border bg-surface text-xs flex-1 min-w-0"
                          >
                            <option value="">Sem tag</option>
                            {availableTags.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isSavingEdit}
                            onClick={() => handleSaveInlineEdit(item)}
                            className="h-8 px-3 rounded-lg bg-brand-bg text-white text-xs font-bold flex items-center gap-1 shrink-0"
                          >
                            {isSavingEdit ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Salvar</span>
                          </button>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={`view-${item.id}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.14, ease: EASE_FLUID }}
                        className="px-3 py-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase shrink-0 ${badgeStyle}`}
                              >
                                {badgeLabel}
                              </span>
                              <span className="text-xs font-semibold text-content truncate">
                                {item.title}
                                {item.installmentLabel
                                  ? ` (${item.installmentLabel})`
                                  : ""}
                              </span>
                            </div>
                            {(item.category || item.source === "recurring") && (
                              <div className="text-[11px] text-content-muted flex items-center gap-1.5 mt-0.5">
                                {item.category && <span>{item.category}</span>}
                                {item.source === "recurring" && <span>• Fixo</span>}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`text-xs font-bold tabular-nums ${
                                item.type === "income"
                                  ? "text-success"
                                  : "text-danger"
                              }`}
                            >
                              {item.type === "income" ? "+" : "-"}{" "}
                              {formatBRL(item.amount)}
                            </span>

                            {item.source !== "recurring" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startInlineEdit(item)}
                                  className="w-7 h-7 rounded-lg border border-border bg-surface-soft flex items-center justify-center text-content-muted cursor-pointer"
                                  aria-label="Editar transação"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  type="button"
                                  disabled={deletingId === item.id}
                                  onClick={() =>
                                    handleDeleteDayItem(item.id, item.isInMemory)
                                  }
                                  className="w-7 h-7 rounded-lg border border-danger-border bg-danger-soft flex items-center justify-center text-danger cursor-pointer"
                                  aria-label="Excluir transação"
                                >
                                  {deletingId === item.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {seriesTarget && (
                          <div className="flex items-center justify-end pt-1 border-t border-[#eef3ef]">
                            <DeleteSeriesButton
                              target={seriesTarget}
                              compact
                              onDone={() => {
                                if (editingItemId === item.id) setEditingItemId(null);
                              }}
                            />
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
