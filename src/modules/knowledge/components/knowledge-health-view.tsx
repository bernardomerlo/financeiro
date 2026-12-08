"use client";

import React from "react";
import {
  CheckSquare,
  FileWarning,
  HardDrive,
  HeartPulse,
  Link2Off,
  UserCheck,
} from "lucide-react";
import { NavLink } from "@/core/components/nav-link";
import type { KnowledgeHealthReport } from "../health-analytics";

export function KnowledgeHealthView({
  report,
}: {
  report: KnowledgeHealthReport;
}) {
  return (
    <div className="space-y-4">
      {/* Header KPI Strip */}
      <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-content flex items-center gap-2">
            <HeartPulse className="w-5 h-5 text-brand" />
            <span>Saúde do Conhecimento & CRM Pessoal (RN-32)</span>
          </h2>
          <p className="text-xs text-content-muted">
            Contatos críticos sem follow-up, radar de checkboxes abertos (ignorando kanban e código), notas órfãs (&gt; 7d) e higiene de assets/links
          </p>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-black border tabular-nums ${
            report.healthScore >= 80
              ? "bg-success-soft text-success border-success-border"
              : report.healthScore >= 60
              ? "bg-warning-soft text-warning border-warning-border"
              : "bg-danger-soft text-danger border-danger-border"
          }`}
        >
          Saúde da Base: {report.healthScore}%
        </span>
      </div>

      {/* 5 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-purple" />
            <span>Contatos em Alerta</span>
          </div>
          <div className="text-xl font-black text-content tabular-nums">
            {report.contacts.criticalCount + report.contacts.warningCount}
          </div>
          <div className="text-[10.5px] text-content-muted">
            {report.contacts.criticalTotal} stakeholder(s) críticos
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center gap-1">
            <CheckSquare className="w-3.5 h-3.5 text-info" />
            <span>Checkboxes Abertos</span>
          </div>
          <div className="text-xl font-black text-content tabular-nums">
            {report.checkboxes.totalOpen}
          </div>
          <div className="text-[10.5px] text-content-muted">
            em {report.checkboxes.notesWithOpenCount} nota(s) ativas
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center gap-1">
            <FileWarning className="w-3.5 h-3.5 text-warning" />
            <span>Notas Órfãs (&gt; 7d)</span>
          </div>
          <div className="text-xl font-black text-content tabular-nums">
            {report.orphans.total}
          </div>
          <div className="text-[10.5px] text-content-muted">
            sem vínculo estrutural
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center gap-1">
            <Link2Off className="w-3.5 h-3.5 text-[#dc2626]" />
            <span>Links Quebrados</span>
          </div>
          <div className="text-xl font-black text-content tabular-nums">
            {report.brokenLinks.total}
          </div>
          <div className="text-[10.5px] text-content-muted">
            bujo_entity_links sem destino
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center gap-1">
            <HardDrive className="w-3.5 h-3.5 text-content-muted" />
            <span>Assets Órfãos</span>
          </div>
          <div className="text-xl font-black text-content tabular-nums">
            {report.orphanAssets.total}
          </div>
          <div className="text-[10.5px] text-content-muted">
            {(report.orphanAssets.totalBytes / 1_048_576).toFixed(2)} MB não usados
          </div>
        </div>
      </div>

      {/* Contacts CRM + Open Checkboxes Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
              CRM Pessoal & Follow-up de Contatos ({report.contacts.total})
            </h3>
            <p className="text-[11px] text-content-muted">
              Stakeholders críticos: atenção &gt; 30d / alerta &gt; 60d (vazio = atenção) • Demais: &gt; 60d / &gt; 90d
            </p>
          </div>
          {report.contacts.items.length === 0 ? (
            <p className="text-xs text-content-muted">
              Nenhuma nota do tipo contato cadastrada.
            </p>
          ) : (
            <div className="divide-y divide-[#eef2ef] max-h-80 overflow-y-auto pr-1">
              {report.contacts.items.map((c) => (
                <NavLink
                  key={c.id}
                  href={`/notas/${c.slug}`}
                  className="py-2 flex items-center justify-between gap-2 text-xs hover:bg-surface-soft px-2 rounded-lg"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-content flex items-center gap-1.5 truncate">
                      <span className="truncate">{c.title}</span>
                      {c.isCritical && (
                        <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 text-[9.5px] font-extrabold shrink-0">
                          Crítico
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-content-muted truncate">
                      {c.linkedSystemsOrProjects.length > 0
                        ? `Stakeholder em: ${c.linkedSystemsOrProjects.join(", ")}`
                        : "Contato geral"}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                      c.status === "critical"
                        ? "bg-danger-soft text-danger border-danger-border"
                        : c.status === "warning"
                        ? "bg-warning-soft text-warning border-warning-border"
                        : "bg-success-soft text-success border-success-border"
                    }`}
                  >
                    {c.statusLabel}
                  </span>
                </NavLink>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
              Radar de Checkboxes `- [ ]` em Aberto ({report.checkboxes.totalOpen})
            </h3>
            <p className="text-[11px] text-content-muted">
              Ignora notas arquivadas, quadros kanban e blocos de código (RN-32)
            </p>
          </div>
          {report.checkboxes.items.length === 0 ? (
            <p className="text-xs text-success font-semibold py-4">
              Nenhum checkbox pendente perdido nas suas notas ativas!
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {report.checkboxes.items.slice(0, 15).map((item) => (
                <div
                  key={item.noteId}
                  className="p-2.5 rounded-xl bg-surface-soft border border-border-soft space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <NavLink
                      href={`/notas/${item.slug}`}
                      className="font-bold text-content hover:text-brand hover:underline truncate"
                    >
                      {item.title}
                    </NavLink>
                    <span className="px-2 py-0.5 rounded-full bg-info-soft text-info text-[10px] font-extrabold shrink-0">
                      {item.openCount} pendente(s)
                    </span>
                  </div>
                  <ul className="space-y-0.5 text-[11px] text-content-muted pl-3 list-disc">
                    {item.samples.map((s, idx) => (
                      <li key={idx} className="truncate">
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Orphan Notes & Broken Links / Orphan Assets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
              Notas Órfãs (&gt; 7 dias sem vínculo estrutural — {report.orphans.total})
            </h3>
            <p className="text-[11px] text-content-muted">
              Tags soltas (#tag) não contam como vínculo; conecte via [[wikilink]] ou propriedade tipada
            </p>
          </div>
          {report.orphans.items.length === 0 ? (
            <p className="text-xs text-success font-semibold">
              Nenhuma nota órfã antiga detectada!
            </p>
          ) : (
            <div className="divide-y divide-[#eef2ef] max-h-64 overflow-y-auto pr-1">
              {report.orphans.items.slice(0, 20).map((o) => (
                <NavLink
                  key={o.id}
                  href={`/notas/${o.slug}`}
                  className="py-2 flex items-center justify-between gap-2 text-xs hover:bg-surface-soft px-2 rounded-lg"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-content truncate">
                      {o.title}
                    </div>
                    <div className="text-[10.5px] text-content-muted">
                      {o.category} • tipo: {o.noteType}
                    </div>
                  </div>
                  <span className="text-[10.5px] font-bold text-warning shrink-0 tabular-nums">
                    {o.ageDays}d sem link
                  </span>
                </NavLink>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
            Integridade de Links & Assets
          </h3>
          <div className="space-y-2 text-xs">
            <div className="p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1">
              <div className="font-bold text-content">
                Links Quebrados ({report.brokenLinks.total})
              </div>
              {report.brokenLinks.items.length === 0 ? (
                <p className="text-[11px] text-success">
                  Todos os links estruturais apontam para notas ou datas válidas.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1 pt-1">
                  {report.brokenLinks.items.slice(0, 12).map((bl, idx) => (
                    <span
                      key={`${bl.sourceId}_${bl.targetSlug}_${idx}`}
                      className="px-2 py-0.5 rounded bg-danger-soft text-danger text-[10px] font-mono"
                    >
                      {bl.targetSlug}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1">
              <div className="font-bold text-content">
                Assets Não Referenciados ({report.orphanAssets.total})
              </div>
              {report.orphanAssets.items.length === 0 ? (
                <p className="text-[11px] text-success">
                  Todos os arquivos anexados estão em uso.
                </p>
              ) : (
                <ul className="space-y-0.5 text-[11px] text-content-muted">
                  {report.orphanAssets.items.slice(0, 8).map((a) => (
                    <li key={a.id} className="truncate">
                      {a.filename} ({(a.sizeBytes / 1024).toFixed(0)} KB)
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
