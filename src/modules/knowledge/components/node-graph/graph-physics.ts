import Matter from "matter-js";
import type {
  GraphNodeGroup,
  HubGraphEdge,
  HubGraphNode,
} from "@/modules/knowledge/graph-builder";

const ALL_GROUPS: GraphNodeGroup[] = [
  "system",
  "ticket_open",
  "ticket_done",
  "contact",
  "tech",
  "course",
  "project",
  "personal",
  "bujo_day",
  "book",
  "tag",
];

/**
 * Default invisible force-field buffer (in world units) added to each node's
 * visual radius when constructing its Matter.js collision circle — directly
 * inspired by Josh Warren's node graph (`joshw.io/posts/node-graph`), where
 * physical circles collide and repel organically without ever visually
 * overlapping.
 */
export const DEFAULT_FORCE_FIELD_BUFFER = 15;
export const DEFAULT_CONSTRAINT_ITERATIONS = 7;
export const DRAG_SPRING_STIFFNESS = 0.2;
const REFERENCE_STEP_MS = 1000 / 60;
const WALL_THICKNESS = 120;
const MAX_BODY_SPEED = 24;
const REPULSION_CUTOFF_DIST = 310;
const REPULSION_CUTOFF_SQ = REPULSION_CUTOFF_DIST * REPULSION_CUTOFF_DIST;

export interface GraphPhysicsParams {
  repelStrength: number;
  linkDistance: number;
  centerStrength: number;
  forceFieldBuffer?: number;
}

export interface GraphPhysicsOptions extends GraphPhysicsParams {
  isLocal?: boolean;
  focusNodeId?: string;
}

export interface PhysicsNode {
  id: string;
  data: HubGraphNode;
  body: Matter.Body;
  visualRadius: number;
  physicalRadius: number;
  degree: number;
  x: number;
  y: number;
}

export interface PhysicsEdge {
  id: string;
  source: PhysicsNode;
  target: PhysicsNode;
  kind: HubGraphEdge["kind"];
  constraint: Matter.Constraint;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function computeWorldBounds(nodeCount: number, isLocal: boolean): WorldBounds {
  const safeCount = Math.max(1, nodeCount);
  if (isLocal) {
    const halfW = clamp(280 + Math.sqrt(safeCount) * 78, 340, 920);
    const halfH = clamp(220 + Math.sqrt(safeCount) * 64, 270, 760);
    return {
      minX: -halfW,
      maxX: halfW,
      minY: -halfH,
      maxY: halfH,
      width: halfW * 2,
      height: halfH * 2,
    };
  }

  const baseHalf = clamp(340 + Math.sqrt(safeCount) * 102, 520, 2200);
  const halfW = Math.round(baseHalf * 1.15);
  const halfH = Math.round(baseHalf * 0.95);
  return {
    minX: -halfW,
    maxX: halfW,
    minY: -halfH,
    maxY: halfH,
    width: halfW * 2,
    height: halfH * 2,
  };
}

function computeVisualRadius(degree: number, isCenter: boolean): number {
  if (isCenter) return 9.5;
  return Math.min(12.5, Math.max(4.5, 4.2 + Math.sqrt(Math.max(0, degree)) * 1.4));
}

function computeEdgeLength(kind: HubGraphEdge["kind"], linkDistance: number): number {
  const safeDist = clamp(linkDistance, 25, 240);
  return kind === "tag" ? safeDist * 1.15 : safeDist;
}

function computeEdgeStiffness(
  kind: HubGraphEdge["kind"],
  sourceDegree: number,
  targetDegree: number
): number {
  const base = kind === "tag" ? 0.008 : kind === "reading" ? 0.015 : 0.02;
  const maxDeg = Math.max(sourceDegree, targetDegree, 1);
  return clamp(base / Math.pow(maxDeg, 0.3), 0.0035, 0.024);
}

/**
 * Pure Matter.js physics engine for the Knowledge Hub Node Graph.
 *
 * Implements the core design of Josh Warren's `joshw.io/posts/node-graph`:
 * - Zero gravity (`gravity.x = 0`, `gravity.y = 0`)
 * - `constraintIterations = 7` for calm, non-bouncy spring resolution
 * - Circular rigid bodies with an invisible force-field buffer (`physicalRadius > visualRadius`)
 *   and `{ friction: 1, density: 0.1, restitution: 0, frictionAir: 0.09, frictionStatic: 1 }`
 * - Four static boundary walls containing nodes inside the navigable world
 * - Elastic `Matter.Constraint` links between connected nodes
 * - Interactive `stiffness: 0.2` spring drag constraint enabling tactile grabbing,
 *   colliding with neighbor force-fields, and natural air-damped flinging
 */
export class GraphPhysicsWorld {
  public readonly engine: Matter.Engine;

  private params: Required<GraphPhysicsParams>;
  private isLocal: boolean;
  private focusNodeId: string | undefined;
  private reseedCounter = 0;

  private bounds: WorldBounds;
  private borderBodies: Matter.Body[] = [];
  private nodes: PhysicsNode[] = [];
  private nodeMap: Map<string, PhysicsNode> = new Map();
  private edges: PhysicsEdge[] = [];
  private neighborMap: Map<string, Set<string>> = new Map();

  private dragConstraint: Matter.Constraint | null = null;
  private draggedNodeId: string | null = null;

  constructor(options: GraphPhysicsOptions) {
    this.engine = Matter.Engine.create();
    this.engine.gravity.x = 0;
    this.engine.gravity.y = 0;
    this.engine.constraintIterations = DEFAULT_CONSTRAINT_ITERATIONS;

    this.isLocal = Boolean(options.isLocal);
    this.focusNodeId = options.focusNodeId;
    this.params = {
      repelStrength: clamp(options.repelStrength, 60, 2000),
      linkDistance: clamp(options.linkDistance, 25, 240),
      centerStrength: clamp(options.centerStrength, 0, 0.25),
      forceFieldBuffer: clamp(
        options.forceFieldBuffer ?? DEFAULT_FORCE_FIELD_BUFFER,
        4,
        40
      ),
    };

    this.bounds = computeWorldBounds(12, this.isLocal);
    this.rebuildBorders();
  }

  public setGraph(
    rawNodes: HubGraphNode[],
    rawEdges: HubGraphEdge[],
    options?: {
      preservePositions?: boolean;
      isLocal?: boolean;
      focusNodeId?: string;
    }
  ): void {
    const preservePositions = options?.preservePositions !== false;
    if (options?.isLocal !== undefined) this.isLocal = options.isLocal;
    if (options && "focusNodeId" in options) this.focusNodeId = options.focusNodeId;

    const prevPositions = new Map<string, { x: number; y: number }>();
    if (preservePositions) {
      for (const n of this.nodes) {
        if (Number.isFinite(n.body.position.x) && Number.isFinite(n.body.position.y)) {
          prevPositions.set(n.id, { x: n.body.position.x, y: n.body.position.y });
        }
      }
    }

    this.endDrag();
    Matter.World.clear(this.engine.world, false);

    this.bounds = computeWorldBounds(rawNodes.length, this.isLocal);
    this.rebuildBorders();

    const degreeMap = new Map<string, number>();
    const neighborMap = new Map<string, Set<string>>();
    for (const n of rawNodes) {
      neighborMap.set(n.id, new Set());
    }
    for (const e of rawEdges) {
      if (e.source === e.target) continue;
      if (!neighborMap.has(e.source) || !neighborMap.has(e.target)) continue;
      degreeMap.set(e.source, (degreeMap.get(e.source) ?? 0) + 1);
      degreeMap.set(e.target, (degreeMap.get(e.target) ?? 0) + 1);
      neighborMap.get(e.source)?.add(e.target);
      neighborMap.get(e.target)?.add(e.source);
    }

    const groupAngleMap = new Map<GraphNodeGroup, number>();
    ALL_GROUPS.forEach((group, idx) => {
      groupAngleMap.set(group, (idx / ALL_GROUPS.length) * Math.PI * 2);
    });

    const physicsNodes: PhysicsNode[] = [];
    const nodeMap = new Map<string, PhysicsNode>();
    const bodiesToAdd: Matter.Body[] = [];

    for (const n of rawNodes) {
      const deg = degreeMap.get(n.id) ?? 0;
      const isCenter = this.isLocal && n.id === this.focusNodeId;
      const visualRadius = computeVisualRadius(deg, isCenter);
      const physicalRadius = visualRadius + this.params.forceFieldBuffer;

      const pad = physicalRadius + 12;
      const prev = prevPositions.get(n.id);
      let initX: number;
      let initY: number;

      if (prev) {
        initX = clamp(prev.x, this.bounds.minX + pad, this.bounds.maxX - pad);
        initY = clamp(prev.y, this.bounds.minY + pad, this.bounds.maxY - pad);
      } else if (isCenter) {
        initX = 0;
        initY = 0;
      } else {
        const seedTag = `${n.id}_${this.reseedCounter}`;
        const baseAngle = groupAngleMap.get(n.group) ?? 0;
        const angle = baseAngle + (hashSeed(seedTag) - 0.5) * 1.05;
        const minRing = this.isLocal ? 72 : 95;
        const spreadRing = this.isLocal
          ? Math.min(180, this.bounds.height * 0.34)
          : Math.min(360, this.bounds.height * 0.42);
        const dist = minRing + hashSeed(`${seedTag}_r`) * spreadRing;
        initX = clamp(
          Math.cos(angle) * dist,
          this.bounds.minX + pad,
          this.bounds.maxX - pad
        );
        initY = clamp(
          Math.sin(angle) * dist,
          this.bounds.minY + pad,
          this.bounds.maxY - pad
        );
      }

      const body = Matter.Bodies.circle(initX, initY, physicalRadius, {
        friction: 1,
        density: 0.1,
        restitution: 0,
        frictionAir: 0.09,
        frictionStatic: 1,
        label: n.id,
      });

      const nodeObj: PhysicsNode = {
        id: n.id,
        data: { ...n, degree: deg },
        body,
        visualRadius,
        physicalRadius,
        degree: deg,
        x: body.position.x,
        y: body.position.y,
      };

      physicsNodes.push(nodeObj);
      nodeMap.set(n.id, nodeObj);
      bodiesToAdd.push(body);
    }

    const physicsEdges: PhysicsEdge[] = [];
    const constraintsToAdd: Matter.Constraint[] = [];
    for (const e of rawEdges) {
      if (e.source === e.target) continue;
      const source = nodeMap.get(e.source);
      const target = nodeMap.get(e.target);
      if (!source || !target) continue;

      const length = computeEdgeLength(e.kind, this.params.linkDistance);
      const stiffness = computeEdgeStiffness(e.kind, source.degree, target.degree);
      const constraint = Matter.Constraint.create({
        bodyA: source.body,
        bodyB: target.body,
        length,
        stiffness,
        damping: 0.18,
      });

      physicsEdges.push({
        id: e.id,
        source,
        target,
        kind: e.kind,
        constraint,
      });
      constraintsToAdd.push(constraint);
    }

    if (bodiesToAdd.length > 0) {
      Matter.Composite.add(this.engine.world, bodiesToAdd);
    }
    if (constraintsToAdd.length > 0) {
      Matter.Composite.add(this.engine.world, constraintsToAdd);
    }

    this.nodes = physicsNodes;
    this.nodeMap = nodeMap;
    this.edges = physicsEdges;
    this.neighborMap = neighborMap;
  }

  public updateParams(partial: Partial<GraphPhysicsParams>): void {
    if (partial.repelStrength !== undefined) {
      this.params.repelStrength = clamp(partial.repelStrength, 60, 2000);
    }
    if (partial.linkDistance !== undefined) {
      this.params.linkDistance = clamp(partial.linkDistance, 25, 240);
      for (const edge of this.edges) {
        edge.constraint.length = computeEdgeLength(
          edge.kind,
          this.params.linkDistance
        );
      }
    }
    if (partial.centerStrength !== undefined) {
      this.params.centerStrength = clamp(partial.centerStrength, 0, 0.25);
    }
    if (partial.forceFieldBuffer !== undefined) {
      this.params.forceFieldBuffer = clamp(partial.forceFieldBuffer, 4, 40);
    }
  }

  public getParams(): Readonly<Required<GraphPhysicsParams>> {
    return this.params;
  }

  /**
   * Re-scatters all nodes across their semantic group sectors and applies a
   * gentle radial/swirl velocity impulse so the physics engine smoothly settles
   * into a fresh layout.
   */
  public reseed(): void {
    this.reseedCounter += 1;
    this.endDrag();

    const groupAngleMap = new Map<GraphNodeGroup, number>();
    ALL_GROUPS.forEach((group, idx) => {
      groupAngleMap.set(group, (idx / ALL_GROUPS.length) * Math.PI * 2);
    });

    for (const n of this.nodes) {
      const isCenter = this.isLocal && n.id === this.focusNodeId;
      const pad = n.physicalRadius + 12;
      if (isCenter) {
        Matter.Body.setPosition(n.body, { x: 0, y: 0 });
        Matter.Body.setVelocity(n.body, { x: 0, y: 0 });
      } else {
        const seedTag = `${n.id}_reseed_${this.reseedCounter}`;
        const baseAngle = groupAngleMap.get(n.data.group) ?? 0;
        const angle =
          baseAngle +
          this.reseedCounter * 0.65 +
          (hashSeed(seedTag) - 0.5) * 1.35;
        const minRing = this.isLocal ? 70 : 95;
        const spreadRing = this.isLocal
          ? Math.min(190, this.bounds.height * 0.36)
          : Math.min(390, this.bounds.height * 0.44);
        const dist = minRing + hashSeed(`${seedTag}_r`) * spreadRing;

        const nextX = clamp(
          Math.cos(angle) * dist,
          this.bounds.minX + pad,
          this.bounds.maxX - pad
        );
        const nextY = clamp(
          Math.sin(angle) * dist,
          this.bounds.minY + pad,
          this.bounds.maxY - pad
        );
        Matter.Body.setPosition(n.body, { x: nextX, y: nextY });
        Matter.Body.setVelocity(n.body, {
          x: Math.cos(angle + 0.35) * 2.2,
          y: Math.sin(angle + 0.35) * 2.2,
        });
      }
      n.x = n.body.position.x;
      n.y = n.body.position.y;
    }
  }

  public startDrag(nodeId: string, worldX: number, worldY: number): boolean {
    this.endDrag();
    const node = this.nodeMap.get(nodeId);
    if (!node) return false;

    const pad = node.physicalRadius + 4;
    const targetX = clamp(worldX, this.bounds.minX + pad, this.bounds.maxX - pad);
    const targetY = clamp(worldY, this.bounds.minY + pad, this.bounds.maxY - pad);

    const constraint = Matter.Constraint.create({
      pointA: { x: targetX, y: targetY },
      bodyB: node.body,
      pointB: { x: 0, y: 0 },
      length: 0,
      stiffness: DRAG_SPRING_STIFFNESS,
      damping: 0.12,
    });

    Matter.Composite.add(this.engine.world, constraint);
    this.dragConstraint = constraint;
    this.draggedNodeId = nodeId;
    return true;
  }

  public updateDrag(worldX: number, worldY: number): void {
    if (!this.dragConstraint || !this.draggedNodeId) return;
    const node = this.nodeMap.get(this.draggedNodeId);
    const pad = (node?.physicalRadius ?? 20) + 4;
    this.dragConstraint.pointA.x = clamp(
      worldX,
      this.bounds.minX + pad,
      this.bounds.maxX - pad
    );
    this.dragConstraint.pointA.y = clamp(
      worldY,
      this.bounds.minY + pad,
      this.bounds.maxY - pad
    );
  }

  public endDrag(): void {
    if (this.dragConstraint) {
      Matter.Composite.remove(this.engine.world, this.dragConstraint);
      this.dragConstraint = null;
    }
    this.draggedNodeId = null;
  }

  public getDraggedNodeId(): string | null {
    return this.draggedNodeId;
  }

  public step(deltaMs = REFERENCE_STEP_MS): void {
    if (this.nodes.length === 0) return;

    const safeDelta = Number.isFinite(deltaMs) ? clamp(deltaMs, 4, 34) : REFERENCE_STEP_MS;
    const subSteps = safeDelta > 20 ? 2 : 1;
    const stepDt = clamp(safeDelta / subSteps, 4, 18);

    for (let s = 0; s < subSteps; s++) {
      this.applyGraphForces(stepDt);
      Matter.Engine.update(this.engine, stepDt);
      this.sanitizeBodies();
    }
  }

  public findNodeAt(worldX: number, worldY: number, zoom = 1): PhysicsNode | null {
    if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) return null;
    const safeZoom = Math.max(0.4, Number.isFinite(zoom) ? zoom : 1);
    const hitPad = 7 / safeZoom;

    let best: PhysicsNode | null = null;
    let bestDist = Infinity;

    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      const maxHitR = Math.max(n.visualRadius + hitPad, n.visualRadius * 1.45);
      const dist = Math.hypot(n.x - worldX, n.y - worldY);
      if (dist <= maxHitR && dist < bestDist) {
        best = n;
        bestDist = dist;
      }
    }

    return best;
  }

  public getNodes(): readonly PhysicsNode[] {
    return this.nodes;
  }

  public getNodeById(id: string): PhysicsNode | undefined {
    return this.nodeMap.get(id);
  }

  public getEdges(): readonly PhysicsEdge[] {
    return this.edges;
  }

  public getNeighbors(id: string): Set<string> {
    return this.neighborMap.get(id) ?? new Set<string>();
  }

  public getBorderBodies(): readonly Matter.Body[] {
    return this.borderBodies;
  }

  public getWorldBounds(): WorldBounds {
    return this.bounds;
  }

  public getBoundingBox(): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null {
    if (this.nodes.length === 0) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of this.nodes) {
      minX = Math.min(minX, n.x - n.visualRadius);
      maxX = Math.max(maxX, n.x + n.visualRadius);
      minY = Math.min(minY, n.y - n.visualRadius);
      maxY = Math.max(maxY, n.y + n.visualRadius);
    }
    if (!Number.isFinite(minX)) return null;
    return { minX, maxX, minY, maxY };
  }

  public destroy(): void {
    this.endDrag();
    Matter.World.clear(this.engine.world, false);
    Matter.Engine.clear(this.engine);
    this.nodes = [];
    this.nodeMap.clear();
    this.edges = [];
    this.neighborMap.clear();
    this.borderBodies = [];
  }

  private rebuildBorders(): void {
    const { minX, maxX, minY, maxY, width, height } = this.bounds;
    const t = WALL_THICKNESS;
    const wallOptions: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      restitution: 0.08,
      friction: 0.6,
    };

    const top = Matter.Bodies.rectangle(
      0,
      minY - t / 2,
      width + t * 2,
      t,
      { ...wallOptions, label: "border-top" }
    );
    const bottom = Matter.Bodies.rectangle(
      0,
      maxY + t / 2,
      width + t * 2,
      t,
      { ...wallOptions, label: "border-bottom" }
    );
    const left = Matter.Bodies.rectangle(
      minX - t / 2,
      0,
      t,
      height + t * 2,
      { ...wallOptions, label: "border-left" }
    );
    const right = Matter.Bodies.rectangle(
      maxX + t / 2,
      0,
      t,
      height + t * 2,
      { ...wallOptions, label: "border-right" }
    );

    this.borderBodies = [top, bottom, left, right];
    Matter.Composite.add(this.engine.world, this.borderBodies);
  }

  private applyGraphForces(stepDt: number): void {
    const count = this.nodes.length;
    // Scale forces so Matter's deltaTime^2 Verlet integration produces frame-rate
    // consistent velocity deltas: dv = (force / mass) * stepDt^2.
    const dvToForceUnit = 1 / (REFERENCE_STEP_MS * stepDt);
    const centerFactor = this.params.centerStrength * 0.055 * dvToForceUnit;
    const repelStrength = this.params.repelStrength;

    // 1. Center attraction (with extra gentle anchor for local focus node)
    for (let i = 0; i < count; i++) {
      const n = this.nodes[i];
      if (n.id === this.draggedNodeId) continue;

      const isFocus = this.isLocal && n.id === this.focusNodeId;
      const pull = isFocus
        ? Math.max(centerFactor * 3.8, 0.008 * dvToForceUnit)
        : centerFactor;

      if (pull > 0) {
        const fx = -n.body.position.x * pull * n.body.mass;
        const fy = -n.body.position.y * pull * n.body.mass;
        Matter.Body.applyForce(n.body, n.body.position, { x: fx, y: fy });
      }
    }

    // 2. Soft Coulomb repulsion with spatial cutoff (uses spatial hash grid for large graphs)
    if (repelStrength <= 0 || count < 2) return;

    if (count <= 140) {
      for (let i = 0; i < count; i++) {
        const a = this.nodes[i];
        for (let j = i + 1; j < count; j++) {
          this.applyPairRepulsion(a, this.nodes[j], repelStrength, dvToForceUnit);
        }
      }
      return;
    }

    const cellSize = REPULSION_CUTOFF_DIST;
    const grid = new Map<string, number[]>();
    for (let i = 0; i < count; i++) {
      const b = this.nodes[i].body.position;
      const cx = Math.floor(b.x / cellSize);
      const cy = Math.floor(b.y / cellSize);
      const key = `${cx},${cy}`;
      const bucket = grid.get(key);
      if (bucket) bucket.push(i);
      else grid.set(key, [i]);
    }

    for (let i = 0; i < count; i++) {
      const a = this.nodes[i];
      const cx = Math.floor(a.body.position.x / cellSize);
      const cy = Math.floor(a.body.position.y / cellSize);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(`${cx + ox},${cy + oy}`);
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const j = bucket[k];
            if (j <= i) continue;
            this.applyPairRepulsion(a, this.nodes[j], repelStrength, dvToForceUnit);
          }
        }
      }
    }
  }

  private applyPairRepulsion(
    a: PhysicsNode,
    b: PhysicsNode,
    repelStrength: number,
    dvToForceUnit: number
  ): void {
    const dx = b.body.position.x - a.body.position.x;
    const dy = b.body.position.y - a.body.position.y;
    const distSq = dx * dx + dy * dy + 64;
    if (distSq > REPULSION_CUTOFF_SQ) return;

    const dist = Math.sqrt(distSq);
    const dv = Math.min(2.2, repelStrength / distSq);
    const ux = dx / dist;
    const uy = dy / dist;

    if (a.id !== this.draggedNodeId) {
      const fa = dv * dvToForceUnit * a.body.mass;
      Matter.Body.applyForce(a.body, a.body.position, { x: -ux * fa, y: -uy * fa });
    }
    if (b.id !== this.draggedNodeId) {
      const fb = dv * dvToForceUnit * b.body.mass;
      Matter.Body.applyForce(b.body, b.body.position, { x: ux * fb, y: uy * fb });
    }
  }

  private sanitizeBodies(): void {
    const { minX, maxX, minY, maxY } = this.bounds;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const body = n.body;
      let bx = body.position.x;
      let by = body.position.y;
      let vx = body.velocity.x;
      let vy = body.velocity.y;

      if (!Number.isFinite(bx) || !Number.isFinite(by)) {
        bx = 0;
        by = 0;
        vx = 0;
        vy = 0;
        Matter.Body.setPosition(body, { x: bx, y: by });
        Matter.Body.setVelocity(body, { x: 0, y: 0 });
      } else {
        // Hard safety clamp inside world bounds in case an extreme impulse occurs
        const pad = n.physicalRadius;
        const clampedX = clamp(bx, minX + pad, maxX - pad);
        const clampedY = clamp(by, minY + pad, maxY - pad);
        if (clampedX !== bx || clampedY !== by) {
          bx = clampedX;
          by = clampedY;
          Matter.Body.setPosition(body, { x: bx, y: by });
        }

        if (!Number.isFinite(vx) || !Number.isFinite(vy)) {
          Matter.Body.setVelocity(body, { x: 0, y: 0 });
        } else {
          const speed = Math.hypot(vx, vy);
          if (speed > MAX_BODY_SPEED) {
            const scale = MAX_BODY_SPEED / speed;
            Matter.Body.setVelocity(body, { x: vx * scale, y: vy * scale });
          }
        }
      }

      n.x = body.position.x;
      n.y = body.position.y;
    }
  }
}
