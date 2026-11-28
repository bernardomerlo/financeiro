"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
import {
  GRAPH_GROUP_META,
  type GraphNodeGroup,
  type HubGraphEdge,
  type HubGraphNode,
  type HubGraphPayload,
} from "@/modules/knowledge/graph-builder";

interface SimNode extends HubGraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

interface KnowledgeGraphViewProps {
  mode?: "global" | "local";
  focusNodeId?: string;
  initialFocusSlug?: string;
  onExpandLocalToGlobal?: (nodeId: string) => void;
  className?: string;
}

const ALL_GROUPS = Object.keys(GRAPH_GROUP_META) as GraphNodeGroup[];

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export function KnowledgeGraphView({
  mode = "global",
  focusNodeId,
  initialFocusSlug,
  onExpandLocalToGlobal,
  className = "",
}: KnowledgeGraphViewProps) {
  const router = useRouter();
  const isLocal = mode === "local";

  const [graphData, setGraphData] = useState<HubGraphPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive Controls
  const [darkTheme, setDarkTheme] = useState(true);
  const [showFiltersPanel, setShowFiltersPanel] = useState(!isLocal);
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

  // Physics Tuning (mirroring user's Obsidian graph.json feel)
  const [repelStrength, setRepelStrength] = useState(isLocal ? 380 : 520);
  const [linkDistance, setLinkDistance] = useState(isLocal ? 65 : 75);
  const [centerStrength, setCenterStrength] = useState(0.035);
  const [simSeed, setSimSeed] = useState(0);

  // Selection & Hover state
  const [selectedNode, setSelectedNode] = useState<HubGraphNode | null>(null);
  const [hoveredNodeInfo, setHoveredNodeInfo] = useState<{
    node: HubGraphNode;
    screenX: number;
    screenY: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Mutable simulation refs for smooth 60fps animation without React re-renders
  const simNodesRef = useRef<SimNode[]>([]);
  const simNodeMapRef = useRef<Map<string, SimNode>>(new Map());
  const simEdgesRef = useRef<Array<{ source: SimNode; target: SimNode; kind: HubGraphEdge["kind"] }>>([]);
  const neighborMapRef = useRef<Map<string, Set<string>>>(new Map());

  const transformRef = useRef({ x: 0, y: 0, k: isLocal ? 1.1 : 0.72 });
  const hoveredIdRef = useRef<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const dragRef = useRef<{
    type: "pan" | "node" | null;
    node: SimNode | null;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    type: null,
    node: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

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

  // Compute filtered nodes & edges (Global or Local subgraph)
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
      const center = allowedNodesMap.get(focusNodeId) ??
        graphData.nodes.find((n) => n.id === focusNodeId);
      if (!center) return { nodes: [], edges: [] };
      allowedNodesMap.set(center.id, center);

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

      const localNodes = Array.from(visited)
        .map((id) => allowedNodesMap.get(id))
        .filter((x): x is HubGraphNode => Boolean(x));
      const localEdges = validEdges.filter(
        (e) => visited.has(e.source) && visited.has(e.target)
      );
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

    return { nodes, edges: validEdges };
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
    if (!graphData || isLocal) return;
    if (initialFocusSlug) {
      const found = graphData.nodes.find((n) => n.slug === initialFocusSlug);
      if (found) {
        setSelectedNode(found);
        selectedIdRef.current = found.id;
      }
    }
  }, [graphData, initialFocusSlug, isLocal]);

  // Initialize simulation nodes/edges when filteredGraph or simSeed changes
  useEffect(() => {
    const degMap = new Map<string, number>();
    const nbrMap = new Map<string, Set<string>>();

    for (const n of filteredGraph.nodes) {
      nbrMap.set(n.id, new Set());
    }
    for (const e of filteredGraph.edges) {
      degMap.set(e.source, (degMap.get(e.source) ?? 0) + 1);
      degMap.set(e.target, (degMap.get(e.target) ?? 0) + 1);
      nbrMap.get(e.source)?.add(e.target);
      nbrMap.get(e.target)?.add(e.source);
    }

    const prevPos = new Map(
      simNodesRef.current.map((n) => [n.id, { x: n.x, y: n.y }])
    );

    const groupAngleMap = new Map<GraphNodeGroup, number>();
    ALL_GROUPS.forEach((g, idx) => {
      groupAngleMap.set(g, (idx / ALL_GROUPS.length) * Math.PI * 2);
    });

    const simNodes: SimNode[] = filteredGraph.nodes.map((n) => {
      const existing = simSeed === 0 ? prevPos.get(n.id) : undefined;
      const deg = degMap.get(n.id) ?? 0;
      const isCenter = isLocal && n.id === focusNodeId;
      const angle =
        (groupAngleMap.get(n.group) ?? 0) + (hashSeed(n.id) - 0.5) * 0.9;
      const dist = isCenter
        ? 0
        : (isLocal ? 70 : 120) + hashSeed(n.id + "_r") * (isLocal ? 90 : 240);

      return {
        ...n,
        degree: deg,
        x: existing ? existing.x : Math.cos(angle) * dist,
        y: existing ? existing.y : Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        radius: isCenter
          ? 9
          : Math.min(12, Math.max(4.2, 4 + Math.sqrt(deg) * 1.35)),
      };
    });

    const nodeMap = new Map(simNodes.map((n) => [n.id, n]));
    const simEdges = filteredGraph.edges
      .map((e) => {
        const s = nodeMap.get(e.source);
        const t = nodeMap.get(e.target);
        return s && t ? { source: s, target: t, kind: e.kind } : null;
      })
      .filter(
        (x): x is { source: SimNode; target: SimNode; kind: HubGraphEdge["kind"] } =>
          Boolean(x)
      );

    simNodesRef.current = simNodes;
    simNodeMapRef.current = nodeMap;
    simEdgesRef.current = simEdges;
    neighborMapRef.current = nbrMap;
  }, [filteredGraph, simSeed, isLocal, focusNodeId]);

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

  // Physics + Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;
    let width = container.clientWidth || 600;
    let height = container.clientHeight || 400;

    const resize = () => {
      if (!container || !canvas) return;
      width = container.clientWidth || 600;
      height = container.clientHeight || 400;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const stepPhysics = () => {
      const nodes = simNodesRef.current;
      const edges = simEdgesRef.current;
      const count = nodes.length;
      if (count === 0) return;

      // Pairwise Coulomb repulsion (clamped for stability)
      for (let i = 0; i < count; i++) {
        const a = nodes[i];
        // Center attraction
        a.vx += -a.x * centerStrength * 0.14;
        a.vy += -a.y * centerStrength * 0.14;

        for (let j = i + 1; j < count; j++) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy + 16;
          if (distSq > 90000) continue; // spatial cutoff for speed
          const dist = Math.sqrt(distSq);
          const force = repelStrength / distSq;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }

      // Spring attraction along edges
      for (const e of edges) {
        const dx = e.target.x - e.source.x;
        const dy = e.target.y - e.source.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const diff = dist - linkDistance;
        const k = e.kind === "tag" ? 0.015 : 0.04;
        const fx = (dx / dist) * diff * k;
        const fy = (dy / dist) * diff * k;
        e.source.vx += fx;
        e.source.vy += fy;
        e.target.vx -= fx;
        e.target.vy -= fy;
      }

      // Integrate velocity with damping
      const dragged = dragRef.current.node;
      for (const n of nodes) {
        if (dragged && dragged.id === n.id) {
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        if (isLocal && n.id === focusNodeId) {
          n.vx *= 0.5;
          n.vy *= 0.5;
        } else {
          n.vx *= 0.84;
          n.vy *= 0.84;
        }
        // Speed cap
        const speed = Math.hypot(n.vx, n.vy);
        if (speed > 14) {
          n.vx = (n.vx / speed) * 14;
          n.vy = (n.vy / speed) * 14;
        }
        n.x += n.vx;
        n.y += n.vy;
      }
    };

    const draw = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Background
      ctx.fillStyle = darkTheme ? "#101813" : "#f7faf8";
      ctx.fillRect(0, 0, width, height);

      // Subtle grid dots on background
      const tr = transformRef.current;
      ctx.save();
      ctx.translate(width / 2 + tr.x, height / 2 + tr.y);
      ctx.scale(tr.k, tr.k);

      const activeId = hoveredIdRef.current ?? selectedIdRef.current;
      const activeNeighbors = activeId
        ? neighborMapRef.current.get(activeId) ?? new Set<string>()
        : null;

      // 1. Draw Edges
      for (const e of simEdgesRef.current) {
        const isConnectedToActive =
          activeId &&
          (e.source.id === activeId || e.target.id === activeId);
        const matchesSearch =
          !matchingIds ||
          matchingIds.has(e.source.id) ||
          matchingIds.has(e.target.id);

        let alpha = darkTheme ? 0.24 : 0.28;
        if (activeId) {
          alpha = isConnectedToActive ? 0.85 : 0.05;
        } else if (matchingIds && !matchesSearch) {
          alpha = 0.05;
        }

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = isConnectedToActive
          ? "#34d399"
          : e.kind === "reading"
          ? "#fb923c"
          : e.kind === "tag"
          ? "#2dd4bf"
          : darkTheme
          ? "#8fa698"
          : "#647a6c";
        ctx.lineWidth = (isConnectedToActive ? 1.8 : 0.9) / Math.max(0.5, tr.k * 0.85);

        ctx.beginPath();
        ctx.moveTo(e.source.x, e.source.y);
        ctx.lineTo(e.target.x, e.target.y);
        ctx.stroke();

        if (showArrows && (isConnectedToActive || tr.k > 0.75)) {
          const angle = Math.atan2(e.target.y - e.source.y, e.target.x - e.source.x);
          const arrowDist = e.target.radius + 4;
          const ax = e.target.x - Math.cos(angle) * arrowDist;
          const ay = e.target.y - Math.sin(angle) * arrowDist;
          const headLen = 5 / Math.max(0.6, tr.k * 0.8);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(
            ax - headLen * Math.cos(angle - Math.PI / 6),
            ay - headLen * Math.sin(angle - Math.PI / 6)
          );
          ctx.lineTo(
            ax - headLen * Math.cos(angle + Math.PI / 6),
            ay - headLen * Math.sin(angle + Math.PI / 6)
          );
          ctx.closePath();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fill();
        }
      }

      // 2. Draw Nodes
      for (const n of simNodesRef.current) {
        const isSelf = activeId === n.id;
        const isNbr = Boolean(activeNeighbors?.has(n.id));
        const isFocus = isLocal && n.id === focusNodeId;
        const isSearchMatch = !matchingIds || matchingIds.has(n.id);

        let alpha = 1;
        if (activeId && !isSelf && !isNbr) {
          alpha = 0.14;
        } else if (matchingIds && !isSearchMatch) {
          alpha = 0.14;
        }

        const color = GRAPH_GROUP_META[n.group]?.color || "#94a3b8";

        ctx.globalAlpha = alpha;

        // Outer halo for focused / hovered / selected / search match
        if (isSelf || isFocus || (matchingIds && isSearchMatch)) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + 4.5 / Math.max(0.7, tr.k), 0, Math.PI * 2);
          ctx.fillStyle = darkTheme
            ? "rgba(255,255,255,0.18)"
            : "rgba(45,106,62,0.2)";
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();

        ctx.lineWidth = (isSelf || isFocus ? 2 : 1) / Math.max(0.6, tr.k);
        ctx.strokeStyle = darkTheme ? "#0d1410" : "#ffffff";
        ctx.stroke();

        // Draw Label cleanly depending on zoom or highlight state
        const showLabel =
          isSelf ||
          isNbr ||
          isFocus ||
          (matchingIds && isSearchMatch) ||
          tr.k >= 0.9 ||
          (tr.k >= 0.55 && n.degree >= 3);

        if (showLabel) {
          const fontSize = Math.max(8, Math.min(13, 10.5 / Math.pow(tr.k, 0.35)));
          ctx.font = `${isSelf || isFocus ? "700" : "500"} ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillStyle = darkTheme ? "#e2efe6" : "#141f17";
          const labelText =
            n.label.length > 26 ? `${n.label.slice(0, 24)}…` : n.label;
          ctx.fillText(labelText, n.x, n.y + n.radius + 3 / Math.max(0.7, tr.k));
        }
      }

      ctx.restore();
      ctx.globalAlpha = 1;
    };

    const tick = () => {
      stepPhysics();
      draw();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [
    darkTheme,
    repelStrength,
    linkDistance,
    centerStrength,
    showArrows,
    matchingIds,
    isLocal,
    focusNodeId,
  ]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0, sx: 0, sy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const tr = transformRef.current;
    const wx = (sx - rect.width / 2 - tr.x) / tr.k;
    const wy = (sy - rect.height / 2 - tr.y) / tr.k;
    return { wx, wy, sx, sy };
  };

  const findNodeAt = (wx: number, wy: number): SimNode | null => {
    const hitPad = 6 / Math.max(0.5, transformRef.current.k);
    for (let i = simNodesRef.current.length - 1; i >= 0; i--) {
      const n = simNodesRef.current[i];
      if (Math.hypot(n.x - wx, n.y - wy) <= n.radius + hitPad) {
        return n;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(wx, wy);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (hit) {
      dragRef.current = {
        type: "node",
        node: hit,
        startX: e.clientX,
        startY: e.clientY,
        originX: hit.x,
        originY: hit.y,
        moved: false,
      };
    } else {
      dragRef.current = {
        type: "pan",
        node: null,
        startX: e.clientX,
        startY: e.clientY,
        originX: transformRef.current.x,
        originY: transformRef.current.y,
        moved: false,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    const d = dragRef.current;

    if (d.type === "node" && d.node) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.hypot(dx, dy) > 3) d.moved = true;
      d.node.x = d.originX + dx / transformRef.current.k;
      d.node.y = d.originY + dy / transformRef.current.k;
      setHoveredNodeInfo({ node: d.node, screenX: sx, screenY: sy });
      return;
    }

    if (d.type === "pan") {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.hypot(dx, dy) > 3) d.moved = true;
      transformRef.current.x = d.originX + dx;
      transformRef.current.y = d.originY + dy;
      return;
    }

    const hit = findNodeAt(wx, wy);
    hoveredIdRef.current = hit ? hit.id : null;
    if (hit) {
      setHoveredNodeInfo({ node: hit, screenX: sx, screenY: sy });
    } else {
      setHoveredNodeInfo(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!d.moved) {
      if (d.type === "node" && d.node) {
        if (isLocal && d.node.href && d.node.id !== focusNodeId) {
          startNavProgress("graph-local-click");
          router.push(d.node.href);
        } else {
          setSelectedNode(d.node);
          selectedIdRef.current = d.node.id;
        }
      } else if (d.type === "pan") {
        setSelectedNode(null);
        selectedIdRef.current = null;
      }
    }

    dragRef.current.type = null;
    dragRef.current.node = null;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(wx, wy);
    if (hit?.href) {
      startNavProgress("graph-dblclick");
      router.push(hit.href);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const tr = transformRef.current;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextK = Math.max(0.18, Math.min(3.5, tr.k * factor));
    const ratio = nextK / tr.k;
    tr.x = (tr.x - (sx - rect.width / 2)) * ratio + (sx - rect.width / 2);
    tr.y = (tr.y - (sy - rect.height / 2)) * ratio + (sy - rect.height / 2);
    tr.k = nextK;
  };

  const fitView = () => {
    const nodes = simNodesRef.current;
    const canvas = canvasRef.current;
    if (!canvas || nodes.length === 0) {
      transformRef.current = { x: 0, y: 0, k: isLocal ? 1.05 : 0.75 };
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    }
    const rect = canvas.getBoundingClientRect();
    const spanW = Math.max(100, maxX - minX + 120);
    const spanH = Math.max(100, maxY - minY + 120);
    const k = Math.max(0.25, Math.min(1.6, Math.min(rect.width / spanW, rect.height / spanH)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    transformRef.current = { x: -cx * k, y: -cy * k, k };
  };

  const toggleGroup = (g: GraphNodeGroup) => {
    setHiddenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  };

  const selectedNeighbors = useMemo(() => {
    if (!selectedNode) return [];
    const nbrIds = neighborMapRef.current.get(selectedNode.id);
    if (!nbrIds) return [];
    return Array.from(nbrIds)
      .map((id) => simNodeMapRef.current.get(id))
      .filter((x): x is SimNode => Boolean(x))
      .slice(0, 14);
  }, [selectedNode]);

  if (loading) {
    return (
      <div
        className={`rounded-2xl border border-[#cfd8d2] bg-[#101813] text-[#d8e6dc] flex items-center justify-center gap-2 ${
          isLocal ? "h-64" : "h-[calc(100dvh-160px)] min-h-[540px]"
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

  return (
    <div
      className={`relative rounded-2xl border overflow-hidden select-none ${
        darkTheme
          ? "border-[#25362c] bg-[#101813] text-[#e2efe6]"
          : "border-[#cfd8d2] bg-[#f7faf8] text-[#141f17]"
      } ${
        isLocal ? "h-72" : "h-[calc(100dvh-155px)] min-h-[560px]"
      } ${className}`}
    >
      {/* Canvas Area */}
      <div ref={containerRef} className="w-full h-full relative">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            hoveredIdRef.current = null;
            setHoveredNodeInfo(null);
          }}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
          className="block w-full h-full cursor-grab active:cursor-grabbing touch-none"
        />

        {/* Top-Left Toolbar */}
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 z-10">
          {isLocal ? (
            <>
              <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/55 backdrop-blur-md text-white text-[10.5px] font-bold border border-white/10">
                <Network className="w-3 h-3 text-emerald-400" />
                <span>Grafo Local</span>
              </div>
              <div className="inline-flex rounded-lg bg-black/55 backdrop-blur-md p-0.5 border border-white/10 text-[10px] font-bold text-white">
                <button
                  type="button"
                  onClick={() => setLocalDepth(1)}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    localDepth === 1 ? "bg-emerald-600" : "opacity-70 hover:opacity-100"
                  }`}
                >
                  1 salto
                </button>
                <button
                  type="button"
                  onClick={() => setLocalDepth(2)}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    localDepth === 2 ? "bg-emerald-600" : "opacity-70 hover:opacity-100"
                  }`}
                >
                  2 saltos
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowFiltersPanel((v) => !v)}
              className={`h-8 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 backdrop-blur-md cursor-pointer ${
                darkTheme
                  ? "bg-[#17241c]/90 border-[#2e4336] text-white hover:bg-[#1f3126]"
                  : "bg-white/90 border-[#cfd8d2] text-[#141f17] hover:bg-white"
              }`}
            >
              <Filter className="w-3.5 h-3.5 text-emerald-400" />
              <span>Filtros & Grupos</span>
            </button>
          )}

          {!isLocal && (
            <div className="h-8 px-3 rounded-xl border text-xs font-semibold flex items-center gap-2 backdrop-blur-md bg-black/45 border-white/10 text-emerald-100 tabular-nums">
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
              onClick={() => setDarkTheme((v) => !v)}
              title={darkTheme ? "Tema claro" : "Tema escuro (Obsidian)"}
              className="w-8 h-8 rounded-xl bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md"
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
            onClick={() => {
              transformRef.current.k = Math.min(3.2, transformRef.current.k * 1.2);
            }}
            title="Aproximar"
            className="w-7 h-7 rounded-lg bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              transformRef.current.k = Math.max(0.2, transformRef.current.k * 0.82);
            }}
            title="Afastar"
            className="w-7 h-7 rounded-lg bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitView}
            title="Centralizar grafo"
            className="w-7 h-7 rounded-lg bg-black/55 hover:bg-black/75 text-white border border-white/10 flex items-center justify-center cursor-pointer backdrop-blur-md"
          >
            <Compass className="w-3.5 h-3.5" />
          </button>
          {isLocal && focusNodeId && onExpandLocalToGlobal && (
            <button
              type="button"
              onClick={() => onExpandLocalToGlobal(focusNodeId)}
              title="Abrir no Grafo Global"
              className="h-7 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Expandir</span>
            </button>
          )}
        </div>

        {/* Hover Floating Tooltip */}
        {hoveredNodeInfo && (
          <div
            style={{
              left: Math.min(
                (containerRef.current?.clientWidth ?? 500) - 210,
                Math.max(12, hoveredNodeInfo.screenX + 14)
              ),
              top: Math.max(44, hoveredNodeInfo.screenY - 12),
            }}
            className="pointer-events-none absolute z-20 w-52 rounded-xl border border-white/15 bg-[#121c16]/95 text-white p-2.5 shadow-xl backdrop-blur-md space-y-1"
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
          </div>
        )}

        {/* Global Mode Collapsible Obsidian Filter Panel */}
        {!isLocal && showFiltersPanel && (
          <aside
            className={`absolute top-14 left-3 bottom-3 w-72 max-w-[82vw] rounded-2xl border shadow-2xl p-3.5 z-20 flex flex-col gap-3 overflow-y-auto thin-scroll backdrop-blur-md ${
              darkTheme
                ? "bg-[#152019]/95 border-[#2c4033] text-[#e2efe6]"
                : "bg-white/95 border-[#cfd8d2] text-[#141f17]"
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
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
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
                    : "bg-[#f8faf8] border-[#cfd8d2] text-[#141f17]"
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
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border cursor-pointer ${
                      darkTheme
                        ? "border-[#2a3e31] bg-[#101914]"
                        : "border-[#e4ebe6] bg-[#f8faf8]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={opt.val}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>{opt.label}</span>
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
                        isHidden ? "opacity-35 line-through" : "hover:bg-white/5"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="truncate font-semibold">{meta.label}</span>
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
                  onClick={() => setSimSeed((s) => s + 1)}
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
                  <span className="tabular-nums">{centerStrength.toFixed(3)}</span>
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
          </aside>
        )}

        {/* Global Mode Selected Node Inspector Card */}
        {!isLocal && selectedNode && (
          <div
            className={`absolute bottom-3 right-3 w-80 max-w-[85vw] rounded-2xl border shadow-2xl p-3.5 z-20 space-y-2.5 backdrop-blur-md ${
              darkTheme
                ? "bg-[#152019]/95 border-[#2c4033] text-[#e2efe6]"
                : "bg-white/95 border-[#cfd8d2] text-[#141f17]"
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
                onClick={() => {
                  setSelectedNode(null);
                  selectedIdRef.current = null;
                }}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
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
                        selectedIdRef.current = nbr.id;
                      }}
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border flex items-center gap-1 cursor-pointer ${
                        darkTheme
                          ? "bg-[#101813] border-[#2c4033] hover:border-emerald-400"
                          : "bg-[#f8faf8] border-[#cfd8d2] hover:border-[#2d6a3e]"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: GRAPH_GROUP_META[nbr.group]?.color,
                        }}
                      />
                      <span className="truncate max-w-[130px]">{nbr.label}</span>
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
                className="w-full h-8 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Abrir {selectedNode.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
