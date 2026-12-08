"use client";

import React, { useMemo, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";

interface CanvasNode {
  id: string;
  type: string;
  text?: string;
  label?: string;
  file?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
}

interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  label?: string;
}

const CANVAS_COLORS: Record<string, string> = {
  "1": "#ffebee",
  "2": "#fff3e0",
  "3": "#fff9c4",
  "4": "#e8f5e9",
  "5": "#e0f2fe",
  "6": "#f3e8ff",
};

export function CanvasViewer({ rawJson }: { rawJson: string }) {
  const [zoom, setZoom] = useState(0.65);

  const parsed = useMemo(() => {
    try {
      const obj = JSON.parse(rawJson) as {
        nodes?: CanvasNode[];
        edges?: CanvasEdge[];
      };
      const nodes = obj.nodes ?? [];
      const edges = obj.edges ?? [];
      if (nodes.length === 0) return null;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const n of nodes) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.width);
        maxY = Math.max(maxY, n.y + n.height);
      }
      const pad = 40;
      const offsetX = -minX + pad;
      const offsetY = -minY + pad;
      const width = maxX - minX + pad * 2;
      const height = maxY - minY + pad * 2;
      const nodeMap = new Map(nodes.map((n) => [n.id, n]));

      return { nodes, edges, offsetX, offsetY, width, height, nodeMap };
    } catch {
      return null;
    }
  }, [rawJson]);

  if (!parsed) {
    return (
      <div className="p-4 rounded-xl border border-border bg-surface-soft text-xs text-content-muted">
        Não foi possível interpretar este arquivo Canvas.
      </div>
    );
  }

  return (
    <div className="space-y-2 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-content-muted">
          {parsed.nodes.length} nós • {parsed.edges.length} conexões
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.1).toFixed(2))))}
            className="h-7 px-2 rounded-lg border border-border bg-surface hover:bg-surface-raised cursor-pointer flex items-center gap-1"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 font-mono text-[11px] font-bold">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
            className="h-7 px-2 rounded-lg border border-border bg-surface hover:bg-surface-raised cursor-pointer flex items-center gap-1"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="w-full h-[65dvh] sm:h-[520px] overflow-auto rounded-xl border border-border bg-surface-soft p-2">
        <div
          style={{
            width: parsed.width * zoom,
            height: parsed.height * zoom,
            position: "relative",
          }}
        >
          <div
            style={{
              width: parsed.width,
              height: parsed.height,
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
              position: "relative",
            }}
          >
            <svg
              width={parsed.width}
              height={parsed.height}
              className="absolute inset-0 pointer-events-none"
            >
              {parsed.edges.map((e) => {
                const from = parsed.nodeMap.get(e.fromNode);
                const to = parsed.nodeMap.get(e.toNode);
                if (!from || !to) return null;
                const x1 = from.x + parsed.offsetX + from.width / 2;
                const y1 = from.y + parsed.offsetY + from.height / 2;
                const x2 = to.x + parsed.offsetX + to.width / 2;
                const y2 = to.y + parsed.offsetY + to.height / 2;
                return (
                  <line
                    key={e.id}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#6e8574"
                    strokeWidth={2}
                  />
                );
              })}
            </svg>

            {parsed.nodes.map((n) => {
              const isGroup = n.type === "group";
              const bg =
                (n.color && CANVAS_COLORS[n.color]) ||
                (isGroup ? "rgba(232,245,233,0.4)" : "#ffffff");

              return (
                <div
                  key={n.id}
                  style={{
                    position: "absolute",
                    left: n.x + parsed.offsetX,
                    top: n.y + parsed.offsetY,
                    width: n.width,
                    height: n.height,
                    backgroundColor: bg,
                  }}
                  className={`rounded-lg border p-2 text-xs overflow-auto ${
                    isGroup
                      ? "border-dashed border-border font-extrabold text-success"
                      : "border-border shadow-2xs text-content"
                  }`}
                >
                  <div className="whitespace-pre-wrap break-words">
                    {n.label || n.text || n.file || n.type}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
