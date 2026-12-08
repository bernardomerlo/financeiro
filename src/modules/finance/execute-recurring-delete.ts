"use client";

import {
  deleteInstallmentGroupAction,
  deleteRecurringRuleAction,
  deleteTransactionsBatchAction,
  fetchInitialCashflowData,
} from "@/app/actions";
import { useCashflowStore } from "@/store/use-cashflow-store";
import type { RecurringDeleteTarget } from "./recurring-delete-utils";

/**
 * Executes bulk deletion of an installment group, recurring rule, or matched series
 * across both in-memory simulation state and the Turso database, then rehydrates store.
 */
export async function executeRecurringDeleteTarget(
  target: RecurringDeleteTarget
): Promise<{ deletedCount: number; message: string }> {
  const store = useCashflowStore.getState();

  if (target.kind === "installment_group") {
    if (target.isInMemory || target.groupId.startsWith("simgrp_")) {
      store.stageDeleteInstallmentGroup(target.groupId);
      return {
        deletedCount: target.count,
        message: `${target.count} parcelas simuladas removidas.`,
      };
    }
    const res = await deleteInstallmentGroupAction(target.groupId);
    const fresh = await fetchInitialCashflowData();
    store.hydrateFromServer(fresh);
    const count = res.deletedCount || target.count;
    return {
      deletedCount: count,
      message: `Todas as ${count} parcelas excluídas.`,
    };
  }

  if (target.kind === "recurring_rule") {
    await deleteRecurringRuleAction(target.ruleId, {
      deleteMaterializedTransactions: true,
    });
    const fresh = await fetchInitialCashflowData();
    store.hydrateFromServer(fresh);
    return {
      deletedCount: 1 + target.materializedIds.length,
      message: "Recorrência fixa excluída de todos os meses.",
    };
  }

  // matched_series
  if (target.isInMemory) {
    store.stageDeleteTransactionIds(target.ids);
    return {
      deletedCount: target.count,
      message: `${target.count} lançamentos simulados removidos.`,
    };
  }

  const dbIds = target.ids.filter((id) => !id.startsWith("sim_"));
  const simIds = target.ids.filter((id) => id.startsWith("sim_"));
  if (simIds.length > 0) {
    store.stageDeleteTransactionIds(simIds);
  }
  let deletedDbCount = 0;
  if (dbIds.length > 0) {
    const res = await deleteTransactionsBatchAction(dbIds);
    deletedDbCount = res.deletedCount;
    const fresh = await fetchInitialCashflowData();
    store.hydrateFromServer(fresh);
  }
  const totalDeleted = deletedDbCount + simIds.length;
  return {
    deletedCount: totalDeleted,
    message: `${totalDeleted} lançamentos recorrentes excluídos.`,
  };
}
