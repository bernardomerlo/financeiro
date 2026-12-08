"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FlaskConical, Check, RotateCcw, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SPRING_SNAPPY } from "@/core/components/motion-primitives";
import { useCashflowStore } from "@/store/use-cashflow-store";
import { commitStagedChangesAction, fetchInitialCashflowData } from "@/app/actions";
import { formatBRL } from "@/lib/format";

interface SimulationFloatingBarProps {
  simulationImpact: number;
}

export function SimulationFloatingBar({ simulationImpact }: SimulationFloatingBarProps) {
  const [isSaving, setIsSaving] = useState(false);
  const {
    stagedTransactions,
    stagedOverrides,
    stagedDeletedTxIds,
    includeSimulations,
    toggleIncludeSimulations,
    discardAllStagedChanges,
    hydrateFromServer,
  } = useCashflowStore();

  const totalPending =
    stagedTransactions.length + stagedOverrides.length + stagedDeletedTxIds.length;

  async function handleCommit() {
    setIsSaving(true);
    try {
      await commitStagedChangesAction({
        stagedTransactions,
        stagedOverrides,
        stagedDeletedTxIds,
      });
      const fresh = await fetchInitialCashflowData();
      discardAllStagedChanges();
      hydrateFromServer(fresh);
      toast.success("Alterações salvas.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao salvar.");
    } finally {
      setIsSaving(false);
    }
  }

  function handleDiscard() {
    discardAllStagedChanges();
    toast.info("Simulação descartada.");
  }

  return (
    <AnimatePresence>
      {totalPending > 0 && (
        <div className="fixed bottom-[76px] lg:bottom-3 left-0 right-0 z-40 flex justify-center px-3 pointer-events-none">
          <motion.div
            key="simulation-floating-bar"
            initial={{ y: 24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96 }}
            transition={SPRING_SNAPPY}
            className="pointer-events-auto w-full sm:w-auto max-w-[95vw]"
          >
            <div className="bg-[#141f17] text-white px-3 py-2 rounded-xl lg:rounded-lg shadow-lg border border-[#2d4a35] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 text-xs tabular-nums">
              <div className="flex items-center gap-2 min-w-0">
                <FlaskConical className="w-3.5 h-3.5 text-[#ffd966] shrink-0" />
                <span className="font-semibold truncate">
                  Simulação ({totalPending}): {formatBRL(simulationImpact, true)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 ml-auto shrink-0">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={toggleIncludeSimulations}
                  className="h-8 lg:h-7 px-2 rounded bg-surface-glass/10 hover:bg-surface/20 text-white flex items-center gap-1 cursor-pointer"
                  aria-label={includeSimulations ? "Ocultar simulação" : "Mostrar simulação"}
                >
                  {includeSimulations ? (
                    <Eye className="w-3.5 h-3.5 text-[#93c47d]" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-[#ffd966]" />
                  )}
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={handleDiscard}
                  disabled={isSaving}
                  className="h-8 lg:h-7 px-2.5 rounded bg-surface-glass/10 hover:bg-[#cc0000] text-white flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Descartar</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={handleCommit}
                  disabled={isSaving}
                  className="h-8 lg:h-7 px-3 rounded bg-[#38761d] hover:bg-[#2b5c16] text-white font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Salvar</span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
