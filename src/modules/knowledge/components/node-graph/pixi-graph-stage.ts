import type * as PIXI_NS from "pixi.js";
import {
  GRAPH_GROUP_META,
  type HubGraphEdge,
  type HubGraphNode,
} from "@/modules/knowledge/graph-builder";
import {
  GraphPhysicsWorld,
  type GraphPhysicsParams,
  type PhysicsEdge,
  type PhysicsNode,
} from "./graph-physics";

const DARK_BG_HEX = 0x0d1410;
const DARK_BG_CSS = "#0d1410";
const LIGHT_BG_HEX = 0xf7faf8;
const LIGHT_BG_CSS = "#f7faf8";

const DARK_GRID_HEX = 0x2a4033;
const DARK_GRID_CSS = "#2a4033";
const LIGHT_GRID_HEX = 0xc1d0c6;
const LIGHT_GRID_CSS = "#c1d0c6";

const DARK_EDGE_BASE = 0x7e9989;
const LIGHT_EDGE_BASE = 0x647a6c;
const READING_EDGE_HEX = 0xfb923c;
const TAG_EDGE_HEX = 0x2dd4bf;
const DARK_HIGHLIGHT_HEX = 0x34d399;
const LIGHT_HIGHLIGHT_HEX = 0x10b981;

const DARK_NODE_STROKE = 0x0d1410;
const LIGHT_NODE_STROKE = 0xffffff;
const DARK_LABEL_FILL = "#e2efe6";
const LIGHT_LABEL_FILL = "#141f17";

const MIN_ZOOM = 0.16;
const MAX_ZOOM = 3.6;

export interface HoverInfo {
  node: HubGraphNode;
  screenX: number;
  screenY: number;
}

export interface StageVisualState {
  darkTheme: boolean;
  showArrows: boolean;
  matchingIds: Set<string> | null;
  selectedNodeId: string | null;
  isLocal: boolean;
  focusNodeId?: string;
}

export interface PixiGraphStageCallbacks {
  onNodeClick?: (node: HubGraphNode) => void;
  onNodeDoubleClick?: (node: HubGraphNode) => void;
  onBackgroundClick?: () => void;
  onHoverChange?: (info: HoverInfo | null) => void;
}

export interface PixiGraphStageOptions {
  container: HTMLElement;
  physics: GraphPhysicsParams;
  visual: StageVisualState;
  callbacks?: PixiGraphStageCallbacks;
}

interface CameraState {
  x: number;
  y: number;
  k: number;
}

interface NodeAnimState {
  alpha: number;
  halo: number;
  scale: number;
  labelAlpha: number;
}

interface EdgeAnimState {
  alpha: number;
  highlight: number;
}

interface ActivePointer {
  x: number;
  y: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hexStringToNumber(hex: string | undefined, fallback = 0x94a3b8): number {
  if (!hex) return fallback;
  const clean = hex.replace(/^#/, "");
  const parsed = Number.parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function numberToHexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, "0")}`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHexColor(from: number, to: number, t: number): number {
  const k = clamp(t, 0, 1);
  const fr = (from >> 16) & 0xff;
  const fg = (from >> 8) & 0xff;
  const fb = from & 0xff;
  const tr = (to >> 16) & 0xff;
  const tg = (to >> 8) & 0xff;
  const tb = to & 0xff;
  const r = Math.round(fr + (tr - fr) * k);
  const g = Math.round(fg + (tg - fg) * k);
  const b = Math.round(fb + (tb - fb) * k);
  return (r << 16) | (g << 8) | b;
}

function truncateLabel(label: string): string {
  return label.length > 26 ? `${label.slice(0, 24)}…` : label;
}

function getBaseEdgeColor(kind: HubGraphEdge["kind"], darkTheme: boolean): number {
  if (kind === "reading") return READING_EDGE_HEX;
  if (kind === "tag") return TAG_EDGE_HEX;
  return darkTheme ? DARK_EDGE_BASE : LIGHT_EDGE_BASE;
}

/**
 * GPU-accelerated Pixi.js v8 interactive graph stage paired with `GraphPhysicsWorld`
 * (Matter.js), plus a transparent HTML5 Canvas2D fallback if WebGL initialization
 * is unavailable on the host device.
 */
export class PixiGraphStage {
  public readonly physics: GraphPhysicsWorld;

  private readonly container: HTMLElement;
  private readonly callbacks: PixiGraphStageCallbacks;
  private visual: StageVisualState;

  private pixiModule: typeof PIXI_NS | null = null;
  private app: PIXI_NS.Application | null = null;
  private gridGraphics: PIXI_NS.Graphics | null = null;
  private viewport: PIXI_NS.Container | null = null;
  private borderGraphics: PIXI_NS.Graphics | null = null;
  private edgesGraphics: PIXI_NS.Graphics | null = null;
  private nodesGraphics: PIXI_NS.Graphics | null = null;
  private labelsContainer: PIXI_NS.Container | null = null;
  private labelMap: Map<string, PIXI_NS.Text> = new Map();
  private labelThemeDark: boolean;

  // Fallback 2D renderer if Pixi/WebGL cannot initialize
  private fallbackCanvas: HTMLCanvasElement | null = null;
  private fallbackCtx: CanvasRenderingContext2D | null = null;
  private fallbackRafId = 0;
  private lastFallbackTime = 0;

  private width = 600;
  private height = 400;
  private measuredRealSize = false;
  private resolution = 1;
  private resizeObserver: ResizeObserver | null = null;

  private camera: CameraState;
  private targetCamera: CameraState;
  private hasAutoFittedOnce = false;
  private elapsedSec = 0;

  private hoveredNodeId: string | null = null;
  private lastEmittedHover: { id: string | null; x: number; y: number } = {
    id: null,
    x: -999,
    y: -999,
  };

  private nodeAnimMap: Map<string, NodeAnimState> = new Map();
  private edgeAnimMap: Map<string, EdgeAnimState> = new Map();
  private lastGridKey = "";
  private lastBorderKey = "";

  // Pointer / multi-touch gesture state
  private activePointers: Map<number, ActivePointer> = new Map();
  private gestureMode: "none" | "node" | "pan" | "pinch" = "none";
  private dragNodeId: string | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private panOriginX = 0;
  private panOriginY = 0;
  private gestureMoved = false;
  private prevPinchDist = 0;
  private prevPinchMidX = 0;
  private prevPinchMidY = 0;

  private destroyed = false;
  private initialized = false;

  // Bound event listeners for guaranteed cleanup
  private readonly handleWheelBound: (e: WheelEvent) => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handlePointerLeaveBound: () => void;
  private readonly handleDoubleClickBound: (e: MouseEvent) => void;
  private readonly handleTickerBound: (ticker: PIXI_NS.Ticker) => void;

  constructor(options: PixiGraphStageOptions) {
    this.container = options.container;
    this.callbacks = options.callbacks ?? {};
    this.visual = { ...options.visual };
    this.labelThemeDark = options.visual.darkTheme;

    this.physics = new GraphPhysicsWorld({
      ...options.physics,
      isLocal: options.visual.isLocal,
      focusNodeId: options.visual.focusNodeId,
    });

    const initZoom = options.visual.isLocal ? 1.05 : 0.78;
    this.camera = { x: 0, y: 0, k: initZoom };
    this.targetCamera = { x: 0, y: 0, k: initZoom };

    this.handleWheelBound = this.onWheel.bind(this);
    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerUpBound = this.onPointerUp.bind(this);
    this.handlePointerLeaveBound = this.onPointerLeave.bind(this);
    this.handleDoubleClickBound = this.onDoubleClick.bind(this);
    this.handleTickerBound = this.onPixiTick.bind(this);
  }

  public async init(): Promise<void> {
    if (this.destroyed || this.initialized) return;

    this.measureContainer();
    this.resolution = Math.min(
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
      2
    );

    this.attachDomListeners();
    this.attachResizeObserver();

    try {
      const PIXI = await import("pixi.js");
      if (this.destroyed) return;

      const app = new PIXI.Application();
      await app.init({
        width: this.width,
        height: this.height,
        antialias: true,
        resolution: this.resolution,
        autoDensity: true,
        backgroundColor: this.visual.darkTheme ? DARK_BG_HEX : LIGHT_BG_HEX,
      });

      if (this.destroyed) {
        this.safeDestroyPixiApp(app);
        return;
      }

      this.pixiModule = PIXI;
      this.app = app;

      const canvasEl = app.canvas;
      canvasEl.style.display = "block";
      canvasEl.style.width = "100%";
      canvasEl.style.height = "100%";
      canvasEl.style.touchAction = "none";
      this.container.replaceChildren(canvasEl);

      // Build ordered Pixi scene graph:
      // 1. Screen-space dot grid
      // 2. Camera viewport -> world border -> edges -> nodes -> crisp pooled labels
      this.gridGraphics = new PIXI.Graphics();
      this.viewport = new PIXI.Container();
      this.borderGraphics = new PIXI.Graphics();
      this.edgesGraphics = new PIXI.Graphics();
      this.nodesGraphics = new PIXI.Graphics();
      this.labelsContainer = new PIXI.Container();

      this.viewport.addChild(
        this.borderGraphics,
        this.edgesGraphics,
        this.nodesGraphics,
        this.labelsContainer
      );
      app.stage.addChild(this.gridGraphics, this.viewport);

      this.initialized = true;
      this.updateCursor("grab");

      if (this.physics.getNodes().length > 0 && !this.hasAutoFittedOnce) {
        this.fitView(false);
        this.hasAutoFittedOnce = true;
      }

      app.ticker.add(this.handleTickerBound);
    } catch {
      if (this.destroyed) return;
      this.initCanvas2DFallback();
    }
  }

  public setGraph(
    nodes: HubGraphNode[],
    edges: HubGraphEdge[],
    options?: {
      preservePositions?: boolean;
      isLocal?: boolean;
      focusNodeId?: string;
      autoFit?: boolean;
    }
  ): void {
    if (this.destroyed) return;

    const hadNodesBefore = this.physics.getNodes().length > 0;
    const preserve = options?.preservePositions !== false && hadNodesBefore;

    this.physics.setGraph(nodes, edges, {
      preservePositions: preserve,
      isLocal: options?.isLocal ?? this.visual.isLocal,
      focusNodeId: options?.focusNodeId ?? this.visual.focusNodeId,
    });

    // Clean stale animation caches and pooled labels for removed nodes/edges
    const validNodeIds = new Set(nodes.map((n) => n.id));
    for (const id of Array.from(this.nodeAnimMap.keys())) {
      if (!validNodeIds.has(id)) this.nodeAnimMap.delete(id);
    }
    for (const [id, textObj] of Array.from(this.labelMap.entries())) {
      if (!validNodeIds.has(id)) {
        textObj.parent?.removeChild(textObj);
        textObj.destroy();
        this.labelMap.delete(id);
      } else {
        const currentNode = this.physics.getNodeById(id);
        if (currentNode) {
          const nextText = truncateLabel(currentNode.data.label);
          if (textObj.text !== nextText) {
            textObj.text = nextText;
          }
        }
      }
    }

    const validEdgeIds = new Set(edges.map((e) => e.id));
    for (const id of Array.from(this.edgeAnimMap.keys())) {
      if (!validEdgeIds.has(id)) this.edgeAnimMap.delete(id);
    }

    if (this.hoveredNodeId && !validNodeIds.has(this.hoveredNodeId)) {
      this.hoveredNodeId = null;
      this.emitHover(null);
    }

    // Brief physics pre-warm on fresh layout so nodes immediately appear spaced
    // by their force-fields without jarring clumping on frame 1
    if (!preserve && nodes.length > 0) {
      const warmupTicks = nodes.length > 220 ? 16 : 26;
      for (let i = 0; i < warmupTicks; i++) {
        this.physics.step(1000 / 60);
      }
    }

    if (
      nodes.length > 0 &&
      (options?.autoFit || (!this.hasAutoFittedOnce && this.initialized))
    ) {
      this.fitView(hadNodesBefore);
      this.hasAutoFittedOnce = true;
    }
  }

  public setVisualState(partial: Partial<StageVisualState>): void {
    if (this.destroyed) return;
    const themeChanged =
      partial.darkTheme !== undefined && partial.darkTheme !== this.visual.darkTheme;

    this.visual = { ...this.visual, ...partial };

    if (themeChanged) {
      if (this.app?.renderer) {
        this.app.renderer.background.color = this.visual.darkTheme
          ? DARK_BG_HEX
          : LIGHT_BG_HEX;
      }
      this.syncLabelTheme();
    }
  }

  public updatePhysicsParams(partial: Partial<GraphPhysicsParams>): void {
    if (this.destroyed) return;
    this.physics.updateParams(partial);
  }

  public reseed(): void {
    if (this.destroyed) return;
    this.physics.reseed();
    const warmup = this.physics.getNodes().length > 220 ? 10 : 16;
    for (let i = 0; i < warmup; i++) {
      this.physics.step(1000 / 60);
    }
    this.fitView(true);
  }

  public zoomBy(factor: number, anchorScreenX?: number, anchorScreenY?: number): void {
    if (this.destroyed) return;
    const sx = anchorScreenX ?? this.width / 2;
    const sy = anchorScreenY ?? this.height / 2;
    const nextK = clamp(this.targetCamera.k * factor, MIN_ZOOM, MAX_ZOOM);
    const ratio = nextK / this.targetCamera.k;
    const dx = sx - this.width / 2;
    const dy = sy - this.height / 2;
    this.targetCamera.x = (this.targetCamera.x - dx) * ratio + dx;
    this.targetCamera.y = (this.targetCamera.y - dy) * ratio + dy;
    this.targetCamera.k = nextK;
  }

  public fitView(animated = true): void {
    if (this.destroyed) return;
    this.measureContainer();
    const box = this.physics.getBoundingBox();
    if (!box) {
      const defaultK = this.visual.isLocal ? 1.05 : 0.78;
      this.targetCamera = { x: 0, y: 0, k: defaultK };
      if (!animated) this.camera = { ...this.targetCamera };
      return;
    }

    const padding = this.visual.isLocal ? 95 : 130;
    const spanW = Math.max(120, box.maxX - box.minX + padding);
    const spanH = Math.max(120, box.maxY - box.minY + padding);
    const maxK = this.visual.isLocal ? 1.55 : 1.45;
    const nextK = clamp(
      Math.min(this.width / spanW, this.height / spanH),
      0.22,
      maxK
    );
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;

    this.targetCamera = {
      x: -cx * nextK,
      y: -cy * nextK,
      k: nextK,
    };

    if (!animated) {
      this.camera = { ...this.targetCamera };
    }
  }

  public focusNode(nodeId: string): void {
    if (this.destroyed) return;
    const node = this.physics.getNodeById(nodeId);
    if (!node) return;
    const nextK = Math.max(this.targetCamera.k, this.visual.isLocal ? 1.1 : 0.92);
    this.targetCamera = {
      x: -node.x * nextK,
      y: -node.y * nextK,
      k: clamp(nextK, MIN_ZOOM, MAX_ZOOM),
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.detachDomListeners();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.fallbackRafId) {
      cancelAnimationFrame(this.fallbackRafId);
      this.fallbackRafId = 0;
    }

    for (const textObj of this.labelMap.values()) {
      try {
        textObj.destroy();
      } catch {
        // Ignore already-destroyed text textures
      }
    }
    this.labelMap.clear();

    if (this.app) {
      try {
        this.app.ticker.remove(this.handleTickerBound);
      } catch {
        // Ignore if ticker was not started
      }
      this.safeDestroyPixiApp(this.app);
      this.app = null;
    }

    if (this.fallbackCanvas) {
      this.fallbackCanvas.remove();
      this.fallbackCanvas = null;
      this.fallbackCtx = null;
    }

    this.gridGraphics = null;
    this.viewport = null;
    this.borderGraphics = null;
    this.edgesGraphics = null;
    this.nodesGraphics = null;
    this.labelsContainer = null;
    this.pixiModule = null;

    this.nodeAnimMap.clear();
    this.edgeAnimMap.clear();
    this.activePointers.clear();
    this.physics.destroy();
  }

  private safeDestroyPixiApp(app: PIXI_NS.Application): void {
    try {
      app.destroy({ removeView: true }, { children: true, texture: true });
    } catch {
      try {
        app.canvas?.remove();
      } catch {
        // Ignore cleanup edge case during aborted async init
      }
    }
  }

  private initCanvas2DFallback(): void {
    const canvas = document.createElement("canvas");
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    this.container.replaceChildren(canvas);

    this.fallbackCanvas = canvas;
    this.fallbackCtx = canvas.getContext("2d");
    this.resizeFallbackCanvas();

    this.initialized = true;
    this.updateCursor("grab");
    if (this.physics.getNodes().length > 0 && !this.hasAutoFittedOnce) {
      this.fitView(false);
      this.hasAutoFittedOnce = true;
    }

    this.lastFallbackTime = performance.now();
    const loop = (now: number) => {
      if (this.destroyed) return;
      const dtMs = clamp(now - this.lastFallbackTime, 4, 34);
      this.lastFallbackTime = now;
      this.stepSimulationAndCamera(dtMs);
      this.renderCanvas2DFallback(dtMs / 1000);
      this.fallbackRafId = requestAnimationFrame(loop);
    };
    this.fallbackRafId = requestAnimationFrame(loop);
  }

  private resizeFallbackCanvas(): void {
    if (!this.fallbackCanvas) return;
    this.fallbackCanvas.width = Math.max(1, Math.floor(this.width * this.resolution));
    this.fallbackCanvas.height = Math.max(1, Math.floor(this.height * this.resolution));
  }

  private measureContainer(): void {
    const rect = this.container.getBoundingClientRect();
    const rawW = Math.floor(rect.width || this.container.clientWidth || 0);
    const rawH = Math.floor(rect.height || this.container.clientHeight || 0);
    if (rawW > 0 && rawH > 0) {
      this.measuredRealSize = true;
    }
    this.width = Math.max(180, rawW || 600);
    this.height = Math.max(160, rawH || 400);
  }

  private attachResizeObserver(): void {
    if (typeof ResizeObserver === "undefined") return;
    this.resizeObserver = new ResizeObserver(() => {
      if (this.destroyed) return;
      const hadRealSize = this.measuredRealSize;
      const prevW = this.width;
      const prevH = this.height;
      this.measureContainer();
      if (this.width === prevW && this.height === prevH) return;

      if (this.app?.renderer) {
        this.app.renderer.resize(this.width, this.height);
      } else if (this.fallbackCanvas) {
        this.resizeFallbackCanvas();
      }

      if (!hadRealSize && this.measuredRealSize && this.physics.getNodes().length > 0) {
        this.fitView(false);
        this.hasAutoFittedOnce = true;
      }
    });
    this.resizeObserver.observe(this.container);
  }

  private attachDomListeners(): void {
    this.container.addEventListener("wheel", this.handleWheelBound, {
      passive: false,
    });
    this.container.addEventListener("pointerdown", this.handlePointerDownBound);
    this.container.addEventListener("pointermove", this.handlePointerMoveBound);
    this.container.addEventListener("pointerup", this.handlePointerUpBound);
    this.container.addEventListener("pointercancel", this.handlePointerUpBound);
    this.container.addEventListener("pointerleave", this.handlePointerLeaveBound);
    this.container.addEventListener("dblclick", this.handleDoubleClickBound);
  }

  private detachDomListeners(): void {
    this.container.removeEventListener("wheel", this.handleWheelBound);
    this.container.removeEventListener("pointerdown", this.handlePointerDownBound);
    this.container.removeEventListener("pointermove", this.handlePointerMoveBound);
    this.container.removeEventListener("pointerup", this.handlePointerUpBound);
    this.container.removeEventListener("pointercancel", this.handlePointerUpBound);
    this.container.removeEventListener("pointerleave", this.handlePointerLeaveBound);
    this.container.removeEventListener("dblclick", this.handleDoubleClickBound);
  }

  private screenToWorld(clientX: number, clientY: number) {
    const rect = this.container.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - this.width / 2 - this.camera.x) / this.camera.k;
    const wy = (sy - this.height / 2 - this.camera.y) / this.camera.k;
    return { wx, wy, sx, sy };
  }

  private updateCursor(cursor: "grab" | "grabbing" | "pointer"): void {
    this.container.style.cursor = cursor;
  }

  private emitHover(info: HoverInfo | null): void {
    if (!this.callbacks.onHoverChange) return;
    if (!info) {
      if (this.lastEmittedHover.id !== null) {
        this.lastEmittedHover = { id: null, x: -999, y: -999 };
        this.callbacks.onHoverChange(null);
      }
      return;
    }

    const movedEnough =
      Math.abs(info.screenX - this.lastEmittedHover.x) >= 2 ||
      Math.abs(info.screenY - this.lastEmittedHover.y) >= 2;
    if (info.node.id !== this.lastEmittedHover.id || movedEnough) {
      this.lastEmittedHover = {
        id: info.node.id,
        x: info.screenX,
        y: info.screenY,
      };
      this.callbacks.onHoverChange(info);
    }
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const rect = this.container.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const delta = clamp(e.deltaY, -120, 120);
    const factor = Math.exp(-delta * 0.0019);
    this.zoomBy(factor, sx, sy);
  }

  private onPointerDown(e: PointerEvent): void {
    // Only handle primary mouse button or touch/pen
    if (e.pointerType === "mouse" && e.button !== 0) return;

    const { wx, wy, sx, sy } = this.screenToWorld(e.clientX, e.clientY);
    this.activePointers.set(e.pointerId, { x: sx, y: sy });

    try {
      this.container.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events where pointer capture is unavailable
    }

    // Transition smoothly to 2-finger pinch-to-zoom on touch screens
    if (this.activePointers.size === 2) {
      if (this.gestureMode === "node") {
        this.physics.endDrag();
        this.dragNodeId = null;
      }
      const pts = Array.from(this.activePointers.values());
      this.prevPinchDist = Math.max(
        1,
        Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      );
      this.prevPinchMidX = (pts[0].x + pts[1].x) / 2;
      this.prevPinchMidY = (pts[0].y + pts[1].y) / 2;
      this.gestureMode = "pinch";
      this.gestureMoved = true;
      this.emitHover(null);
      return;
    }

    if (this.activePointers.size > 2) return;

    const hit = this.physics.findNodeAt(wx, wy, this.camera.k);
    this.dragStartX = sx;
    this.dragStartY = sy;
    this.gestureMoved = false;

    if (hit) {
      this.gestureMode = "node";
      this.dragNodeId = hit.id;
      this.hoveredNodeId = hit.id;
      this.physics.startDrag(hit.id, wx, wy);
      this.updateCursor("grabbing");
    } else {
      this.gestureMode = "pan";
      this.dragNodeId = null;
      this.panOriginX = this.camera.x;
      this.panOriginY = this.camera.y;
      this.targetCamera.x = this.camera.x;
      this.targetCamera.y = this.camera.y;
      this.updateCursor("grabbing");
    }
  }

  private onPointerMove(e: PointerEvent): void {
    const { wx, wy, sx, sy } = this.screenToWorld(e.clientX, e.clientY);

    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: sx, y: sy });
    }

    if (this.gestureMode === "pinch" && this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.max(
        1,
        Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      );
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      // Direct pan with two-finger midpoint movement
      const panDx = midX - this.prevPinchMidX;
      const panDy = midY - this.prevPinchMidY;
      this.camera.x += panDx;
      this.camera.y += panDy;
      this.targetCamera.x = this.camera.x;
      this.targetCamera.y = this.camera.y;

      // Direct zoom around pinch midpoint
      const ratioRaw = dist / this.prevPinchDist;
      const nextK = clamp(this.camera.k * ratioRaw, MIN_ZOOM, MAX_ZOOM);
      const ratio = nextK / this.camera.k;
      const relX = midX - this.width / 2;
      const relY = midY - this.height / 2;
      this.camera.x = (this.camera.x - relX) * ratio + relX;
      this.camera.y = (this.camera.y - relY) * ratio + relY;
      this.camera.k = nextK;
      this.targetCamera = { ...this.camera };

      this.prevPinchDist = dist;
      this.prevPinchMidX = midX;
      this.prevPinchMidY = midY;
      return;
    }

    if (this.gestureMode === "node" && this.dragNodeId) {
      if (Math.hypot(sx - this.dragStartX, sy - this.dragStartY) > 4) {
        this.gestureMoved = true;
      }
      this.physics.updateDrag(wx, wy);
      const dragged = this.physics.getNodeById(this.dragNodeId);
      if (dragged) {
        this.emitHover({ node: dragged.data, screenX: sx, screenY: sy });
      }
      return;
    }

    if (this.gestureMode === "pan") {
      const dx = sx - this.dragStartX;
      const dy = sy - this.dragStartY;
      if (Math.hypot(dx, dy) > 4) {
        this.gestureMoved = true;
      }
      this.camera.x = this.panOriginX + dx;
      this.camera.y = this.panOriginY + dy;
      this.targetCamera.x = this.camera.x;
      this.targetCamera.y = this.camera.y;
      return;
    }

    // Hover detection (no active drag)
    if (e.pointerType !== "touch") {
      const hit = this.physics.findNodeAt(wx, wy, this.camera.k);
      this.hoveredNodeId = hit ? hit.id : null;
      this.updateCursor(hit ? "pointer" : "grab");
      if (hit) {
        this.emitHover({ node: hit.data, screenX: sx, screenY: sy });
      } else {
        this.emitHover(null);
      }
    }
  }

  private onPointerUp(e: PointerEvent): void {
    this.activePointers.delete(e.pointerId);
    try {
      if (this.container.hasPointerCapture(e.pointerId)) {
        this.container.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events
    }

    if (this.gestureMode === "pinch") {
      if (this.activePointers.size < 2) {
        this.gestureMode = "none";
        this.dragNodeId = null;
        this.updateCursor("grab");
      }
      return;
    }

    const mode = this.gestureMode;
    const nodeId = this.dragNodeId;
    const moved = this.gestureMoved;

    if (mode === "node") {
      this.physics.endDrag();
      if (!moved && nodeId) {
        const clicked = this.physics.getNodeById(nodeId);
        if (clicked) {
          this.callbacks.onNodeClick?.(clicked.data);
        }
      }
    } else if (mode === "pan" && !moved) {
      this.callbacks.onBackgroundClick?.();
    }

    if (this.activePointers.size === 0) {
      this.gestureMode = "none";
      this.dragNodeId = null;
      this.updateCursor(this.hoveredNodeId ? "pointer" : "grab");
    }
  }

  private onPointerLeave(): void {
    if (this.gestureMode === "node" || this.gestureMode === "pan") return;
    this.hoveredNodeId = null;
    this.emitHover(null);
  }

  private onDoubleClick(e: MouseEvent): void {
    const { wx, wy } = this.screenToWorld(e.clientX, e.clientY);
    const hit = this.physics.findNodeAt(wx, wy, this.camera.k);
    if (hit) {
      this.callbacks.onNodeDoubleClick?.(hit.data);
    }
  }

  private stepSimulationAndCamera(deltaMs: number): void {
    const safeDtMs = clamp(deltaMs, 4, 34);
    const dtSec = safeDtMs / 1000;
    this.elapsedSec += dtSec;

    this.physics.step(safeDtMs);

    // Smoothly interpolate camera toward target (for animated zoom / fitView)
    if (this.gestureMode !== "pan" && this.gestureMode !== "pinch") {
      const ease = 1 - Math.exp(-14 * dtSec);
      this.camera.x = lerp(this.camera.x, this.targetCamera.x, ease);
      this.camera.y = lerp(this.camera.y, this.targetCamera.y, ease);
      this.camera.k = lerp(this.camera.k, this.targetCamera.k, ease);

      if (Math.abs(this.camera.x - this.targetCamera.x) < 0.05) {
        this.camera.x = this.targetCamera.x;
      }
      if (Math.abs(this.camera.y - this.targetCamera.y) < 0.05) {
        this.camera.y = this.targetCamera.y;
      }
      if (Math.abs(this.camera.k - this.targetCamera.k) < 0.0004) {
        this.camera.k = this.targetCamera.k;
      }
    }
  }

  private onPixiTick(ticker: PIXI_NS.Ticker): void {
    if (this.destroyed || !this.initialized) return;
    const dtMs = clamp(ticker.deltaMS || 1000 / 60, 4, 34);
    this.stepSimulationAndCamera(dtMs);
    this.renderPixiFrame(dtMs / 1000);
  }

  private syncLabelTheme(): void {
    if (this.labelThemeDark === this.visual.darkTheme) return;
    this.labelThemeDark = this.visual.darkTheme;
    const fill = this.visual.darkTheme ? DARK_LABEL_FILL : LIGHT_LABEL_FILL;
    for (const textObj of this.labelMap.values()) {
      textObj.style.fill = fill;
    }
  }

  private getOrCreateLabel(node: PhysicsNode): PIXI_NS.Text | null {
    const existing = this.labelMap.get(node.id);
    if (existing) return existing;
    if (!this.pixiModule || !this.labelsContainer) return null;

    const textObj = new this.pixiModule.Text({
      text: truncateLabel(node.data.label),
      style: {
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
        fontSize: 12,
        fontWeight: "600",
        fill: this.visual.darkTheme ? DARK_LABEL_FILL : LIGHT_LABEL_FILL,
        align: "center",
      },
      anchor: { x: 0.5, y: 0 },
      resolution: Math.min(this.resolution * 1.5, 2.5),
    });
    textObj.alpha = 0;
    textObj.visible = false;
    this.labelsContainer.addChild(textObj);
    this.labelMap.set(node.id, textObj);
    return textObj;
  }

  private renderPixiFrame(dtSec: number): void {
    const gridG = this.gridGraphics;
    const viewport = this.viewport;
    const borderG = this.borderGraphics;
    const edgesG = this.edgesGraphics;
    const nodesG = this.nodesGraphics;
    if (!gridG || !viewport || !borderG || !edgesG || !nodesG) return;

    const { darkTheme, showArrows, matchingIds, selectedNodeId, isLocal, focusNodeId } =
      this.visual;
    const activeId = this.hoveredNodeId ?? selectedNodeId;
    const activeNeighbors = activeId ? this.physics.getNeighbors(activeId) : null;
    const draggedId = this.physics.getDraggedNodeId();
    const animEase = 1 - Math.exp(-13 * dtSec);

    // Sync camera container
    viewport.position.set(this.width / 2 + this.camera.x, this.height / 2 + this.camera.y);
    viewport.scale.set(this.camera.k, this.camera.k);

    // 1. Draw subtle screen-space dot grid synchronized with pan/zoom (cached when camera is stationary)
    const gridKey = `${this.width}|${this.height}|${this.camera.x.toFixed(2)}|${this.camera.y.toFixed(2)}|${this.camera.k.toFixed(4)}|${darkTheme ? 1 : 0}`;
    if (gridKey !== this.lastGridKey) {
      this.lastGridKey = gridKey;
      gridG.clear();
      let worldSpacing = 44;
      while (worldSpacing * this.camera.k < 20) worldSpacing *= 2;
      while (worldSpacing * this.camera.k > 88) worldSpacing /= 2;
      const screenStep = worldSpacing * this.camera.k;
      const originX = ((this.width / 2 + this.camera.x) % screenStep + screenStep) % screenStep;
      const originY = ((this.height / 2 + this.camera.y) % screenStep + screenStep) % screenStep;
      const gridColor = darkTheme ? DARK_GRID_HEX : LIGHT_GRID_HEX;
      const gridAlpha = darkTheme ? 0.42 : 0.55;
      const dotRadius = this.camera.k > 1.1 ? 1.25 : 1.0;

      for (let x = originX; x <= this.width; x += screenStep) {
        for (let y = originY; y <= this.height; y += screenStep) {
          gridG.circle(x, y, dotRadius);
        }
      }
      gridG.fill({ color: gridColor, alpha: gridAlpha });
    }

    // Subtle world physical boundary outline (Matter.js static walls)
    const bounds = this.physics.getWorldBounds();
    const borderKey = `${bounds.minX}|${bounds.minY}|${bounds.width}|${bounds.height}|${this.camera.k.toFixed(3)}|${darkTheme ? 1 : 0}`;
    if (borderKey !== this.lastBorderKey) {
      this.lastBorderKey = borderKey;
      borderG.clear();
      borderG
        .roundRect(bounds.minX, bounds.minY, bounds.width, bounds.height, 24)
        .stroke({
          width: 1.2 / Math.max(0.4, this.camera.k),
          color: darkTheme ? 0x263a2e : 0xcbd8cf,
          alpha: 0.35,
        });
    }

    // 2. Draw Edges + Optional Arrows with smooth interpolated highlight
    edgesG.clear();
    const edges = this.physics.getEdges();
    const highlightHex = darkTheme ? DARK_HIGHLIGHT_HEX : LIGHT_HIGHLIGHT_HEX;

    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      const isConnected = Boolean(
        activeId && (edge.source.id === activeId || edge.target.id === activeId)
      );
      const matchesSearch =
        !matchingIds ||
        matchingIds.has(edge.source.id) ||
        matchingIds.has(edge.target.id);

      let targetAlpha = darkTheme ? 0.25 : 0.3;
      if (activeId) {
        targetAlpha = isConnected ? 0.9 : 0.055;
      } else if (matchingIds && !matchesSearch) {
        targetAlpha = 0.05;
      }
      const targetHighlight = isConnected ? 1 : 0;

      let anim = this.edgeAnimMap.get(edge.id);
      if (!anim) {
        anim = { alpha: targetAlpha, highlight: targetHighlight };
        this.edgeAnimMap.set(edge.id, anim);
      } else {
        anim.alpha = lerp(anim.alpha, targetAlpha, animEase);
        anim.highlight = lerp(anim.highlight, targetHighlight, animEase);
      }

      const baseHex = getBaseEdgeColor(edge.kind, darkTheme);
      const color =
        anim.highlight > 0.01
          ? lerpHexColor(baseHex, highlightHex, anim.highlight)
          : baseHex;
      const lineWidth =
        (0.95 + anim.highlight * 1.15) / Math.max(0.55, this.camera.k * 0.85);

      edgesG
        .moveTo(edge.source.x, edge.source.y)
        .lineTo(edge.target.x, edge.target.y)
        .stroke({ width: lineWidth, color, alpha: anim.alpha });

      if (showArrows && (isConnected || this.camera.k > 0.72) && anim.alpha > 0.08) {
        this.drawPixiArrow(edgesG, edge, color, anim.alpha);
      }
    }

    // 3. Draw Nodes (glow halos + crisp circles + contrasting borders) + 4. Labels
    nodesG.clear();
    const nodes = this.physics.getNodes();
    const strokeHex = darkTheme ? DARK_NODE_STROKE : LIGHT_NODE_STROKE;
    const baseLabelScale =
      clamp(10.5 / Math.pow(this.camera.k, 0.38), 7.8, 13.5) / 12;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const isHovered = this.hoveredNodeId === n.id;
      const isSelected = selectedNodeId === n.id;
      const isDragged = draggedId === n.id;
      const isFocus = isLocal && n.id === focusNodeId;
      const isSelf = activeId === n.id;
      const isNbr = Boolean(activeNeighbors?.has(n.id));
      const isSearchMatch = Boolean(matchingIds && matchingIds.has(n.id));

      let targetAlpha = 1;
      if (activeId && !isSelf && !isNbr && !isFocus) {
        targetAlpha = 0.14;
      } else if (matchingIds && !isSearchMatch) {
        targetAlpha = 0.14;
      }

      const targetHalo =
        isHovered || isSelected || isDragged || isFocus || isSearchMatch ? 1 : 0;
      const targetScale = isDragged
        ? 1.16
        : isHovered
        ? 1.12
        : isSelected || isFocus
        ? 1.07
        : 1;

      const shouldShowLabel =
        isSelf ||
        isNbr ||
        isFocus ||
        isSearchMatch ||
        this.camera.k >= 0.88 ||
        (this.camera.k >= 0.52 && n.degree >= 3);
      const targetLabelAlpha = shouldShowLabel ? targetAlpha : 0;

      let anim = this.nodeAnimMap.get(n.id);
      if (!anim) {
        anim = {
          alpha: targetAlpha,
          halo: targetHalo,
          scale: targetScale,
          labelAlpha: targetLabelAlpha,
        };
        this.nodeAnimMap.set(n.id, anim);
      } else {
        anim.alpha = lerp(anim.alpha, targetAlpha, animEase);
        anim.halo = lerp(anim.halo, targetHalo, animEase);
        anim.scale = lerp(anim.scale, targetScale, animEase);
        anim.labelAlpha = lerp(anim.labelAlpha, targetLabelAlpha, animEase);
      }

      const nodeColor = hexStringToNumber(GRAPH_GROUP_META[n.data.group]?.color);
      const drawnR = n.visualRadius * anim.scale;

      // Animated halo / glow ring
      if (anim.halo > 0.02) {
        const pulse =
          isSelected || isFocus || isSearchMatch
            ? 1 + Math.sin(this.elapsedSec * 3.1) * 0.06
            : 1;
        const outerR =
          drawnR + ((4.5 + anim.halo * 3.5) / Math.max(0.7, this.camera.k)) * pulse;
        nodesG
          .circle(n.x, n.y, outerR)
          .fill({
            color: isFocus || isSelected ? highlightHex : nodeColor,
            alpha: anim.alpha * anim.halo * (darkTheme ? 0.24 : 0.2),
          });

        const ringR = drawnR + 2.1 / Math.max(0.7, this.camera.k);
        nodesG
          .circle(n.x, n.y, ringR)
          .stroke({
            width: 1.25 / Math.max(0.7, this.camera.k),
            color: isFocus || isSelected ? highlightHex : 0xffffff,
            alpha: anim.alpha * anim.halo * (darkTheme ? 0.72 : 0.65),
          });
      }

      // Main crisp circular node body (visually smaller than Matter.js force-field body)
      nodesG
        .circle(n.x, n.y, drawnR)
        .fill({ color: nodeColor, alpha: anim.alpha })
        .stroke({
          width: (isSelf || isFocus ? 2 : 1.15) / Math.max(0.65, this.camera.k),
          color: strokeHex,
          alpha: anim.alpha,
        });

      // Pooled PIXI.Text label
      if (anim.labelAlpha > 0.025) {
        const labelObj = this.getOrCreateLabel(n);
        if (labelObj) {
          labelObj.visible = true;
          labelObj.alpha = anim.labelAlpha;
          labelObj.position.set(
            n.x,
            n.y + drawnR + 3.5 / Math.max(0.7, this.camera.k)
          );
          const emphasis = isSelf || isFocus ? 1.07 : 1;
          labelObj.scale.set(baseLabelScale * emphasis);
        }
      } else {
        const existingLabel = this.labelMap.get(n.id);
        if (existingLabel && existingLabel.visible) {
          existingLabel.alpha = 0;
          existingLabel.visible = false;
        }
      }
    }
  }

  private drawPixiArrow(
    g: PIXI_NS.Graphics,
    edge: PhysicsEdge,
    color: number,
    alpha: number
  ): void {
    const dx = edge.target.x - edge.source.x;
    const dy = edge.target.y - edge.source.y;
    const dist = Math.hypot(dx, dy);
    if (dist < edge.target.visualRadius + 10) return;

    const angle = Math.atan2(dy, dx);
    const arrowDist = edge.target.visualRadius + 3.8;
    const ax = edge.target.x - Math.cos(angle) * arrowDist;
    const ay = edge.target.y - Math.sin(angle) * arrowDist;
    const headLen = 5.2 / Math.max(0.6, this.camera.k * 0.8);

    const lx = ax - headLen * Math.cos(angle - Math.PI / 6);
    const ly = ay - headLen * Math.sin(angle - Math.PI / 6);
    const rx = ax - headLen * Math.cos(angle + Math.PI / 6);
    const ry = ay - headLen * Math.sin(angle + Math.PI / 6);

    g.poly([ax, ay, lx, ly, rx, ry], true).fill({ color, alpha });
  }

  private renderCanvas2DFallback(dtSec: number): void {
    const ctx = this.fallbackCtx;
    if (!ctx) return;

    const { darkTheme, showArrows, matchingIds, selectedNodeId, isLocal, focusNodeId } =
      this.visual;
    const activeId = this.hoveredNodeId ?? selectedNodeId;
    const activeNeighbors = activeId ? this.physics.getNeighbors(activeId) : null;
    const draggedId = this.physics.getDraggedNodeId();
    const animEase = 1 - Math.exp(-13 * dtSec);
    const highlightHex = darkTheme ? DARK_HIGHLIGHT_HEX : LIGHT_HIGHLIGHT_HEX;

    ctx.setTransform(this.resolution, 0, 0, this.resolution, 0, 0);
    ctx.fillStyle = darkTheme ? DARK_BG_CSS : LIGHT_BG_CSS;
    ctx.fillRect(0, 0, this.width, this.height);

    // 1. Dot grid
    let worldSpacing = 44;
    while (worldSpacing * this.camera.k < 20) worldSpacing *= 2;
    while (worldSpacing * this.camera.k > 88) worldSpacing /= 2;
    const screenStep = worldSpacing * this.camera.k;
    const originX = ((this.width / 2 + this.camera.x) % screenStep + screenStep) % screenStep;
    const originY = ((this.height / 2 + this.camera.y) % screenStep + screenStep) % screenStep;
    ctx.fillStyle = darkTheme ? DARK_GRID_CSS : LIGHT_GRID_CSS;
    ctx.globalAlpha = darkTheme ? 0.42 : 0.55;
    for (let x = originX; x <= this.width; x += screenStep) {
      for (let y = originY; y <= this.height; y += screenStep) {
        ctx.beginPath();
        ctx.arc(x, y, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(this.width / 2 + this.camera.x, this.height / 2 + this.camera.y);
    ctx.scale(this.camera.k, this.camera.k);

    // 2. Edges
    const edges = this.physics.getEdges();
    for (const edge of edges) {
      const isConnected = Boolean(
        activeId && (edge.source.id === activeId || edge.target.id === activeId)
      );
      const matchesSearch =
        !matchingIds ||
        matchingIds.has(edge.source.id) ||
        matchingIds.has(edge.target.id);
      let targetAlpha = darkTheme ? 0.25 : 0.3;
      if (activeId) targetAlpha = isConnected ? 0.9 : 0.055;
      else if (matchingIds && !matchesSearch) targetAlpha = 0.05;
      const targetHighlight = isConnected ? 1 : 0;

      let anim = this.edgeAnimMap.get(edge.id);
      if (!anim) {
        anim = { alpha: targetAlpha, highlight: targetHighlight };
        this.edgeAnimMap.set(edge.id, anim);
      } else {
        anim.alpha = lerp(anim.alpha, targetAlpha, animEase);
        anim.highlight = lerp(anim.highlight, targetHighlight, animEase);
      }

      const colorHex = lerpHexColor(
        getBaseEdgeColor(edge.kind, darkTheme),
        highlightHex,
        anim.highlight
      );
      ctx.globalAlpha = anim.alpha;
      ctx.strokeStyle = numberToHexCss(colorHex);
      ctx.lineWidth =
        (0.95 + anim.highlight * 1.15) / Math.max(0.55, this.camera.k * 0.85);
      ctx.beginPath();
      ctx.moveTo(edge.source.x, edge.source.y);
      ctx.lineTo(edge.target.x, edge.target.y);
      ctx.stroke();

      if (showArrows && (isConnected || this.camera.k > 0.72) && anim.alpha > 0.08) {
        const angle = Math.atan2(
          edge.target.y - edge.source.y,
          edge.target.x - edge.source.x
        );
        const arrowDist = edge.target.visualRadius + 3.8;
        const ax = edge.target.x - Math.cos(angle) * arrowDist;
        const ay = edge.target.y - Math.sin(angle) * arrowDist;
        const headLen = 5.2 / Math.max(0.6, this.camera.k * 0.8);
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

    // 3. Nodes + Labels
    for (const n of this.physics.getNodes()) {
      const isHovered = this.hoveredNodeId === n.id;
      const isSelected = selectedNodeId === n.id;
      const isDragged = draggedId === n.id;
      const isFocus = isLocal && n.id === focusNodeId;
      const isSelf = activeId === n.id;
      const isNbr = Boolean(activeNeighbors?.has(n.id));
      const isSearchMatch = Boolean(matchingIds && matchingIds.has(n.id));

      let targetAlpha = 1;
      if (activeId && !isSelf && !isNbr && !isFocus) targetAlpha = 0.14;
      else if (matchingIds && !isSearchMatch) targetAlpha = 0.14;

      const targetHalo =
        isHovered || isSelected || isDragged || isFocus || isSearchMatch ? 1 : 0;
      const targetScale = isDragged ? 1.16 : isHovered ? 1.12 : isSelected || isFocus ? 1.07 : 1;
      const shouldShowLabel =
        isSelf ||
        isNbr ||
        isFocus ||
        isSearchMatch ||
        this.camera.k >= 0.88 ||
        (this.camera.k >= 0.52 && n.degree >= 3);
      const targetLabelAlpha = shouldShowLabel ? targetAlpha : 0;

      let anim = this.nodeAnimMap.get(n.id);
      if (!anim) {
        anim = {
          alpha: targetAlpha,
          halo: targetHalo,
          scale: targetScale,
          labelAlpha: targetLabelAlpha,
        };
        this.nodeAnimMap.set(n.id, anim);
      } else {
        anim.alpha = lerp(anim.alpha, targetAlpha, animEase);
        anim.halo = lerp(anim.halo, targetHalo, animEase);
        anim.scale = lerp(anim.scale, targetScale, animEase);
        anim.labelAlpha = lerp(anim.labelAlpha, targetLabelAlpha, animEase);
      }

      const color = GRAPH_GROUP_META[n.data.group]?.color || "#94a3b8";
      const drawnR = n.visualRadius * anim.scale;

      if (anim.halo > 0.02) {
        ctx.globalAlpha = anim.alpha * anim.halo * 0.24;
        ctx.fillStyle = isFocus || isSelected ? "#34d399" : color;
        ctx.beginPath();
        ctx.arc(
          n.x,
          n.y,
          drawnR + (4.5 + anim.halo * 3.5) / Math.max(0.7, this.camera.k),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      ctx.globalAlpha = anim.alpha;
      ctx.beginPath();
      ctx.arc(n.x, n.y, drawnR, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = (isSelf || isFocus ? 2 : 1.15) / Math.max(0.65, this.camera.k);
      ctx.strokeStyle = darkTheme ? "#0d1410" : "#ffffff";
      ctx.stroke();

      if (anim.labelAlpha > 0.03) {
        const fontSize = clamp(10.5 / Math.pow(this.camera.k, 0.38), 7.8, 13.5);
        ctx.globalAlpha = anim.labelAlpha;
        ctx.font = `${isSelf || isFocus ? "700" : "600"} ${fontSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = darkTheme ? DARK_LABEL_FILL : LIGHT_LABEL_FILL;
        ctx.fillText(
          truncateLabel(n.data.label),
          n.x,
          n.y + drawnR + 3.5 / Math.max(0.7, this.camera.k)
        );
      }
    }

    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
