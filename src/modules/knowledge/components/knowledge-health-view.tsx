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
      <div className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-[#141f17] flex items-center gap-2">
            <HeartPulse className="w-5 h-5 text-[#2d6a3e]" />
            <span>Saúde do Conhecimento & CRM Pessoal (RN-32)</span>
          </h2>
          <p className="text-xs text-[#526657]">
            Contatos críticos sem follow-up, radar de checkboxes abertos (ignorando kanban e código), notas órfãs (&gt; 7d) e higiene de assets/links
          </p>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-black border tabular-nums ${
            report.healthScore >= 80
              ? "bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]"
              : report.healthScore >= 60
              ? "bg-[#fff8e1] text-[#8d5500] border-[#ffe082]"
              : "bg-[#ffebee] text-[#9e1c1c] border-[#ef9a9a]"
          }`}
        >
          Saúde da Base: {report.healthScore}%
        </span>
      </div>

      {/* 5 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-[#7c3aed]" />
            <span>Contatos em Alerta</span>
          </div>
          <div className="text-xl font-black text-[#141f17] tabular-nums">
            {report.contacts.criticalCount + report.contacts.warningCount}
          </div>
          <div className="text-[10.5px] text-[#526657]">
            {report.contacts.criticalTotal} stakeholder(s) críticos
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <CheckSquare className="w-3.5 h-3.5 text-[#0284c7]" />
            <span>Checkboxes Abertos</span>
          </div>
          <div className="text-xl font-black text-[#141f17] tabular-nums">
            {report.checkboxes.totalOpen}
          </div>
          <div className="text-[10.5px] text-[#526657]">
            em {report.checkboxes.notesWithOpenCount} nota(s) ativas
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <FileWarning className="w-3.5 h-3.5 text-[#d97706]" />
            <span>Notas Órfãs (&gt; 7d)</span>
          </div>
          <div className="text-xl font-black text-[#141f17] tabular-nums">
            {report.orphans.total}
          </div>
          <div className="text-[10.5px] text-[#526657]">
            sem vínculo estrutural
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <Link2Off className="w-3.5 h-3.5 text-[#dc2626]" />
            <span>Links Quebrados</span>
          </div>
          <div className="text-xl font-black text-[#141f17] tabular-nums">
            {report.brokenLinks.total}
          </div>
          <div className="text-[10.5px] text-[#526657]">
            bujo_entity_links sem destino
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <HardDrive className="w-3.5 h-3.5 text-[#526657]" />
            <span>Assets Órfãos</span>
          </div>
          <div className="text-xl font-black text-[#141f17] tabular-nums">
            {report.orphanAssets.total}
          </div>
          <div className="text-[10.5px] text-[#526657]">
            {(report.orphanAssets.totalBytes / 1_048_576).toFixed(2)} MB não usados
          </div>
        </div>
      </div>

      {/* Contacts CRM + Open Checkboxes Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
              CRM Pessoal & Follow-up de Contatos ({report.contacts.total})
            </h3>
            <p className="text-[11px] text-[#526657]">
              Stakeholders críticos: atenção &gt; 30d / alerta &gt; 60d (vazio = atenção) • Demais: &gt; 60d / &gt; 90d
            </p>
          </div>
          {report.contacts.items.length === 0 ? (
            <p className="text-xs text-[#526657]">
              Nenhuma nota do tipo contato cadastrada.
            </p>
          ) : (
            <div className="divide-y divide-[#eef2ef] max-h-80 overflow-y-auto pr-1">
              {report.contacts.items.map((c) => (
                <NavLink
                  key={c.id}
                  href={`/notas/${c.slug}`}
                  className="py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#f8faf8] px-2 rounded-lg"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#141f17] flex items-center gap-1.5 truncate">
                      <span className="truncate">{c.title}</span>
                      {c.isCritical && (
                        <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 text-[9.5px] font-extrabold shrink-0">
                          Crítico
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-[#526657] truncate">
                      {c.linkedSystemsOrProjects.length > 0
                        ? `Stakeholder em: ${c.linkedSystemsOrProjects.join(", ")}`
                        : "Contato geral"}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                      c.status === "critical"
                        ? "bg-[#ffebee] text-[#9e1c1c] border-[#ef9a9a]"
                        : c.status === "warning"
                        ? "bg-[#fff8e1] text-[#8d5500] border-[#ffe082]"
                        : "bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]"
                    }`}
                  >
                    {c.statusLabel}
                  </span>
                </NavLink>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
              Radar de Checkboxes `- [ ]` em Aberto ({report.checkboxes.totalOpen})
            </h3>
            <p className="text-[11px] text-[#526657]">
              Ignora notas arquivadas, quadros kanban e blocos de código (RN-32)
            </p>
          </div>
          {report.checkboxes.items.length === 0 ? (
            <p className="text-xs text-[#1b5e20] font-semibold py-4">
              Nenhum checkbox pendente perdido nas suas notas ativas!
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {report.checkboxes.items.slice(0, 15).map((item) => (
                <div
                  key={item.noteId}
                  className="p-2.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <NavLink
                      href={`/notas/${item.slug}`}
                      className="font-bold text-[#141f17] hover:text-[#2d6a3e] hover:underline truncate"
                    >
                      {item.title}
                    </NavLink>
                    <span className="px-2 py-0.5 rounded-full bg-[#e0f2fe] text-[#0369a1] text-[10px] font-extrabold shrink-0">
                      {item.openCount} pendente(s)
                    </span>
                  </div>
                  <ul className="space-y-0.5 text-[11px] text-[#4e6153] pl-3 list-disc">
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
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
              Notas Órfãs (&gt; 7 dias sem vínculo estrutural — {report.orphans.total})
            </h3>
            <p className="text-[11px] text-[#526657]">
              Tags soltas (#tag) não contam como vínculo; conecte via [[wikilink]] ou propriedade tipada
            </p>
          </div>
          {report.orphans.items.length === 0 ? (
            <p className="text-xs text-[#1b5e20] font-semibold">
              Nenhuma nota órfã antiga detectada!
            </p>
          ) : (
            <div className="divide-y divide-[#eef2ef] max-h-64 overflow-y-auto pr-1">
              {report.orphans.items.slice(0, 20).map((o) => (
                <NavLink
                  key={o.id}
                  href={`/notas/${o.slug}`}
                  className="py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#f8faf8] px-2 rounded-lg"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#141f17] truncate">
                      {o.title}
                    </div>
                    <div className="text-[10.5px] text-[#526657]">
                      {o.category} • tipo: {o.noteType}
                    </div>
                  </div>
                  <span className="text-[10.5px] font-bold text-[#8d5500] shrink-0 tabular-nums">
                    {o.ageDays}d sem link
                  </span>
                </NavLink>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
            Integridade de Links & Assets
          </h3>
          <div className="space-y-2 text-xs">
            <div className="p-3 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
              <div className="font-bold text-[#141f17]">
                Links Quebrados ({report.brokenLinks.total})
              </div>
              {report.brokenLinks.items.length === 0 ? (
                <p className="text-[11px] text-[#1b5e20]">
                  Todos os links estruturais apontam para notas ou datas válidas.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1 pt-1">
                  {report.brokenLinks.items.slice(0, 12).map((bl, idx) => (
                    <span
                      key={`${bl.sourceId}_${bl.targetSlug}_${idx}`}
                      className="px-2 py-0.5 rounded bg-[#ffebee] text-[#9e1c1c] text-[10px] font-mono"
                    >
                      {bl.targetSlug}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
              <div className="font-bold text-[#141f17]">
                Assets Não Referenciados ({report.orphanAssets.total})
              </div>
              {report.orphanAssets.items.length === 0 ? (
                <p className="text-[11px] text-[#1b5e20]">
                  Todos os arquivos anexados estão em uso.
                </p>
              ) : (
                <ul className="space-y-0.5 text-[11px] text-[#526657]">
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
