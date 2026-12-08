"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ListPlus } from "lucide-react";
import { toast } from "sonner";
import { createBujoTasksBatchAction } from "@/modules/bujo/actions";
import {
  parseAnnualTaskLines,
  parseMonthTaskLines,
} from "@/modules/bujo/task-batch-parser";

interface TaskBatchEntryProps {
  year: number;
  yearMonth?: string;
}

export function TaskBatchEntry({ year, yearMonth }: TaskBatchEntryProps) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(
    yearMonth ? Number(yearMonth.slice(5, 7)) : 1
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim() || isSubmitting) return;

    const specs = yearMonth
      ? parseMonthTaskLines(text, yearMonth, {
          defaultDay: null,
          defaultSource: "daily",
        })
      : parseAnnualTaskLines(text, year, {
          defaultMonth: selectedMonth,
          defaultDay: null,
          defaultSource: "annual_log",
        });

    if (specs.length === 0) return;

    setIsSubmitting(true);
    try {
      const result = await createBujoTasksBatchAction(
        specs.map((task, index) => ({
          id: `btask_${crypto.randomUUID()}`,
          date: task.date,
          year: task.year,
          month: task.month,
          title: task.title,
          source: task.source,
          sortOrder: Date.now() + index,
        }))
      );
      if (result.ids.length === 0) {
        toast.error("Nenhuma tarefa válida para cadastrar.");
        return;
      }
      setText("");
      toast.success(`${result.ids.length} tarefa(s) cadastrada(s).`);
      router.refresh();
    } catch (error) {
      console.error(error);
      toast.error("Erro ao cadastrar tarefas.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-border bg-surface-soft p-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={yearMonth ? "month-task-batch" : "annual-task-batch"}
          className="text-[11px] font-bold text-content"
        >
          Cadastro rápido em lote
        </label>
        {!yearMonth && (
          <label className="flex items-center gap-1.5 text-[11px] text-content-muted">
            Mês padrão
            <select
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(Number(event.target.value))}
              className="h-7 rounded border border-border bg-surface px-1.5 text-xs"
            >
              {Array.from({ length: 12 }, (_, index) => index + 1).map(
                (month) => (
                  <option key={month} value={month}>
                    {new Intl.DateTimeFormat("pt-BR", {
                      month: "long",
                    }).format(new Date(year, month - 1, 1))}
                  </option>
                )
              )}
            </select>
          </label>
        )}
      </div>
      <textarea
        id={yearMonth ? "month-task-batch" : "annual-task-batch"}
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={3}
        placeholder={
          yearMonth
            ? "Uma tarefa por linha. Ex.: 15 Pagar conta; 20/12 Consulta; ou texto sem data para o mês."
            : "Uma tarefa por linha. Ex.: Março: Revisar metas; 15/04 Entrega; ou texto simples no mês padrão."
        }
        className="w-full resize-y rounded-lg border border-border bg-surface p-2 text-xs text-content focus:outline-none focus:ring-2 focus:ring-brand"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-content-muted">
          Aceita datas por linha; tarefas sem data ficam no log mensal.
        </span>
        <button
          type="submit"
          disabled={!text.trim() || isSubmitting}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-brand-bg px-2.5 text-[11px] font-bold text-white disabled:opacity-50"
        >
          {isSubmitting ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ListPlus className="h-3 w-3" />
          )}
          Cadastrar tarefas
        </button>
      </div>
    </form>
  );
}
