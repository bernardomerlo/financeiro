"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from "framer-motion";
import {
  Check,
  CheckCheck,
  X,
  RefreshCw,
  Plus,
  TrendingDown,
  TrendingUp,
  RotateCcw,
  Loader2,
  CreditCard,
  Smartphone,
  Pencil,
  Tag,
  Copy,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { EASE_FLUID } from "@/core/components/motion-primitives";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import { useCashflowStore } from "@/store/use-cashflow-store";
import type {
  CashflowSettings,
  ComputedDayRow,
  DailyOverrideRecord,
} from "@/lib/cashflow-engine";
import { CATEGORIES, formatBRL, formatShortDate } from "@/lib/format";
import {
  cleanMacroDroidPlaceholders,
  inferCategoryFromNotification,
} from "@/lib/notification-parser";
import {
  approveAllNotificationsAction,
  approveNotificationAction,
  createTagAction,
  deleteTagAction,
  fetchInitialCashflowData,
  fetchMobileNotificationsAction,
  rejectNotificationAction,
  reopenNotificationAction,
  revertApprovedNotificationAction,
  type ApproveNotificationInput,
  type MobileNotificationRecord,
  type NotificationApprovalTarget,
} from "@/app/actions";

interface NotificationsValidatorProps {
  initialNotifications?: MobileNotificationRecord[];
  allDaysMap: Record<string, ComputedDayRow>;
  dailyOverrides: DailyOverrideRecord[];
  settings: CashflowSettings;
  onPendingCountChange?: (count: number) => void;
}

interface CardDraftState {
  amountStr: string;
  date: string;
  description: string;
  category: string;
  targetMode: NotificationApprovalTarget;
  paymentMethod: "cash" | "credit_card";
}

const MACRODROID_FIXED_JSON = `{
  "appPackage": "{not_app_package}",
  "appName": "{not_app_name}",
  "title": "{not_title}",
  "message": "{notification}",
  "bigText": "{not_sub_text}",
  "timestamp": "{year}-{month_digit}-{dayofmonth} {hour}:{minute}:{second}"
}`;

const SWIPE_THRESHOLD = 85;

function targetShortLabel(mode: NotificationApprovalTarget): string {
  switch (mode) {
    case "daily_add":
      return "+ Diário";
    case "daily_set":
      return "= Diário";
    case "income":
      return "Entrada";
    default:
      return "Saída";
  }
}

export function NotificationsValidator({
  initialNotifications,
  allDaysMap,
  dailyOverrides,
  settings,
  onPendingCountChange,
}: NotificationsValidatorProps) {
  const { hydrateFromServer, setLocalTags } = useCashflowStore();

  const availableTags = useMemo(
    () =>
      settings.tags && settings.tags.length > 0
        ? settings.tags
        : [...CATEGORIES],
    [settings.tags],
  );

  const [notifications, setNotifications] = useState<
    MobileNotificationRecord[]
  >(initialNotifications ?? []);
  const [isLoading, setIsLoading] = useState(!initialNotifications);
  const [isApprovingAll, setIsApprovingAll] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [expandedEditIds, setExpandedEditIds] = useState<
    Record<string, boolean>
  >({});
  const [statusTab, setStatusTab] = useState<
    "pending" | "processed" | "ignored"
  >("pending");
  const [defaultOutgoingTarget, setDefaultOutgoingTarget] =
    useState<NotificationApprovalTarget>("daily_add");

  const [showTagsManager, setShowTagsManager] = useState(false);
  const [newTagInput, setNewTagInput] = useState("");
  const [isSavingTag, setIsSavingTag] = useState(false);
  const [showMacroDroidHelper, setShowMacroDroidHelper] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, CardDraftState>>({});

  const loadNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    try {
      const list = await fetchMobileNotificationsAction();
      setNotifications(list);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao carregar notificações.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialNotifications) {
      loadNotifications(true);
    }
  }, [initialNotifications, loadNotifications]);

  const pendingNotifications = useMemo(
    () => notifications.filter((n) => n.status === "pending"),
    [notifications],
  );
  const processedNotifications = useMemo(
    () => notifications.filter((n) => n.status === "processed"),
    [notifications],
  );
  const ignoredNotifications = useMemo(
    () => notifications.filter((n) => n.status === "ignored"),
    [notifications],
  );

  useEffect(() => {
    onPendingCountChange?.(pendingNotifications.length);
  }, [pendingNotifications.length, onPendingCountChange]);

  const hasUnexpandedMacroDroidPayload = useMemo(
    () =>
      notifications.some(
        (n) =>
          (n.rawPayload && n.rawPayload.includes("{not_text}")) ||
          n.message.includes("{not_text}"),
      ),
    [notifications],
  );

  const getCardDraft = useCallback(
    (notif: MobileNotificationRecord): CardDraftState => {
      const existing = drafts[notif.id];
      if (existing) return existing;

      const defaultTarget: NotificationApprovalTarget =
        notif.detectedType === "incoming"
          ? "income"
          : notif.parsedPaymentMethod === "credit_card"
            ? "expense_fixed"
            : defaultOutgoingTarget;

      const cleanedMessage = cleanMacroDroidPlaceholders(notif.message) || "";
      const defaultDesc =
        notif.parsedMerchant ||
        [notif.appName, notif.title].filter(Boolean).join(" - ") ||
        cleanedMessage.slice(0, 60);

      const inferredCat =
        inferCategoryFromNotification(
          notif.parsedMerchant,
          notif.title,
          cleanedMessage,
        ) || "";

      return {
        amountStr:
          notif.parsedAmount != null
            ? String(notif.parsedAmount).replace(".", ",")
            : "",
        date: notif.eventDate || settings.referenceToday,
        description: defaultDesc,
        category: inferredCat,
        targetMode: defaultTarget,
        paymentMethod:
          notif.parsedPaymentMethod === "credit_card" ? "credit_card" : "cash",
      };
    },
    [drafts, defaultOutgoingTarget, settings.referenceToday],
  );

  async function handleCreateNewTag(
    tagNameInput: string,
    onCreated?: (createdTag: string) => void,
  ) {
    const cleaned = tagNameInput.trim();
    if (!cleaned) {
      toast.error("Informe o nome da tag.");
      return;
    }
    setIsSavingTag(true);
    try {
      const updated = await createTagAction(cleaned);
      setLocalTags(updated);
      setNewTagInput("");
      onCreated?.(cleaned);
      toast.success(`Tag "${cleaned}" cadastrada.`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao cadastrar tag.");
    } finally {
      setIsSavingTag(false);
    }
  }

  async function handleDeleteTag(tagToRemove: string) {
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

  function updateCardDraft(
    id: string,
    notif: MobileNotificationRecord,
    patch: Partial<CardDraftState>,
  ) {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...getCardDraft(notif),
        ...patch,
      },
    }));
  }

  function handleChangeGlobalDefaultTarget(mode: NotificationApprovalTarget) {
    setDefaultOutgoingTarget(mode);
    setDrafts((prev) => {
      const next = { ...prev };
      for (const n of pendingNotifications) {
        if (n.detectedType !== "incoming" && next[n.id]) {
          next[n.id] = { ...next[n.id], targetMode: mode };
        }
      }
      return next;
    });
  }

  function parseDraftAmount(amountStr: string): number {
    const cleaned = amountStr.replace(/[^\d,.-]/g, "").replace(",", ".");
    const val = Number.parseFloat(cleaned);
    return Number.isFinite(val) && val > 0 ? Number(val.toFixed(2)) : 0;
  }

  async function refreshCashflowAndNotifications() {
    const [freshCashflow, freshNotifs] = await Promise.all([
      fetchInitialCashflowData(),
      fetchMobileNotificationsAction(),
    ]);
    hydrateFromServer(freshCashflow);
    setNotifications(freshNotifs);
  }

  async function handleApproveSingle(notif: MobileNotificationRecord) {
    const draft = getCardDraft(notif);
    const amount = parseDraftAmount(draft.amountStr);
    if (amount <= 0) {
      setExpandedEditIds((prev) => ({ ...prev, [notif.id]: true }));
      toast.error("Informe o valor antes de aprovar.");
      return;
    }

    setBusyIds((prev) => ({ ...prev, [notif.id]: true }));
    setNotifications((prev) =>
      prev.map((item) =>
        item.id === notif.id ? { ...item, status: "processed" } : item,
      ),
    );

    try {
      await approveNotificationAction({
        id: notif.id,
        amount,
        date: draft.date,
        targetMode: draft.targetMode,
        description: draft.description.trim() || undefined,
        category: draft.category.trim() || undefined,
        paymentMethod: draft.paymentMethod,
        installments: 1,
      });

      await refreshCashflowAndNotifications();

      toast.success(
        `Aprovado: ${formatBRL(amount)} (${targetShortLabel(
          draft.targetMode,
        )} em ${formatShortDate(draft.date)})`,
        {
          action: {
            label: "Estornar",
            onClick: () => handleRevertApproved(notif.id),
          },
        },
      );
    } catch (err) {
      console.error(err);
      toast.error("Erro ao aprovar.");
      await loadNotifications(false);
    } finally {
      setBusyIds((prev) => ({ ...prev, [notif.id]: false }));
    }
  }

  async function handleRejectSingle(notif: MobileNotificationRecord) {
    setBusyIds((prev) => ({ ...prev, [notif.id]: true }));
    setNotifications((prev) =>
      prev.map((item) =>
        item.id === notif.id ? { ...item, status: "ignored" } : item,
      ),
    );

    try {
      await rejectNotificationAction(notif.id);
      await loadNotifications(false);
      toast("Notificação recusada.", {
        action: {
          label: "Desfazer",
          onClick: () => handleReopenSingle(notif.id),
        },
      });
    } catch (err) {
      console.error(err);
      toast.error("Erro ao recusar.");
      await loadNotifications(false);
    } finally {
      setBusyIds((prev) => ({ ...prev, [notif.id]: false }));
    }
  }

  async function handleReopenSingle(id: string) {
    setBusyIds((prev) => ({ ...prev, [id]: true }));
    try {
      await reopenNotificationAction(id);
      await loadNotifications(false);
      toast.success("Movida para Pendentes.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao restaurar.");
    } finally {
      setBusyIds((prev) => ({ ...prev, [id]: false }));
    }
  }

  async function handleRevertApproved(id: string) {
    setBusyIds((prev) => ({ ...prev, [id]: true }));
    try {
      await revertApprovedNotificationAction(id);
      await refreshCashflowAndNotifications();
      toast.success("Lançamento estornado e devolvido para Pendentes.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao estornar lançamento.");
    } finally {
      setBusyIds((prev) => ({ ...prev, [id]: false }));
    }
  }

  async function handleApproveAll() {
    const validPayloads: ApproveNotificationInput[] = [];
    for (const notif of pendingNotifications) {
      const draft = getCardDraft(notif);
      const amount = parseDraftAmount(draft.amountStr);
      if (amount > 0) {
        validPayloads.push({
          id: notif.id,
          amount,
          date: draft.date,
          targetMode: draft.targetMode,
          description: draft.description.trim() || undefined,
          category: draft.category.trim() || undefined,
          paymentMethod: draft.paymentMethod,
          installments: 1,
        });
      }
    }

    if (validPayloads.length === 0) {
      toast.error("Nenhuma notificação pendente possui valor válido.");
      return;
    }

    setIsApprovingAll(true);
    try {
      const totalValue = validPayloads.reduce((acc, p) => acc + p.amount, 0);
      await approveAllNotificationsAction(validPayloads);
      await refreshCashflowAndNotifications();
      toast.success(
        `${validPayloads.length} aprovada(s) • Total ${formatBRL(totalValue)}`,
      );
    } catch (err) {
      console.error(err);
      toast.error("Erro ao aprovar todas.");
      await loadNotifications(false);
    } finally {
      setIsApprovingAll(false);
    }
  }

  const totalPendingAmount = useMemo(() => {
    let sum = 0;
    for (const n of pendingNotifications) {
      const draft = getCardDraft(n);
      sum += parseDraftAmount(draft.amountStr);
    }
    return sum;
  }, [pendingNotifications, getCardDraft]);

  const displayedList =
    statusTab === "pending"
      ? pendingNotifications
      : statusTab === "processed"
        ? processedNotifications
        : ignoredNotifications;

  return (
    <div className="space-y-2.5">
      {/* Minimalist Top Bar */}
      <div className="bg-surface rounded-xl border border-border p-2.5 shadow-2xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Status Filter Pills */}
          <SegmentedTabs<"pending" | "processed" | "ignored">
            size="sm"
            desktopWrap
            ariaLabel="Filtrar notificações por status"
            layoutId="notif-filter-pill"
            value={statusTab}
            onChange={setStatusTab}
            className="max-w-full"
            tabs={[
              {
                id: "pending",
                label: "Pendentes",
                badge: pendingNotifications.length,
                title: `Notificações pendentes (${pendingNotifications.length})`,
              },
              {
                id: "processed",
                label: "Aprovadas",
                badge: processedNotifications.length,
                title: `Notificações aprovadas (${processedNotifications.length})`,
              },
              {
                id: "ignored",
                label: "Recusadas",
                badge: ignoredNotifications.length,
                title: `Notificações recusadas (${ignoredNotifications.length})`,
              },
            ]}
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowTagsManager((prev) => !prev)}
              className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                showTagsManager
                  ? "bg-brand-bg border-brand text-white"
                  : "border-border bg-surface-soft hover:bg-surface-raised text-content"
              }`}
              title="Cadastrar e gerenciar tags"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Tags ({availableTags.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMacroDroidHelper((prev) => !prev)}
              className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                showMacroDroidHelper
                  ? "bg-brand-bg border-brand text-white"
                  : "border-border bg-surface-soft hover:bg-surface-raised text-content"
              }`}
              title="Ver JSON corrigido do MacroDroid"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">MacroDroid</span>
            </button>

            <button
              type="button"
              onClick={() => loadNotifications(true)}
              disabled={isLoading}
              className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-xs font-semibold text-content flex items-center gap-1 cursor-pointer shrink-0"
              title="Atualizar lista"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-brand ${
                  isLoading ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>
        </div>

        {/* Tags Registration & Management Panel */}
        <AnimatePresence initial={false}>
          {showTagsManager && (
            <motion.div
              key="notif-tags-manager"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_FLUID }}
              className="overflow-hidden"
            >
              <div className="pt-2.5 border-t border-border-soft space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-brand" />
                    <span>Cadastrar e Gerenciar Tags</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTagsManager(false)}
                    className="text-[11px] font-semibold text-content-muted hover:text-content cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateNewTag(newTagInput);
                  }}
                  className="flex items-center gap-1.5 min-w-0"
                >
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    placeholder="Nova tag (ex.: iFood, Mercado, Pet, Farmácia...)"
                    className="flex-1 min-w-0 w-full h-8 px-2.5 rounded-lg border border-border bg-surface text-xs text-content"
                  />
                  <button
                    type="submit"
                    disabled={isSavingTag || !newTagInput.trim()}
                    className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {isSavingTag ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Cadastrar Tag</span>
                  </button>
                </form>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {availableTags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-raised border border-border text-[11px] font-semibold text-content"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        disabled={isSavingTag}
                        onClick={() => handleDeleteTag(tag)}
                        className="text-content-muted hover:text-danger cursor-pointer ml-0.5"
                        title={`Remover tag ${tag}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* MacroDroid JSON Helper Panel */}
        <AnimatePresence initial={false}>
          {showMacroDroidHelper && (
            <motion.div
              key="notif-macrodroid-helper"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_FLUID }}
              className="overflow-hidden"
            >
              <div className="pt-2.5 border-t border-border-soft space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-content flex items-center gap-1.5">
                    {hasUnexpandedMacroDroidPayload ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-warning" />
                    ) : (
                      <Smartphone className="w-3.5 h-3.5 text-brand" />
                    )}
                    <span>Payload JSON Recomendado para MacroDroid</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(MACRODROID_FIXED_JSON);
                        toast.success("JSON do MacroDroid copiado.");
                      }}
                      className="h-7 px-2 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copiar JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMacroDroidHelper(false)}
                      className="text-[11px] font-semibold text-content-muted hover:text-content cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
                {hasUnexpandedMacroDroidPayload && (
                  <p className="text-[11px] text-warning bg-warning-soft border border-warning-border rounded-lg px-2.5 py-1.5 font-medium">
                    Detectamos notificações com <code className="font-mono">{"{not_text}"}</code> não expandido. Use <code className="font-mono">{"{notification}"}</code> conforme abaixo.
                  </p>
                )}
                <pre className="p-2.5 rounded-lg bg-surface-soft border border-border text-[11px] font-mono text-content overflow-x-auto">
                  {MACRODROID_FIXED_JSON}
                </pre>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Approve All + Default Destination Row (only when there are pending notifications) */}
        {statusTab === "pending" && pendingNotifications.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-soft">
            <div className="flex items-center gap-1 text-[11px]">
              <span className="font-semibold text-content-muted">Destino:</span>
              {(
                [
                  { id: "daily_add", label: "Diário" },
                  { id: "expense_fixed", label: "Saída" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeGlobalDefaultTarget(opt.id)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                    defaultOutgoingTarget === opt.id
                      ? "bg-brand-bg text-white"
                      : "bg-surface-raised text-content-muted"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleApproveAll}
              disabled={isApprovingAll}
              className="h-9 px-3.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              {isApprovingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCheck className="w-3.5 h-3.5" />
              )}
              <span>
                Aprovar Tudo ({pendingNotifications.length})
                {totalPendingAmount > 0
                  ? ` • ${formatBRL(totalPendingAmount)}`
                  : ""}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Subtle Mobile-Only Swipe Hint */}
      {statusTab === "pending" && pendingNotifications.length > 0 && (
        <div className="flex lg:hidden items-center justify-between px-2 text-[11px] font-medium text-content-muted">
          <span>← Arraste p/ recusar</span>
          <span>Arraste p/ aprovar →</span>
        </div>
      )}

      {/* Notifications List */}
      {isLoading ? (
        <div className="bg-surface rounded-xl border border-border p-6 flex items-center justify-center gap-2 text-xs text-content-muted">
          <Loader2 className="w-4 h-4 animate-spin text-brand" />
          <span>Carregando...</span>
        </div>
      ) : displayedList.length === 0 ? (
        <div className="bg-surface rounded-xl border border-border p-6 text-center space-y-1.5">
          <Smartphone className="w-5 h-5 text-content-muted mx-auto" />
          <div className="text-xs font-bold text-content">
            {statusTab === "pending"
              ? "Nenhuma notificação pendente"
              : statusTab === "processed"
                ? "Nenhuma notificação aprovada"
                : "Nenhuma notificação recusada"}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence mode="popLayout">
            {displayedList.map((notif) => {
              const draft = getCardDraft(notif);
              const parsedAmount = parseDraftAmount(draft.amountStr);
              const dayRow = allDaysMap[draft.date];
              const existingOv = dailyOverrides.find(
                (o) => o.date === draft.date,
              );
              const currentDailyVal =
                dayRow?.dailyAmount ??
                existingOv?.amount ??
                settings.dailySpendingTarget;

              return (
                <SwipeableNotificationCard
                  key={notif.id}
                  notification={notif}
                  draft={draft}
                  parsedAmount={parsedAmount}
                  currentDailyVal={currentDailyVal}
                  availableTags={availableTags}
                  isBusy={Boolean(busyIds[notif.id])}
                  isEditing={Boolean(expandedEditIds[notif.id])}
                  isSavingTag={isSavingTag}
                  onToggleEdit={() =>
                    setExpandedEditIds((prev) => ({
                      ...prev,
                      [notif.id]: !prev[notif.id],
                    }))
                  }
                  onUpdateDraft={(patch) =>
                    updateCardDraft(notif.id, notif, patch)
                  }
                  onCreateTag={(tagName, onCreated) =>
                    handleCreateNewTag(tagName, onCreated)
                  }
                  onApprove={() => handleApproveSingle(notif)}
                  onReject={() => handleRejectSingle(notif)}
                  onReopen={() => handleReopenSingle(notif.id)}
                  onRevertApproved={() => handleRevertApproved(notif.id)}
                />
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

interface SwipeableNotificationCardProps {
  notification: MobileNotificationRecord;
  draft: CardDraftState;
  parsedAmount: number;
  currentDailyVal: number;
  availableTags: string[];
  isBusy: boolean;
  isEditing: boolean;
  isSavingTag: boolean;
  onToggleEdit: () => void;
  onUpdateDraft: (patch: Partial<CardDraftState>) => void;
  onCreateTag: (tagName: string, onCreated?: (tag: string) => void) => void;
  onApprove: () => void;
  onReject: () => void;
  onReopen: () => void;
  onRevertApproved: () => void;
}

function SwipeableNotificationCard({
  notification,
  draft,
  parsedAmount,
  currentDailyVal,
  availableTags,
  isBusy,
  isEditing,
  isSavingTag,
  onToggleEdit,
  onUpdateDraft,
  onCreateTag,
  onApprove,
  onReject,
  onReopen,
  onRevertApproved,
}: SwipeableNotificationCardProps) {
  const isPending = notification.status === "pending";
  const x = useMotionValue(0);
  const [isCreatingInlineTag, setIsCreatingInlineTag] = useState(false);
  const [inlineTagInput, setInlineTagInput] = useState("");

  const approveOpacity = useTransform(x, [15, SWIPE_THRESHOLD], [0, 1]);
  const rejectOpacity = useTransform(x, [-15, -SWIPE_THRESHOLD], [0, 1]);

  function handleDragEnd(
    _: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) {
    if (!isPending || isBusy) return;
    if (info.offset.x >= SWIPE_THRESHOLD) {
      onApprove();
    } else if (info.offset.x <= -SWIPE_THRESHOLD) {
      onReject();
    }
  }

  const impactSummary = useMemo(() => {
    const shortDate = formatShortDate(draft.date);
    if (draft.targetMode === "daily_add") {
      const after = Number((currentDailyVal + parsedAmount).toFixed(2));
      return `${shortDate} • Diário: ${formatBRL(currentDailyVal)} ➔ ${formatBRL(
        after,
      )}`;
    }
    if (draft.targetMode === "daily_set") {
      return `${shortDate} • Diário: ${formatBRL(
        currentDailyVal,
      )} ➔ ${formatBRL(parsedAmount)}`;
    }
    if (draft.targetMode === "income") {
      return `${shortDate} • Entrada: +${formatBRL(parsedAmount)}`;
    }
    return `${shortDate} • Saída: +${formatBRL(parsedAmount)}${
      draft.paymentMethod === "credit_card" ? " (Cartão)" : ""
    }`;
  }, [
    draft.date,
    draft.targetMode,
    draft.paymentMethod,
    currentDailyVal,
    parsedAmount,
  ]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
      className="relative rounded-xl overflow-hidden select-none"
    >
      {/* Background revealed during swipe on mobile */}
      {isPending && (
        <div className="absolute inset-0 rounded-xl flex items-center justify-between px-4 pointer-events-none">
          <motion.div
            style={{ opacity: approveOpacity }}
            className="flex items-center gap-1.5 text-white font-bold text-xs bg-brand-strong-bg px-3 py-1.5 rounded-lg"
          >
            <Check className="w-4 h-4" />
            <span>APROVAR</span>
          </motion.div>

          <motion.div
            style={{ opacity: rejectOpacity }}
            className="flex items-center gap-1.5 text-white font-bold text-xs bg-[#9e1c1c] px-3 py-1.5 rounded-lg ml-auto"
          >
            <span>RECUSAR</span>
            <X className="w-4 h-4" />
          </motion.div>
        </div>
      )}

      {/* Card Body */}
      <motion.div
        style={{ x }}
        drag={isPending && !isBusy && !isEditing ? "x" : false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.55}
        onDragEnd={handleDragEnd}
        className={`relative bg-surface rounded-xl border p-3 shadow-2xs ${
          notification.status === "processed"
            ? "border-success-border"
            : notification.status === "ignored"
              ? "border-[#e0e0e0] opacity-75"
              : "border-border touch-pan-y"
        }`}
      >
        {/* Row 1: App Badge + 1-Tap Quick Switch (+Diário | Saída) + Editable Amount */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="px-2 py-0.5 rounded bg-surface-raised border border-border text-[10px] font-bold text-content uppercase max-w-[130px] truncate shrink-0">
            {notification.appName || notification.appPackage || "App"}
          </span>

          {isPending && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="order-3 w-full grid grid-cols-3 sm:order-none sm:w-auto sm:flex items-center bg-surface-raised p-0.5 rounded-lg border border-border"
            >
              <button
                type="button"
                onClick={() => onUpdateDraft({ targetMode: "daily_add" })}
                className={`px-2 py-0.5 rounded text-[11px] font-bold text-center cursor-pointer ${
                  draft.targetMode === "daily_add"
                    ? "bg-brand-bg text-white"
                    : "text-content-muted"
                }`}
              >
                + Diário
              </button>
              <button
                type="button"
                onClick={() => onUpdateDraft({ targetMode: "expense_fixed" })}
                className={`px-2 py-0.5 rounded text-[11px] font-bold text-center cursor-pointer ${
                  draft.targetMode === "expense_fixed"
                    ? "bg-brand-bg text-white"
                    : "text-content-muted"
                }`}
              >
                Saída
              </button>
              <button
                type="button"
                onClick={() => onUpdateDraft({ targetMode: "income" })}
                className={`px-2 py-0.5 rounded text-[11px] font-bold text-center cursor-pointer ${
                  draft.targetMode === "income"
                    ? "bg-brand-bg text-white"
                    : "text-content-muted"
                }`}
              >
                Entrada
              </button>
            </div>
          )}

          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="ml-auto flex items-center gap-1.5 shrink-0"
          >
            <span
              className={`text-sm font-bold tabular-nums ${
                draft.targetMode === "income"
                  ? "text-success"
                  : "text-danger"
              }`}
            >
              {formatBRL(parsedAmount)}
            </span>
            {isPending && (
              <button
                type="button"
                onClick={onToggleEdit}
                className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer ${
                  isEditing
                    ? "bg-brand-bg border-brand text-white"
                    : "bg-surface-soft border-border text-content-muted hover:bg-surface-raised"
                }`}
                title="Editar valor ou data"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Compact Notification Text + Impact Preview + Quick Tag Selector */}
        <div className="mt-1.5 text-xs text-content-muted line-clamp-2">
          {notification.title ? (
            <strong className="text-content">{notification.title}: </strong>
          ) : null}
          {cleanMacroDroidPlaceholders(notification.message) ||
            "(Texto da notificação não enviado pelo MacroDroid — use {notification})"}
        </div>
        {isPending && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="mt-1.5 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="text-[11px] font-semibold text-content-muted">
              {impactSummary}
            </div>

            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {isCreatingInlineTag ? (
                <div className="flex items-center gap-1 min-w-0">
                  <input
                    type="text"
                    autoFocus
                    value={inlineTagInput}
                    onChange={(e) => setInlineTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onCreateTag(inlineTagInput, (created) => {
                          onUpdateDraft({ category: created });
                          setInlineTagInput("");
                          setIsCreatingInlineTag(false);
                        });
                      } else if (e.key === "Escape") {
                        setIsCreatingInlineTag(false);
                      }
                    }}
                    placeholder="Nova tag..."
                    className="h-7 w-28 min-w-0 px-2 rounded-md border border-brand bg-surface text-[11px] text-content"
                  />
                  <button
                    type="button"
                    disabled={isSavingTag}
                    onClick={() =>
                      onCreateTag(inlineTagInput, (created) => {
                        onUpdateDraft({ category: created });
                        setInlineTagInput("");
                        setIsCreatingInlineTag(false);
                      })
                    }
                    className="h-7 px-2 rounded-md bg-brand-bg text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreatingInlineTag(false)}
                    className="h-7 px-1.5 rounded-md border border-border text-[11px] text-content-muted shrink-0 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      onUpdateDraft({ category: e.target.value })
                    }
                    className="h-7 max-w-[170px] min-w-0 px-2 rounded-md border border-border bg-surface-soft text-[11px] font-semibold text-content"
                  >
                    <option value="">Sem tag</option>
                    {availableTags.map((tag) => (
                      <option key={tag} value={tag}>
                        Tag: {tag}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setIsCreatingInlineTag(true)}
                    className="h-7 px-2 rounded-md border border-border bg-surface-soft hover:bg-surface-raised text-[11px] font-bold text-brand flex items-center gap-0.5 shrink-0 cursor-pointer"
                    title="Cadastrar nova tag"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tag</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Optional Expandable Edit Drawer (only shown when Pencil is tapped) */}
        {isPending && isEditing && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="mt-2.5 pt-2.5 border-t border-border-soft space-y-2"
          >
            <div className="grid grid-cols-3 gap-1 bg-surface-raised p-0.5 rounded-lg border border-border">
              {(
                [
                  { id: "daily_add", label: "Diário", icon: Plus },
                  { id: "expense_fixed", label: "Saída", icon: TrendingDown },
                  { id: "income", label: "Entrada", icon: TrendingUp },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = draft.targetMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateDraft({ targetMode: opt.id })}
                    className={`py-1 px-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      active
                        ? "bg-surface text-content shadow-2xs"
                        : "text-content-muted"
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <input
                type="text"
                inputMode="decimal"
                value={draft.amountStr}
                onChange={(e) => onUpdateDraft({ amountStr: e.target.value })}
                placeholder="Valor (R$)"
                className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-border text-right text-xs font-bold text-content"
              />
              <input
                type="date"
                value={draft.date}
                onChange={(e) => onUpdateDraft({ date: e.target.value })}
                className="w-full min-w-0 h-9 px-2 rounded-lg border border-border text-xs font-semibold text-content"
              />
              <select
                value={draft.category}
                onChange={(e) => onUpdateDraft({ category: e.target.value })}
                className="col-span-2 sm:col-span-1 w-full min-w-0 h-9 px-2 rounded-lg border border-border bg-surface text-xs text-content"
              >
                <option value="">Tag / Categoria</option>
                {availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
              <div className="col-span-2 sm:col-span-1 flex items-center gap-1 min-w-0">
                <input
                  type="text"
                  value={draft.description}
                  onChange={(e) =>
                    onUpdateDraft({ description: e.target.value })
                  }
                  placeholder="Descrição"
                  className="flex-1 w-full min-w-0 h-9 px-2.5 rounded-lg border border-border text-xs text-content"
                />
                {draft.targetMode === "expense_fixed" && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDraft({
                        paymentMethod:
                          draft.paymentMethod === "credit_card"
                            ? "cash"
                            : "credit_card",
                      })
                    }
                    className={`h-9 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer ${
                      draft.paymentMethod === "credit_card"
                        ? "bg-brand-bg text-white border-brand"
                        : "bg-surface-raised text-content-muted border-border"
                    }`}
                  >
                    <CreditCard className="w-3 h-3" />
                    <span>
                      {draft.paymentMethod === "credit_card" ? "Cartão" : "Pix"}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Row 3: Explicit Action Buttons */}
        {isPending ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="grid grid-cols-2 gap-2 mt-2.5"
          >
            <button
              type="button"
              disabled={isBusy}
              onClick={onReject}
              className="h-9 px-3 rounded-lg border border-danger-border bg-danger-soft hover:bg-danger-soft text-danger text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Recusar</span>
            </button>

            <button
              type="button"
              disabled={isBusy || parsedAmount <= 0}
              onClick={onApprove}
              className="h-9 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Aprovar</span>
            </button>
          </div>
        ) : (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-border-soft text-xs"
          >
            <span
              className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                notification.status === "processed"
                  ? "bg-success-soft text-success"
                  : "bg-[#eeeeee] text-[#616161]"
              }`}
            >
              {notification.status === "processed"
                ? "✓ Aprovada e Lançada"
                : "✕ Recusada"}
            </span>

            {notification.status === "processed" ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={onRevertApproved}
                className="px-2.5 py-1 rounded-lg border border-danger-border bg-danger-soft hover:bg-danger-soft text-[11px] font-bold text-danger flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Estornar lançamento</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={onReopen}
                className="px-2.5 py-1 rounded-lg border border-border bg-surface hover:bg-surface-raised text-[11px] font-semibold text-content-muted flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Mover p/ Pendentes</span>
              </button>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
