"use client";

import React, { useState, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  SlidersHorizontal,
  CalendarClock,
  Plus,
  Trash2,
  Check,
  Loader2,
  Tag,
} from "lucide-react";
import { toast } from "sonner";
import {
  MODAL_BACKDROP_TRANSITION,
  SPRING_SHEET,
} from "@/core/components/motion-primitives";
import { useCashflowStore } from "@/store/use-cashflow-store";
import {
  updateSettingsAction,
  upsertRecurringRuleAction,
  deleteRecurringRuleAction,
  deleteRecurringRulesBatchAction,
  fetchInitialCashflowData,
  createTagAction,
  deleteTagAction,
} from "@/app/actions";
import { CATEGORIES, formatBRL, formatFullDate } from "@/lib/format";

export function SettingsAndRecurringModals() {
  const {
    settings,
    recurringRules,
    isSettingsModalOpen,
    setSettingsModalOpen,
    isRecurringModalOpen,
    setRecurringModalOpen,
    hydrateFromServer,
    setLocalTags,
  } = useCashflowStore();

  const availableTags =
    settings.tags && settings.tags.length > 0 ? settings.tags : [...CATEGORIES];

  const [newTagInput, setNewTagInput] = useState("");
  const [isSavingTag, setIsSavingTag] = useState(false);

  async function handleAddTag() {
    const cleaned = newTagInput.trim();
    if (!cleaned) {
      toast.error("Informe o nome da tag.");
      return;
    }
    setIsSavingTag(true);
    try {
      const updated = await createTagAction(cleaned);
      setLocalTags(updated);
      setNewTagInput("");
      toast.success(`Tag "${cleaned}" cadastrada.`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao cadastrar tag.");
    } finally {
      setIsSavingTag(false);
    }
  }

  async function handleRemoveTag(tagToRemove: string) {
    setIsSavingTag(true);
    try {
      const updated = await deleteTagAction(tagToRemove);
      setLocalTags(updated);
      toast.info(`Tag "${tagToRemove}" removida.`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao remover tag.");
    } finally {
      setIsSavingTag(false);
    }
  }

  const [initialBalance, setInitialBalance] = useState(String(settings.initialBalance));
  const [initialBalanceDate, setInitialBalanceDate] = useState(settings.initialBalanceDate);
  const [dailyTarget, setDailyTarget] = useState(String(settings.dailySpendingTarget));
  const [closingDay, setClosingDay] = useState(String(settings.creditCardClosingDay));
  const [dueDay, setDueDay] = useState(String(settings.creditCardDueDay));
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [recTitle, setRecTitle] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recType, setRecType] = useState<"income" | "expense_fixed">("expense_fixed");
  const [recCategory, setRecCategory] = useState("Moradia");
  const [recDay, setRecDay] = useState("5");
  const [recEssentiality, setRecEssentiality] = useState<
    "essential" | "subscription" | "discretionary"
  >("essential");
  const [isSavingRec, setIsSavingRec] = useState(false);
  const [selectedRuleIds, setSelectedRuleIds] = useState<string[]>([]);
  const [confirmBulkDeleteRec, setConfirmBulkDeleteRec] = useState(false);

  useEffect(() => {
    setInitialBalance(String(settings.initialBalance));
    setInitialBalanceDate(settings.initialBalanceDate);
    setDailyTarget(String(settings.dailySpendingTarget));
    setClosingDay(String(settings.creditCardClosingDay));
    setDueDay(String(settings.creditCardDueDay));
  }, [settings, isSettingsModalOpen]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      await updateSettingsAction({
        initialBalance: parseFloat(initialBalance.replace(",", ".")) || 0,
        initialBalanceDate,
        dailySpendingTarget: parseFloat(dailyTarget.replace(",", ".")) || 50,
        creditCardClosingDay: Math.min(31, Math.max(1, parseInt(closingDay) || 20)),
        creditCardDueDay: Math.min(31, Math.max(1, parseInt(dueDay) || 27)),
      });
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      toast.success("Configurações salvas.");
      setSettingsModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao salvar.");
    } finally {
      setIsSavingSettings(false);
    }
  }

  async function handleAddRecurring(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(recAmount.replace(",", "."));
    if (!recTitle.trim() || isNaN(amt) || amt <= 0) {
      toast.error("Preencha descrição e valor.");
      return;
    }
    setIsSavingRec(true);
    try {
      await upsertRecurringRuleAction({
        title: recTitle.trim(),
        amount: amt,
        type: recType,
        category: recCategory,
        dayOfMonth: Math.min(31, Math.max(1, parseInt(recDay) || 1)),
        essentiality: recEssentiality,
      });
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      setRecTitle("");
      setRecAmount("");
      toast.success("Fixo salvo.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao salvar.");
    } finally {
      setIsSavingRec(false);
    }
  }

  async function handleDeleteRecurring(id: string) {
    setIsSavingRec(true);
    try {
      await deleteRecurringRuleAction(id, {
        deleteMaterializedTransactions: true,
      });
      setSelectedRuleIds((prev) => prev.filter((item) => item !== id));
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      toast.info("Conta fixa removida de todos os meses.");
    } catch (err) {
      console.error(err);
      toast.error("Erro.");
    } finally {
      setIsSavingRec(false);
    }
  }

  async function handleBulkDeleteRecurring(idsToDelete: string[]) {
    if (idsToDelete.length === 0) return;
    setIsSavingRec(true);
    try {
      const res = await deleteRecurringRulesBatchAction(idsToDelete, {
        deleteMaterializedTransactions: true,
      });
      setSelectedRuleIds([]);
      setConfirmBulkDeleteRec(false);
      const fresh = await fetchInitialCashflowData();
      hydrateFromServer(fresh);
      toast.success(
        `${res.deletedCount} conta(s) fixa(s) removida(s) de todos os meses.`
      );
    } catch (err) {
      console.error(err);
      toast.error("Erro ao excluir contas fixas.");
    } finally {
      setIsSavingRec(false);
    }
  }

  return (
    <>
      <AnimatePresence>
        {isSettingsModalOpen && (
          <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center p-0 lg:p-3">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={MODAL_BACKDROP_TRANSITION}
              className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
              onClick={() => setSettingsModalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={SPRING_SHEET}
              className="relative bg-surface w-full lg:max-w-md rounded-t-2xl lg:rounded-xl shadow-2xl border-t lg:border border-border overflow-hidden z-10 pb-safe"
              role="dialog"
              aria-modal="true"
              aria-label="Configurações"
            >
              <div className="flex lg:hidden justify-center pt-2 pb-1 bg-surface-raised">
                <span className="w-10 h-1 rounded-full bg-[#b9c7bd]" />
              </div>

              <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-surface-raised">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-brand" />
                  <h3 className="text-sm font-bold text-content">Configurações</h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-surface text-content-muted border border-border rounded">
                    Esc
                  </kbd>
                  <button
                    type="button"
                    onClick={() => setSettingsModalOpen(false)}
                    className="w-9 h-9 lg:w-auto lg:h-auto lg:p-1 rounded-lg lg:rounded hover:bg-surface text-content-muted flex items-center justify-center cursor-pointer"
                    aria-label="Fechar configurações"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveSettings} className="p-4 space-y-3.5 text-xs max-h-[80dvh] overflow-y-auto thin-scroll">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block font-semibold text-content-muted mb-1">
                      Saldo Inicial (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={initialBalance}
                      onChange={(e) => setInitialBalance(e.target.value)}
                      className="w-full min-w-0 h-11 lg:h-9 px-2.5 rounded-lg border border-border text-base lg:text-xs font-bold"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block font-semibold text-content-muted mb-1">
                      Data Base
                    </label>
                    <input
                      type="date"
                      required
                      value={initialBalanceDate}
                      onChange={(e) => setInitialBalanceDate(e.target.value)}
                      className="w-full min-w-0 h-11 lg:h-9 px-2.5 rounded-lg border border-border text-base lg:text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-content-muted mb-1">
                      Meta Diária (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={dailyTarget}
                      onChange={(e) => setDailyTarget(e.target.value)}
                      className="w-full h-11 lg:h-9 px-2.5 rounded-lg border border-border text-base lg:text-xs font-bold text-brand"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-content-muted mb-1">
                      Dia Atual (Automático)
                    </label>
                    <div className="w-full h-11 lg:h-9 px-2.5 rounded-lg border border-border bg-surface-raised flex items-center justify-between text-content font-semibold">
                      <span>{formatFullDate(settings.referenceToday)}</span>
                      <span className="text-[10px] font-bold text-brand bg-success-soft border border-success-border px-1.5 py-0.5 rounded">
                        Dinâmico
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-content-muted mb-1">
                      Fechamento Cartão (Dia)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      required
                      value={closingDay}
                      onChange={(e) => setClosingDay(e.target.value)}
                      className="w-full h-11 lg:h-9 px-2.5 rounded-lg border border-border text-base lg:text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-content-muted mb-1">
                      Vencimento Fatura (Dia)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      required
                      value={dueDay}
                      onChange={(e) => setDueDay(e.target.value)}
                      className="w-full h-11 lg:h-9 px-2.5 rounded-lg border border-border text-base lg:text-xs"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-border-soft space-y-2">
                  <label className="block font-bold text-content flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-brand" />
                    <span>Tags / Categorias ({availableTags.length})</span>
                  </label>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Nova tag (ex.: iFood, Mercado, Pet...)"
                      className="flex-1 min-w-0 w-full h-9 px-2.5 rounded-lg border border-border text-xs"
                    />
                    <button
                      type="button"
                      disabled={isSavingTag || !newTagInput.trim()}
                      onClick={handleAddTag}
                      className="h-9 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {isSavingTag ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>Cadastrar</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {availableTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-raised border border-border text-[11px] font-semibold text-content"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          disabled={isSavingTag}
                          onClick={() => handleRemoveTag(tag)}
                          className="text-content-muted hover:text-danger cursor-pointer"
                          title={`Remover tag ${tag}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSettingsModalOpen(false)}
                    className="min-h-[44px] lg:min-h-0 lg:h-9 px-4 rounded-lg border border-border text-content-muted font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="min-h-[44px] lg:min-h-0 lg:h-9 px-4 rounded-lg bg-brand-bg text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSavingSettings ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Salvar</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isRecurringModalOpen && (
          <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center p-0 lg:p-3">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={MODAL_BACKDROP_TRANSITION}
              className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
              onClick={() => setRecurringModalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={SPRING_SHEET}
              className="relative bg-surface w-full lg:max-w-lg rounded-t-2xl lg:rounded-xl shadow-2xl border-t lg:border border-border overflow-hidden z-10 pb-safe"
              role="dialog"
              aria-modal="true"
              aria-label="Contas Fixas"
            >
              <div className="flex lg:hidden justify-center pt-2 pb-1 bg-surface-raised">
                <span className="w-10 h-1 rounded-full bg-[#b9c7bd]" />
              </div>

              <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-surface-raised">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-brand" />
                  <h3 className="text-sm font-bold text-content">Contas Fixas</h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-surface text-content-muted border border-border rounded">
                    Esc
                  </kbd>
                  <button
                    type="button"
                    onClick={() => setRecurringModalOpen(false)}
                    className="w-9 h-9 lg:w-auto lg:h-auto lg:p-1 rounded-lg lg:rounded hover:bg-surface text-content-muted flex items-center justify-center cursor-pointer"
                    aria-label="Fechar contas fixas"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-4 max-h-[82dvh] lg:max-h-[80dvh] overflow-y-auto thin-scroll text-xs">
                <form
                  onSubmit={handleAddRecurring}
                  className="p-3 rounded-lg bg-surface-raised border border-border space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        required
                        placeholder="Descrição"
                        value={recTitle}
                        onChange={(e) => setRecTitle(e.target.value)}
                        className="w-full h-11 lg:h-8 px-2.5 rounded-lg lg:rounded border border-border bg-surface text-base lg:text-xs"
                      />
                    </div>
                    <div>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        placeholder="Valor (R$)"
                        value={recAmount}
                        onChange={(e) => setRecAmount(e.target.value)}
                        className="w-full h-11 lg:h-8 px-2.5 rounded-lg lg:rounded border border-border bg-surface text-base lg:text-xs font-semibold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={recType}
                      onChange={(e) =>
                        setRecType(e.target.value as "income" | "expense_fixed")
                      }
                      className="w-full h-11 lg:h-8 px-2 rounded-lg lg:rounded border border-border bg-surface text-base lg:text-xs"
                    >
                      <option value="expense_fixed">Saída (-)</option>
                      <option value="income">Entrada (+)</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      required
                      placeholder="Dia (1-31)"
                      value={recDay}
                      onChange={(e) => setRecDay(e.target.value)}
                      className="w-full h-11 lg:h-8 px-2.5 rounded-lg lg:rounded border border-border bg-surface text-base lg:text-xs"
                    />
                    <select
                      value={recCategory}
                      onChange={(e) => setRecCategory(e.target.value)}
                      className="w-full h-11 lg:h-8 px-2 rounded-lg lg:rounded border border-border bg-surface text-base lg:text-xs"
                    >
                      {availableTags.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {recType === "expense_fixed" && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-content-muted shrink-0">
                        Classificação BI:
                      </span>
                      <select
                        value={recEssentiality}
                        onChange={(e) =>
                          setRecEssentiality(
                            e.target.value as
                              | "essential"
                              | "subscription"
                              | "discretionary"
                          )
                        }
                        className="h-9 lg:h-8 px-2 rounded-lg lg:rounded border border-border bg-surface text-xs"
                      >
                        <option value="essential">Essencial</option>
                        <option value="subscription">Assinatura</option>
                        <option value="discretionary">Cortável</option>
                      </select>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingRec}
                      className="w-full sm:w-auto min-h-[44px] lg:min-h-0 lg:h-8 px-3 rounded-lg lg:rounded bg-brand-bg text-white font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                </form>

                {recurringRules.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmBulkDeleteRec(false);
                        setSelectedRuleIds((prev) =>
                          prev.length === recurringRules.length
                            ? []
                            : recurringRules.map((r) => r.id)
                        );
                      }}
                      className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                    >
                      {selectedRuleIds.length === recurringRules.length
                        ? "Desmarcar todas"
                        : `Selecionar todas (${recurringRules.length})`}
                    </button>

                    <div className="flex items-center gap-1.5">
                      {confirmBulkDeleteRec ? (
                        <div className="inline-flex items-center gap-1 bg-danger-soft border border-danger-border rounded-md px-2 py-0.5 text-[10.5px]">
                          <span className="font-bold text-danger">
                            Excluir{" "}
                            {selectedRuleIds.length > 0
                              ? `${selectedRuleIds.length} selecionada(s)`
                              : `todas (${recurringRules.length})`}
                            ?
                          </span>
                          <button
                            type="button"
                            disabled={isSavingRec}
                            onClick={() =>
                              handleBulkDeleteRecurring(
                                selectedRuleIds.length > 0
                                  ? selectedRuleIds
                                  : recurringRules.map((r) => r.id)
                              )
                            }
                            className="h-6 px-2 rounded bg-[#9e1c1c] text-white font-bold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            disabled={isSavingRec}
                            onClick={() => setConfirmBulkDeleteRec(false)}
                            className="h-6 px-1.5 rounded border border-border bg-surface text-content-muted font-semibold cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isSavingRec}
                          onClick={() => setConfirmBulkDeleteRec(true)}
                          className="h-7 px-2.5 rounded-md border border-danger-border bg-danger-soft hover:bg-danger-soft text-danger text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>
                            {selectedRuleIds.length > 0
                              ? `Excluir selecionadas (${selectedRuleIds.length})`
                              : "Excluir todas"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  {recurringRules.map((rule) => {
                    const isChecked = selectedRuleIds.includes(rule.id);
                    return (
                      <div
                        key={rule.id}
                        className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                          isChecked
                            ? "border-brand bg-surface-soft"
                            : "border-border"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold text-content min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setConfirmBulkDeleteRec(false);
                              setSelectedRuleIds((prev) =>
                                prev.includes(rule.id)
                                  ? prev.filter((item) => item !== rule.id)
                                  : [...prev, rule.id]
                              );
                            }}
                            aria-label={`Selecionar ${rule.title}`}
                            className="w-3.5 h-3.5 accent-[#2d6a3e] shrink-0 cursor-pointer"
                          />
                          <span className="truncate">{rule.title}</span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-surface-raised border border-border shrink-0">
                            Dia {String(rule.dayOfMonth).padStart(2, "0")}
                          </span>
                          {rule.type === "expense_fixed" && rule.essentiality && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-soft border border-border text-content-muted shrink-0">
                              {rule.essentiality === "subscription"
                                ? "Assinatura"
                                : rule.essentiality === "discretionary"
                                ? "Cortável"
                                : "Essencial"}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-bold ${
                              rule.type === "income"
                                ? "text-success"
                                : "text-danger"
                            }`}
                          >
                            {rule.type === "income" ? "+" : "-"} {formatBRL(rule.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteRecurring(rule.id)}
                            className="w-9 h-9 lg:w-auto lg:h-auto lg:p-1 rounded-lg lg:rounded hover:bg-danger-soft text-danger flex items-center justify-center cursor-pointer"
                            aria-label="Excluir conta fixa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
