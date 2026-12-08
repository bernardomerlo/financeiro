"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Compass,
  Filter,
  Loader2,
  Maximize2,
  Moon,
  Network,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { startNavProgress } from "@/core/lib/nav-progress-bus";
import { useThemePreference } from "@/core/components/theme-provider";
import {
  GRAPH_GROUP_META,
  type GraphNodeGroup,
  type HubGraphNode,
  type HubGraphPayload,
} from "@/modules/knowledge/graph-builder";
import {
  PixiGraphStage,
  type HoverInfo,
} from "./node-graph/pixi-graph-stage";

interface KnowledgeGraphViewProps {
  mode?: "global" | "local";
  focusNodeId?: string;
  initialFocusSlug?: string;
  onExpandLocalToGlobal?: (nodeId: string) => void;
  className?: string;
}

const ALL_GROUPS = Object.keys(GRAPH_GROUP_META) as GraphNodeGroup[];

export function KnowledgeGraphView({
  mode = "global",
  focusNodeId,
  initialFocusSlug,
  onExpandLocalToGlobal,
  className = "",
}: KnowledgeGraphViewProps) {
  const router = useRouter();
  const isLocal = mode === "local";
  const { resolvedTheme } = useThemePreference();

  const [graphData, setGraphData] = useState<HubGraphPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive Controls (filters start closed on SSR & mobile < 768px)
  const [graphThemeOverride, setGraphThemeOverride] = useState<boolean | null>(
    null
  );
  const darkTheme = graphThemeOverride ?? resolvedTheme === "dark";
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [localDepth, setLocalDepth] = useState<1 | 2>(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [showBujo, setShowBujo] = useState(true);
  const [showBooks, setShowBooks] = useState(true);
  const [showTags, setShowTags] = useState(!isLocal);
  const [showOrphans, setShowOrphans] = useState(!isLocal);
  const [showArrows, setShowArrows] = useState(false);
  const [hiddenGroups, setHiddenGroups] = useState<Set<GraphNodeGroup>>(
    () => new Set()
  );

  useEffect(() => {
    setGraphThemeOverride(null);
  }, [resolvedTheme]);

  // Physics Tuning (Matter.js force-field + springs + center/repulsion)
  const [repelStrength, setRepelStrength] = useState(isLocal ? 380 : 520);
  const [linkDistance, setLinkDistance] = useState(isLocal ? 65 : 75);
  const [centerStrength, setCenterStrength] = useState(0.035);

  // Selection & Hover state
  const [selectedNode, setSelectedNode] = useState<HubGraphNode | null>(null);
  const [hoveredNodeInfo, setHoveredNodeInfo] = useState<HoverInfo | null>(null);

  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PixiGraphStage | null>(null);
  const lastSyncedRef = useRef<{
    stage: PixiGraphStage | null;
    graph: { nodes: HubGraphNode[]; edges: HubGraphPayload["edges"] } | null;
    modeKey: string;
  }>({
    stage: null,
    graph: null,
    modeKey: "",
  });

  // Open filters panel automatically on desktop (>= 768px) in global mode
  useEffect(() => {
    if (!isLocal && typeof window !== "undefined" && window.innerWidth >= 768) {
      setShowFiltersPanel(true);
    } else {
      setShowFiltersPanel(false);
    }
  }, [isLocal]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/knowledge/graph", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json?.ok && json?.graph) {
          setGraphData(json.graph as HubGraphPayload);
          setError(null);
        } else {
          setError(json?.error || "Erro ao carregar grafo.");
        }
      })
      .catch(() => {
        if (active) setError("Falha ao buscar grafo do Hub.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Compute filtered nodes & edges (Global or Local subgraph) with accurate degrees
  const filteredGraph = useMemo(() => {
    if (!graphData) return { nodes: [], edges: [] };

    const isNodeAllowed = (n: HubGraphNode) => {
      if (hiddenGroups.has(n.group)) return false;
      if (!showBujo && n.entityType === "bujo_day") return false;
      if (!showBooks && n.entityType === "book") return false;
      if (!showTags && n.entityType === "tag") return false;
      return true;
    };

    const allowedNodesMap = new Map<string, HubGraphNode>();
    for (const n of graphData.nodes) {
      if (isNodeAllowed(n)) allowedNodesMap.set(n.id, n);
    }

    let validEdges = graphData.edges.filter(
      (e) => allowedNodesMap.has(e.source) && allowedNodesMap.has(e.target)
    );

    if (isLocal && focusNodeId) {
      const center =
        allowedNodesMap.get(focusNodeId) ??
        graphData.nodes.find((n) => n.id === focusNodeId);
      if (!center) return { nodes: [], edges: [] };
      allowedNodesMap.set(center.id, center);

      // Re-include edges touching center even if center's group was hidden
      validEdges = graphData.edges.filter(
        (e) => allowedNodesMap.has(e.source) && allowedNodesMap.has(e.target)
      );

      const visited = new Set<string>([center.id]);
      let frontier = new Set<string>([center.id]);

      for (let hop = 0; hop < localDepth; hop++) {
        const nextFrontier = new Set<string>();
        for (const e of validEdges) {
          if (frontier.has(e.source) && !visited.has(e.target)) {
            visited.add(e.target);
            nextFrontier.add(e.target);
          }
          if (frontier.has(e.target) && !visited.has(e.source)) {
            visited.add(e.source);
            nextFrontier.add(e.source);
          }
        }
        frontier = nextFrontier;
      }

      const localEdges = validEdges.filter(
        (e) => visited.has(e.source) && visited.has(e.target)
      );
      const localDeg = new Map<string, number>();
      for (const e of localEdges) {
        localDeg.set(e.source, (localDeg.get(e.source) ?? 0) + 1);
        localDeg.set(e.target, (localDeg.get(e.target) ?? 0) + 1);
      }

      const localNodes = Array.from(visited)
        .map((id) => allowedNodesMap.get(id))
        .filter((x): x is HubGraphNode => Boolean(x))
        .map((n) => ({ ...n, degree: localDeg.get(n.id) ?? 0 }));

      return { nodes: localNodes, edges: localEdges };
    }

    // Global orphan filter
    const degMap = new Map<string, number>();
    for (const e of validEdges) {
      degMap.set(e.source, (degMap.get(e.source) ?? 0) + 1);
      degMap.set(e.target, (degMap.get(e.target) ?? 0) + 1);
    }

    let nodes = Array.from(allowedNodesMap.values());
    if (!showOrphans) {
      nodes = nodes.filter((n) => (degMap.get(n.id) ?? 0) > 0);
      const kept = new Set(nodes.map((n) => n.id));
      validEdges = validEdges.filter(
        (e) => kept.has(e.source) && kept.has(e.target)
      );
    }

    const finalDeg = new Map<string, number>();
    for (const e of validEdges) {
      finalDeg.set(e.source, (finalDeg.get(e.source) ?? 0) + 1);
      finalDeg.set(e.target, (finalDeg.get(e.target) ?? 0) + 1);
    }

    return {
      nodes: nodes.map((n) => ({ ...n, degree: finalDeg.get(n.id) ?? 0 })),
      edges: validEdges,
    };
  }, [
    graphData,
    hiddenGroups,
    showBujo,
    showBooks,
    showTags,
    showOrphans,
    isLocal,
    focusNodeId,
    localDepth,
  ]);

  // Select initial focused node when opening Global Graph from a specific note
  useEffect(() => {
    if (!graphData || isLocal || !initialFocusSlug) return;
    const found =
      filteredGraph.nodes.find((n) => n.slug === initialFocusSlug) ??
      graphData.nodes.find((n) => n.slug === initialFocusSlug);
    if (found) {
      setSelectedNode(found);
    }
  }, [graphData, initialFocusSlug, isLocal]); // eslint-disable-line react-hooks/exhaustive-deps

  const searchLower = searchQuery.trim().toLowerCase();
  const matchingIds = useMemo(() => {
    if (!searchLower) return null;
    const set = new Set<string>();
    for (const n of filteredGraph.nodes) {
      if (
        n.label.toLowerCase().includes(searchLower) ||
        n.subtitle.toLowerCase().includes(searchLower)
      ) {
        set.add(n.id);
      }
    }
    return set;
  }, [filteredGraph.nodes, searchLower]);

  // Always derive selectedNeighbors purely from filteredGraph (fixes initialFocusSlug bug!)
  const selectedNeighbors = useMemo(() => {
    if (!selectedNode) return [];
    const nodeById = new Map(filteredGraph.nodes.map((n) => [n.id, n]));
    const neighborIds = new Set<string>();
    for (const e of filteredGraph.edges) {
      if (e.source === selectedNode.id && nodeById.has(e.target)) {
        neighborIds.add(e.target);
      } else if (e.target === selectedNode.id && nodeById.has(e.source)) {
        neighborIds.add(e.source);
      }
    }
    return Array.from(neighborIds)
      .map((id) => nodeById.get(id))
      .filter((n): n is HubGraphNode => Boolean(n))
      .slice(0, 14);
  }, [selectedNode, filteredGraph.nodes, filteredGraph.edges]);

  // Latest values ref so stage callbacks & mount effect never hold stale closures
  const latestRef = useRef({
    router,
    isLocal,
    focusNodeId,
    darkTheme,
    showArrows,
    matchingIds,
    selectedNodeId: selectedNode?.id ?? null,
    repelStrength,
    linkDistance,
    centerStrength,
    filteredGraph,
  });
  latestRef.current = {
    router,
    isLocal,
    focusNodeId,
    darkTheme,
    showArrows,
    matchingIds,
    selectedNodeId: selectedNode?.id ?? null,
    repelStrength,
    linkDistance,
    centerStrength,
    filteredGraph,
  };

  // Mount PixiGraphStage strictly once data is loaded and the host container is in the DOM
  const stageReady = !loading && !error && graphData !== null;

  useEffect(() => {
    if (!stageReady) return;
    const host = stageHostRef.current;
    if (!host) return;

    const snap = latestRef.current;
    const stage = new PixiGraphStage({
      container: host,
      physics: {
        repelStrength: snap.repelStrength,
        linkDistance: snap.linkDistance,
        centerStrength: snap.centerStrength,
      },
      visual: {
        darkTheme: snap.darkTheme,
        showArrows: snap.showArrows,
        matchingIds: snap.matchingIds,
        selectedNodeId: snap.selectedNodeId,
        isLocal: snap.isLocal,
        focusNodeId: snap.focusNodeId,
      },
      callbacks: {
        onNodeClick: (node) => {
          const curr = latestRef.current;
          if (curr.isLocal && node.href && node.id !== curr.focusNodeId) {
            startNavProgress("graph-local-click");
            curr.router.push(node.href);
          } else {
            setSelectedNode(node);
          }
        },
        onNodeDoubleClick: (node) => {
          if (node.href) {
            startNavProgress("graph-dblclick");
            latestRef.current.router.push(node.href);
          }
        },
        onBackgroundClick: () => {
          setSelectedNode(null);
        },
        onHoverChange: (info) => {
          setHoveredNodeInfo(info);
        },
      },
    });

    stageRef.current = stage;
    const modeKey = `${snap.isLocal ? "local" : "global"}:${snap.focusNodeId ?? ""}`;
    stage.setGraph(snap.filteredGraph.nodes, snap.filteredGraph.edges, {
      preservePositions: false,
      isLocal: snap.isLocal,
      focusNodeId: snap.focusNodeId,
      autoFit: true,
    });
    lastSyncedRef.current = {
      stage,
      graph: snap.filteredGraph,
      modeKey,
    };

    void stage.init();

    return () => {
      if (stageRef.current === stage) {
        stageRef.current = null;
      }
      stage.destroy();
    };
  }, [stageReady]);

  // Sync filtered nodes/edges into the running Matter.js world without recreating WebGL
  useEffect(() => {
    const stage = stageRef.current;
    if (!stageReady || !stage) return;

    const modeKey = `${isLocal ? "local" : "global"}:${focusNodeId ?? ""}`;
    const last = lastSyncedRef.current;
    if (
      last.stage === stage &&
      last.graph === filteredGraph &&
      last.modeKey === modeKey
    ) {
      return;
    }

    const modeChanged = last.modeKey !== modeKey;
    stage.setGraph(filteredGraph.nodes, filteredGraph.edges, {
      preservePositions: !modeChanged,
      isLocal,
      focusNodeId,
      autoFit: modeChanged || isLocal,
    });

    lastSyncedRef.current = {
      stage,
      graph: filteredGraph,
      modeKey,
    };
  }, [stageReady, filteredGraph, isLocal, focusNodeId]);

  // Sync visual state (theme, arrows, search highlights, selection)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stageReady || !stage) return;
    stage.setVisualState({
      darkTheme,
      showArrows,
      matchingIds,
      selectedNodeId: selectedNode?.id ?? null,
      isLocal,
      focusNodeId,
    });
  }, [
    stageReady,
    darkTheme,
    showArrows,
    matchingIds,
    selectedNode,
    isLocal,
    focusNodeId,
  ]);

  // Sync live Matter.js physics sliders
  useEffect(() => {
    const stage = stageRef.current;
    if (!stageReady || !stage) return;
    stage.updatePhysicsParams({
      repelStrength,
      linkDistance,
      centerStrength,
    });
  }, [stageReady, repelStrength, linkDistance, centerStrength]);

  const toggleGroup = (g: GraphNodeGroup) => {
    setHiddenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  };

  if (loading) {
    return (
      <div
        className={`rounded-2xl border border-[#25362c] bg-[#0d1410] text-[#d8e6dc] flex items-center justify-center gap-2 ${
          isLocal
            ? "h-72"
            : "h-[calc(100dvh-155px)] min-h-[420px] sm:min-h-[560px]"
        } ${className}`}
      >
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
        <span className="text-xs font-semibold">
          Construindo grafo de conexões do Hub...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-xs font-semibold text-red-700">
        {error}
      </div>
    );
  }

  const wrapperWidth = stageWrapperRef.current?.clientWidth ?? 500;
  const wrapperHeight = stageWrapperRef.current?.clientHeight ?? 400;

  return (
    <div
      className={`relative rounded-2xl border overflow-hidden select-none max-w-full min-w-0 ${
        darkTheme
          ? "border-[#25362c] bg-[#0d1410] text-[#e2efe6]"
          : "border-border bg-surface-soft text-content"
      } ${
        isLocal
          ? "h-72"
          : "h-[calc(100dvh-155px)] min-h-[420px] sm:min-h-[560px]"
      } ${className}`}
    >
      {/* Interactive Pixi.js v8 + Matter.js Stage Wrapper */}
      <div ref={stageWrapperRef} className="w-full h-full relative">
        <div
          ref={stageHostRef}
          className="w-full h-full relative touch-none"
          aria-label={isLocal ? "Grafo local da nota" : "Grafo de conexões do Hub"}
        />

        {/* Empty filter notice */}
        {filteredGraph.nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 z-10">
            <div className="rounded-xl border border-white/10 bg-black/55 px-3.5 py-2 text-center text-[11px] font-semibold text-emerald-100 backdrop-blur-md">
              Nenhum nó visível com os filtros atuais.
            </div>
          </div>
        )}

        {/* Top-Left Toolbar */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5 z-10 max-w-[calc(100%-156px)] sm:max-w-none">
          {isLocal ? (
            <>
              <div
                title="Grafo Local"
                className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/55 backdrop-blur-md text-white text-[10.5px] font-bold border border-white/10 shrink-0"
              >
                <Network className="w-3 h-3 text-emerald-400" />
                <span>Grafo Local</span>
              </div>
              <div className="inline-flex items-center rounded-lg bg-black/55 backdrop-blur-md p-0.5 border border-white/10 text-[10px] font-bold text-white shrink-0">
                {([1, 2] as const).map((depth) => {
                  const active = localDepth === depth;
                  return (
                    <button
                      key={depth}
                      type="button"
                      onClick={() => setLocalDepth(depth)}
                      className={`relative px-1.5 py-0.5 rounded cursor-pointer transition-opacity ${
                        active ? "text-white" : "opacity-70 hover:opacity-100"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="graph-local-depth-pill"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 32,
                          }}
                          className="absolute inset-0 rounded bg-emerald-600"
                        />
                      )}
                      <span className="relative z-10">
                        {depth === 1 ? "1 salto" : "2 saltos"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowFiltersPanel((v) => !v)}
              className={`h-8 px-2.5 sm:px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 backdrop-blur-md cursor-pointer transition-colors ${
                darkTheme
                  ? "bg-[#17241c]/90 border-[#2e4336] text-white hover:bg-[#1f3126]"
                  : "bg-surface/90 border-border text-content hover:bg-surface"
              }`}
            >
              <Filter className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">Filtros &amp; Grupos</span>
              <span className="sm:hidden">Filtros</span>
            </button>
          )}

          {!isLocal && (
            <div className="hidden sm:flex h-8 px-3 rounded-xl border text-xs font-semibold items-center gap-2 backdrop-blur-md bg-black/45 border-white/10 text-emerald-100 tabular-nums">
              <span>{filteredGraph.nodes.length} nós</span>
              <span className="opacity-40">•</span>
              <span>{filteredGraph.edges.length} conexões</span>
            </div>
          )}
        </div>

        {/* Top-Right Zoom / Theme / Expand Controls */}
        <div className="absolute top-3 right-3 flex items-center gap-1 z-10">
          {!isLocal && (
            <button
              type="button"
              onClick={() => setGraphThemeOverride(!darkTheme)}
              title={darkTheme ? "Tema claro" : "Tema escuro (Obsidian)"}
              className="w-8 h-8 rounded-xl bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md transition-colors"
            >
              {darkTheme ? (
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => stageRef.current?.zoomBy(1.24)}
            title="Aproximar"
            className="w-7 h-7 rounded-lg bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => stageRef.current?.zoomBy(0.8)}
            title="Afastar"
            className="w-7 h-7 rounded-lg bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => stageRef.current?.fitView(true)}
            title="Centralizar grafo"
            className="w-7 h-7 rounded-lg bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md transition-colors"
          >
            <Compass className="w-3.5 h-3.5" />
          </button>
          {isLocal && focusNodeId && onExpandLocalToGlobal && (
            <button
              type="button"
              onClick={() => onExpandLocalToGlobal(focusNodeId)}
              title="Abrir no Grafo Global"
              className="h-7 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
              <span className="hidden sm:inline">Expandir</span>
            </button>
          )}
        </div>

        {/* Hover Floating Tooltip */}
        <AnimatePresence>
          {hoveredNodeInfo && (
            <motion.div
              key="graph-hover-tooltip"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.12, ease: "easeOut" }}
              style={{
                left: Math.min(
                  Math.max(12, wrapperWidth - 216),
                  Math.max(12, hoveredNodeInfo.screenX + 14)
                ),
                top: Math.min(
                  Math.max(44, wrapperHeight - 110),
                  Math.max(44, hoveredNodeInfo.screenY - 12)
                ),
              }}
              className="pointer-events-none absolute z-20 w-52 max-w-[calc(100%-24px)] rounded-xl border border-white/15 bg-[#121c16]/95 text-white p-2.5 shadow-xl backdrop-blur-md space-y-1"
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      GRAPH_GROUP_META[hoveredNodeInfo.node.group]?.color,
                  }}
                />
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 truncate">
                  {GRAPH_GROUP_META[hoveredNodeInfo.node.group]?.label}
                </span>
              </div>
              <div className="text-xs font-extrabold leading-snug">
                {hoveredNodeInfo.node.label}
              </div>
              <div className="text-[10.5px] text-slate-300 truncate">
                {hoveredNodeInfo.node.subtitle}
              </div>
              <div className="text-[10px] text-emerald-400 font-semibold">
                {hoveredNodeInfo.node.degree} conexão(ões) •{" "}
                {isLocal ? "clique p/ abrir" : "2x clique p/ abrir"}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Global Mode Collapsible Obsidian Filter Panel */}
        <AnimatePresence>
          {!isLocal && showFiltersPanel && (
            <motion.aside
              key="graph-filters-panel"
              initial={{ opacity: 0, x: -16, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -16, scale: 0.98 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className={`absolute top-14 left-3 bottom-3 w-72 max-w-[calc(100%-24px)] rounded-2xl border shadow-2xl p-3.5 z-20 flex flex-col gap-3 overflow-y-auto thin-scroll backdrop-blur-md ${
                darkTheme
                  ? "bg-[#152019]/95 border-[#2c4033] text-[#e2efe6]"
                  : "bg-surface-glass border-border text-content"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Controle do Grafo</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowFiltersPanel(false)}
                  className="p-1 rounded-lg hover:bg-surface-glass/10 cursor-pointer"
                  aria-label="Fechar filtros"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Mobile stats summary inside drawer */}
              <div className="flex sm:hidden items-center justify-between text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-black/25 border border-white/10 tabular-nums">
                <span>{filteredGraph.nodes.length} nós</span>
                <span className="opacity-40">•</span>
                <span>{filteredGraph.edges.length} conexões</span>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 opacity-60 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Destacar nó no grafo..."
                  className={`w-full h-8 pl-8 pr-7 rounded-xl border text-xs focus:outline-none ${
                    darkTheme
                      ? "bg-[#0e1611] border-[#2c4033] text-white placeholder:text-slate-400"
                      : "bg-surface-soft border-border text-content"
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-2 opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Layers */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-70">
                  Camadas do Hub
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold">
                  {[
                    { label: "Dias BuJo", val: showBujo, set: setShowBujo },
                    { label: "Biblioteca", val: showBooks, set: setShowBooks },
                    { label: "Tags (#)", val: showTags, set: setShowTags },
                    { label: "Órfãs", val: showOrphans, set: setShowOrphans },
                    { label: "Setas", val: showArrows, set: setShowArrows },
                  ].map((opt) => (
                    <label
                      key={opt.label}
                      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border cursor-pointer min-w-0 ${
                        darkTheme
                          ? "border-[#2a3e31] bg-[#101914]"
                          : "border-border-soft bg-surface-soft"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={opt.val}
                        onChange={(e) => opt.set(e.target.checked)}
                        className="accent-emerald-500 shrink-0"
                      />
                      <span className="truncate">{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Color Groups */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-70">
                  Grupos (clique para ocultar)
                </div>
                <div className="space-y-1">
                  {ALL_GROUPS.map((g) => {
                    const meta = GRAPH_GROUP_META[g];
                    const count = graphData?.groupCounts[g] ?? 0;
                    if (count === 0) return null;
                    const isHidden = hiddenGroups.has(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleGroup(g)}
                        className={`w-full px-2 py-1 rounded-lg text-[11px] flex items-center justify-between cursor-pointer transition-opacity ${
                          isHidden ? "opacity-35 line-through" : "hover:bg-surface/5"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate font-semibold">
                            {meta.label}
                          </span>
                        </span>
                        <span className="text-[10px] opacity-70 tabular-nums">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Physics */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-70">
                    Física
                  </span>
                  <button
                    type="button"
                    onClick={() => stageRef.current?.reseed()}
                    className="text-[10.5px] font-bold text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reorganizar</span>
                  </button>
                </div>
                <label className="block text-[10.5px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>Repulsão</span>
                    <span className="tabular-nums">{repelStrength}</span>
                  </div>
                  <input
                    type="range"
                    min={180}
                    max={1100}
                    step={20}
                    value={repelStrength}
                    onChange={(e) => setRepelStrength(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </label>
                <label className="block text-[10.5px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>Distância</span>
                    <span className="tabular-nums">{linkDistance}</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={160}
                    step={5}
                    value={linkDistance}
                    onChange={(e) => setLinkDistance(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </label>
                <label className="block text-[10.5px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>Atração ao Centro</span>
                    <span className="tabular-nums">
                      {centerStrength.toFixed(3)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.005}
                    max={0.1}
                    step={0.005}
                    value={centerStrength}
                    onChange={(e) => setCenterStrength(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </label>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Global Mode Selected Node Inspector Card */}
        <AnimatePresence>
          {!isLocal && selectedNode && (
            <motion.div
              key="graph-node-inspector"
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className={`absolute bottom-3 inset-x-3 sm:inset-x-auto sm:right-3 sm:w-80 rounded-2xl border shadow-2xl p-3.5 z-20 space-y-2.5 backdrop-blur-md ${
                darkTheme
                  ? "bg-[#152019]/95 border-[#2c4033] text-[#e2efe6]"
                  : "bg-surface-glass border-border text-content"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor:
                          GRAPH_GROUP_META[selectedNode.group]?.color,
                      }}
                    />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      {GRAPH_GROUP_META[selectedNode.group]?.label}
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold truncate">
                    {selectedNode.label}
                  </h3>
                  <p className="text-[11px] opacity-75 truncate">
                    {selectedNode.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNode(null)}
                  className="p-1 rounded-lg hover:bg-surface-glass/10 cursor-pointer shrink-0"
                  aria-label="Fechar detalhes do nó"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {selectedNeighbors.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-white/10">
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-70">
                    Conectado a ({selectedNeighbors.length})
                  </div>
                  <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto thin-scroll">
                    {selectedNeighbors.map((nbr) => (
                      <button
                        key={nbr.id}
                        type="button"
                        onClick={() => {
                          setSelectedNode(nbr);
                          stageRef.current?.focusNode(nbr.id);
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border flex items-center gap-1 cursor-pointer transition-colors ${
                          darkTheme
                            ? "bg-[#101813] border-[#2c4033] hover:border-emerald-400"
                            : "bg-surface-soft border-border hover:border-brand"
                        }`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: GRAPH_GROUP_META[nbr.group]?.color,
                          }}
                        />
                        <span className="truncate max-w-[130px]">
                          {nbr.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedNode.href && (
                <button
                  type="button"
                  onClick={() => {
                    startNavProgress("graph-open-node");
                    router.push(selectedNode.href!);
                  }}
                  className="w-full h-8 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span className="truncate">Abrir {selectedNode.label}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
