"use client";

import React, { useState, useEffect, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Trash2,
  Plus,
  Check,
  RotateCcw,
  Ban,
  CheckCircle,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import {
  MODAL_BACKDROP_TRANSITION,
  SPRING_SHEET,
} from "@/core/components/motion-primitives";
import { useCashflowStore } from "@/store/use-cashflow-store";
import type { ComputedDayRow, DayLineItem } from "@/lib/cashflow-engine";
import { formatBRL, formatFullDate } from "@/lib/format";
import {
  createRealTransactionAction,
  deleteTransactionAction,
  updateTransactionAction,
  upsertDailyOverrideAction,
  removeDailyOverrideAction,
  setRecurringOccurrenceStatusAction,
  fetchInitialCashflowData,
} from "@/app/actions";
import { resolveRecurringDeleteTarget } from "../recurring-delete-utils";
import { DeleteSeriesButton } from "./delete-series-button";

interface DayDetailDrawerProps {
  dayRow: ComputedDayRow | null;
  onClose: () => void;
}

export function DayDetailDrawer({ dayRow, onClose }: DayDetailDrawerProps) {
  const {
    selectedColumnForDetail,
    dbTransactions,
    stagedTransactions,
    stagedDeletedTxIds,
    stageDeleteTransaction,
    hydrateFromServer,
  } = useCashflowStore();

  const allActiveTransactions = useMemo(() => {
    const deletedSet = new Set(stagedDeletedTxIds);
    return [
      ...dbTransactions.filter((t) => !deletedSet.has(t.id)),
      ...stagedTransactions,
    ];
  }, [dbTransactions, stagedTransactions, stagedDeletedTxIds]);

  const [dailyInput, setDailyInput] = useState("");
  const [newType, setNewType] = useState<"expense_fixed" | "income">("expense_fixed");
  const [newAmountStr, setNewAmountStr] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemAmount, setEditingItemAmount] = useState("");
  const [editingItemDesc, setEditingItemDesc] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (dayRow) {
      setDailyInput(String(dayRow.dailyAmount).replace(".", ","));
      setNewType(selectedColumnForDetail === "income" ? "income" : "expense_fixed");
      setNewAmountStr("");
      setNewDesc("");
      setEditingItemId(null);
    }
  }, [dayRow, selectedColumnForDetail]);

  const parsedDaily = (() => {
    const cleaned = dailyInput.replace(/[^\d,.-]/g, "").replace(",", ".");
    const val = parseFloat(cleaned);
    return isNaN(val) || val < 0 ? 0 : val;
  })();

  const parsedNewAmount = (() => {
    const cleaned = newAmountStr.replace(/[^\d,.-]/g, "").replace(",", ".");
    const val = parseFloat(cleaned);
    return isNaN(val) || val < 0 ? 0 : val;
  })();

  async function handleSaveDailyToDb(currentDay: ComputedDayRow, amountToSave: number) {
    setIsBusy(true);
    try {
      await upsertDailyOverrideAction(currentDay.date, amountToSave);
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      setDailyInput(String(amountToSave).replace(".", ","));
      toast.success(`Diário atualizado: ${formatBRL(amountToSave)}`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao salvar diário.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleResetDailyToDefault(currentDay: ComputedDayRow) {
    setIsBusy(true);
    try {
      await removeDailyOverrideAction(currentDay.date);
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      setDailyInput(String(currentDay.dailyTarget).replace(".", ","));
      toast.info("Meta padrão restaurada.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao restaurar.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAddMovement(currentDay: ComputedDayRow) {
    if (parsedNewAmount <= 0) {
      toast.error("Informe um valor válido.");
      return;
    }

    setIsBusy(true);
    try {
      await createRealTransactionAction({
        date: currentDay.date,
        type: newType,
        amount: parsedNewAmount,
        description: newDesc.trim() || undefined,
        paymentMethod: "cash",
        installments: 1,
        isSimulation: false,
      });
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      toast.success(
        `${newType === "income" ? "Entrada" : "Saída"} adicionada: ${formatBRL(
          parsedNewAmount
        )}`
      );
      setNewAmountStr("");
      setNewDesc("");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao salvar.");
    } finally {
      setIsBusy(false);
    }
  }

  function startEditingItem(item: DayLineItem) {
    if (item.source !== "transaction") return;
    setEditingItemId(item.id);
    setEditingItemAmount(String(item.amount).replace(".", ","));
    setEditingItemDesc(
      item.title === "Saída" || item.title === "Entrada" ? "" : item.title
    );
  }

  async function handleSaveEditedItem(item: DayLineItem) {
    const cleaned = editingItemAmount.replace(/[^\d,.-]/g, "").replace(",", ".");
    const val = parseFloat(cleaned);
    if (isNaN(val) || val <= 0) {
      toast.error("Valor inválido.");
      return;
    }

    setIsBusy(true);
    try {
      await updateTransactionAction({
        id: item.id,
        amount: val,
        description: editingItemDesc.trim() || null,
      });
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      setEditingItemId(null);
      toast.success("Transação atualizada.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao atualizar.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteItem(itemId: string, isInMemory?: boolean) {
    if (isInMemory || itemId.startsWith("sim_")) {
      stageDeleteTransaction(itemId);
      toast.info("Simulação removida.");
      return;
    }
    setIsBusy(true);
    try {
      await deleteTransactionAction(itemId);
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      toast.success("Transação excluída.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao excluir.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleToggleRecurringStatus(
    ruleId: string,
    yearMonth: string,
    status: "confirmed" | "skipped"
  ) {
    setIsBusy(true);
    try {
      await setRecurringOccurrenceStatusAction({
        ruleId,
        yearMonth,
        status,
      });
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      toast.success(status === "skipped" ? "Fixo ignorado." : "Fixo confirmado.");
    } catch (err) {
      console.error(err);
      toast.error("Erro.");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {dayRow && (
        <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center p-0 lg:p-3">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MODAL_BACKDROP_TRANSITION}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={SPRING_SHEET}
            className="relative w-full lg:max-w-md bg-surface rounded-t-2xl lg:rounded-xl shadow-2xl border-t lg:border border-border overflow-hidden z-10 pb-safe"
            role="dialog"
            aria-modal="true"
            aria-label={`Dia ${formatFullDate(dayRow.date)}`}
          >
            {/* Mobile Sheet Handle */}
            <div className="flex lg:hidden justify-center pt-2 pb-1 bg-surface-raised">
              <span className="w-10 h-1 rounded-full bg-[#b9c7bd]" />
            </div>

            {/* Header: Date & Day Balance */}
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 bg-surface-raised">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <h3 className="text-sm font-bold text-content">
                  Dia {formatFullDate(dayRow.date)}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 ${dayRow.liquidity.bgClass}`}
                >
                  Saldo: {formatBRL(dayRow.projectedBalance)}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-lg hover:bg-surface text-content-muted flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Unified Single-View Body: 1. Diário + 2. All Transactions + 3. Quick Add */}
            <div className="p-4 space-y-4 max-h-[80dvh] overflow-y-auto thin-scroll">
              {/* 1. GASTO DIÁRIO DO DIA */}
              <div className="p-3 rounded-xl bg-surface-soft border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content">
                    Gasto Diário (R$)
                  </span>
                  {dayRow.isDailyOverridden && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleResetDailyToDefault(dayRow)}
                      className="text-[11px] text-brand font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Voltar meta ({formatBRL(dayRow.dailyTarget)})</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={dailyInput}
                    onChange={(e) => setDailyInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveDailyToDb(dayRow, parsedDaily);
                      }
                    }}
                    className="flex-1 min-w-0 w-full h-10 px-3 rounded-lg border border-border bg-surface text-right text-base font-bold text-content focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSaveDailyToDb(dayRow, parsedDaily)}
                    className="h-10 px-3.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Salvar</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSaveDailyToDb(dayRow, 0)}
                    className="h-10 px-3 rounded-lg border border-danger-border bg-danger-soft hover:bg-danger-soft text-danger text-xs font-bold cursor-pointer shrink-0"
                  >
                    Zerar
                  </button>
                </div>
              </div>

              {/* 2. TODAS AS TRANSAÇÕES DO DIA (SAÍDAS E ENTRADAS) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content">
                    Transações do Dia ({dayRow.items.length})
                  </span>
                </div>

                {dayRow.items.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-border text-center text-xs text-content-muted">
                    Nenhuma Saída ou Entrada neste dia.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {dayRow.items.map((item) => {
                      const isIncome = item.type === "income";
                      const seriesTarget = resolveRecurringDeleteTarget(
                        item,
                        allActiveTransactions
                      );
                      return (
                        <div
                          key={item.id}
                          className={`p-2.5 rounded-xl border ${
                            item.source === "simulation"
                              ? "bg-warning-soft border-warning-border"
                              : "bg-surface border-border"
                          }`}
                        >
                          {editingItemId === item.id ? (
                            <div className="space-y-2">
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  autoFocus
                                  value={editingItemAmount}
                                  onChange={(e) =>
                                    setEditingItemAmount(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleSaveEditedItem(item);
                                    }
                                  }}
                                  placeholder="Valor (R$)"
                                  className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-brand bg-surface text-right text-sm font-bold"
                                />
                                <input
                                  type="text"
                                  value={editingItemDesc}
                                  onChange={(e) =>
                                    setEditingItemDesc(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleSaveEditedItem(item);
                                    }
                                  }}
                                  placeholder="Descrição"
                                  className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-border bg-surface text-xs"
                                />
                              </div>
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingItemId(null)}
                                  className="h-8 px-3 rounded-lg border border-border text-xs font-semibold text-content-muted cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSaveEditedItem(item)}
                                  className="h-8 px-3.5 rounded-lg bg-brand-bg text-white text-xs font-bold cursor-pointer"
                                >
                                  Salvar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase shrink-0 ${
                                        isIncome
                                          ? "bg-success-soft text-success"
                                          : "bg-danger-soft text-danger"
                                      }`}
                                    >
                                      {isIncome ? "Entrada" : "Saída"}
                                    </span>
                                    <span className="text-xs font-semibold text-content truncate">
                                      {item.title}
                                      {item.installmentLabel
                                        ? ` (${item.installmentLabel})`
                                        : ""}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-xs font-bold tabular-nums mr-1 ${
                                      isIncome
                                        ? "text-success"
                                        : "text-danger"
                                    }`}
                                  >
                                    {isIncome ? "+" : "-"} {formatBRL(item.amount)}
                                  </span>

                                  {item.source === "recurring" &&
                                  item.recurringRuleId &&
                                  item.yearMonth ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          handleToggleRecurringStatus(
                                            item.recurringRuleId!,
                                            item.yearMonth!,
                                            "confirmed"
                                          )
                                        }
                                        className="h-8 px-2 rounded-lg border border-success-border bg-success-soft text-success text-xs font-bold flex items-center gap-1 cursor-pointer"
                                        title="Confirmar fixo"
                                        aria-label="Confirmar fixo"
                                      >
                                        <CheckCircle className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          handleToggleRecurringStatus(
                                            item.recurringRuleId!,
                                            item.yearMonth!,
                                            "skipped"
                                          )
                                        }
                                        className="h-8 px-2 rounded-lg border border-danger-border bg-danger-soft text-danger text-xs font-bold flex items-center gap-1 cursor-pointer"
                                        title="Ignorar neste mês"
                                        aria-label="Ignorar neste mês"
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => startEditingItem(item)}
                                        className="h-8 px-2 sm:px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-content text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                        aria-label="Editar transação"
                                        title="Editar"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span className="hidden sm:inline">Editar</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          handleDeleteItem(
                                            item.id,
                                            item.isInMemory
                                          )
                                        }
                                        className="h-8 px-2 sm:px-2.5 rounded-lg border border-danger-border bg-danger-soft hover:bg-danger-soft text-danger text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                        aria-label="Excluir transação"
                                        title="Excluir apenas esta"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span className="hidden sm:inline">Excluir</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {seriesTarget && (
                                <div className="flex items-center justify-end pt-1 border-t border-border-soft">
                                  <DeleteSeriesButton
                                    target={seriesTarget}
                                    compact
                                    disabled={isBusy}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. ADICIONAR NOVA SAÍDA OU ENTRADA NESTE DIA */}
              <div className="pt-3 border-t border-border-soft space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content">
                    Adicionar neste dia
                  </span>
                  <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border">
                    <button
                      type="button"
                      onClick={() => setNewType("expense_fixed")}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        newType === "expense_fixed"
                          ? "bg-surface text-danger shadow-2xs"
                          : "text-content-muted"
                      }`}
                    >
                      Saída
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewType("income")}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        newType === "income"
                          ? "bg-surface text-success shadow-2xs"
                          : "text-content-muted"
                      }`}
                    >
                      Entrada
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Valor (R$)"
                    value={newAmountStr}
                    onChange={(e) => setNewAmountStr(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddMovement(dayRow);
                      }
                    }}
                    className="w-full sm:w-28 min-w-0 h-10 px-2.5 rounded-lg border border-border text-right text-sm font-bold text-content"
                  />
                  <input
                    type="text"
                    placeholder="Descrição (opcional)"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddMovement(dayRow);
                      }
                    }}
                    className="order-3 col-span-2 sm:order-none sm:col-span-1 sm:flex-1 w-full min-w-0 h-10 px-2.5 rounded-lg border border-border text-xs text-content"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAddMovement(dayRow)}
                    className="h-10 px-3.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Lançar</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
