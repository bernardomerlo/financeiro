import Matter from "matter-js";
import { describe, expect, it } from "vitest";
import type {
  HubGraphEdge,
  HubGraphNode,
} from "@/modules/knowledge/graph-builder";
import {
  DEFAULT_CONSTRAINT_ITERATIONS,
  DEFAULT_FORCE_FIELD_BUFFER,
  GraphPhysicsWorld,
} from "./graph-physics";

function makeNode(
  id: string,
  overrides: Partial<HubGraphNode> = {}
): HubGraphNode {
  return {
    id,
    entityType: "note",
    group: "system",
    label: id,
    subtitle: "Nota de teste",
    href: `/notas/${id}`,
    degree: 0,
    ...overrides,
  };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  kind: HubGraphEdge["kind"] = "link"
): HubGraphEdge {
  return { id, source, target, kind };
}

describe("GraphPhysicsWorld (Matter.js joshw.io architecture)", () => {
  it("initializes Matter.js engine with zero gravity and constraintIterations = 7", () => {
    const world = new GraphPhysicsWorld({
      repelStrength: 520,
      linkDistance: 75,
      centerStrength: 0.035,
    });

    expect(world.engine.gravity.x).toBe(0);
    expect(world.engine.gravity.y).toBe(0);
    expect(world.engine.constraintIterations).toBe(DEFAULT_CONSTRAINT_ITERATIONS);
    expect(world.engine.constraintIterations).toBe(7);

    world.destroy();
  });

  it("creates circular node bodies with force-field physicalRadius > visualRadius and joshw.io body properties", () => {
    const world = new GraphPhysicsWorld({
      repelStrength: 420,
      linkDistance: 75,
      centerStrength: 0.03,
    });

    world.setGraph(
      [makeNode("a"), makeNode("b", { group: "tech" })],
      [makeEdge("e1", "a", "b")]
    );

    const nodes = world.getNodes();
    expect(nodes).toHaveLength(2);

    for (const n of nodes) {
      expect(n.physicalRadius).toBeGreaterThan(n.visualRadius);
      expect(n.physicalRadius - n.visualRadius).toBeCloseTo(
        DEFAULT_FORCE_FIELD_BUFFER,
        5
      );
      expect(n.body.circleRadius).toBeCloseTo(n.physicalRadius, 4);
      expect(n.body.friction).toBe(1);
      expect(n.body.density).toBeCloseTo(0.1, 5);
      expect(n.body.restitution).toBe(0);
      expect(n.body.frictionAir).toBeCloseTo(0.09, 5);
      expect(n.body.frictionStatic).toBe(1);
    }

    // Place two nodes on top of each other and verify the force-field pushes them apart
    const [nodeA, nodeB] = nodes;
    Matter.Body.setPosition(nodeA.body, { x: 0, y: 0 });
    Matter.Body.setPosition(nodeB.body, { x: 2, y: 0 });
    for (let i = 0; i < 45; i++) {
      world.step(1000 / 60);
    }
    const separation = Math.hypot(nodeB.x - nodeA.x, nodeB.y - nodeA.y);
    expect(separation).toBeGreaterThan(nodeA.visualRadius + nodeB.visualRadius + 10);

    world.destroy();
  });

  it("builds 4 static border walls that keep bodies contained inside world bounds", () => {
    const world = new GraphPhysicsWorld({
      repelStrength: 300,
      linkDistance: 70,
      centerStrength: 0,
      isLocal: true,
    });

    world.setGraph([makeNode("runner")], []);

    const borders = world.getBorderBodies();
    expect(borders).toHaveLength(4);
    for (const wall of borders) {
      expect(wall.isStatic).toBe(true);
    }

    const bounds = world.getWorldBounds();
    const runner = world.getNodeById("runner")!;
    // Launch node hard toward the right wall
    Matter.Body.setPosition(runner.body, { x: bounds.maxX - 40, y: 0 });
    Matter.Body.setVelocity(runner.body, { x: 22, y: 12 });

    for (let i = 0; i < 60; i++) {
      world.step(1000 / 60);
    }

    expect(runner.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(runner.x).toBeLessThanOrEqual(bounds.maxX);
    expect(runner.y).toBeGreaterThanOrEqual(bounds.minY);
    expect(runner.y).toBeLessThanOrEqual(bounds.maxY);

    world.destroy();
  });

  it("moves dragged node via spring constraint and pulls connected neighbors along edges", () => {
    const world = new GraphPhysicsWorld({
      repelStrength: 180,
      linkDistance: 70,
      centerStrength: 0,
    });

    world.setGraph(
      [makeNode("a"), makeNode("b"), makeNode("c", { group: "personal" })],
      [makeEdge("e1", "a", "b", "link")]
    );

    const nodeA = world.getNodeById("a")!;
    const nodeB = world.getNodeById("b")!;
    const nodeC = world.getNodeById("c")!;

    Matter.Body.setPosition(nodeA.body, { x: 0, y: 0 });
    Matter.Body.setPosition(nodeB.body, { x: 70, y: 0 });
    Matter.Body.setPosition(nodeC.body, { x: -240, y: 200 });
    Matter.Body.setVelocity(nodeA.body, { x: 0, y: 0 });
    Matter.Body.setVelocity(nodeB.body, { x: 0, y: 0 });
    Matter.Body.setVelocity(nodeC.body, { x: 0, y: 0 });

    const initialBx = nodeB.body.position.x;

    // Drag node A strongly to the right via spring constraint
    expect(world.startDrag("a", 0, 0)).toBe(true);
    expect(world.getDraggedNodeId()).toBe("a");
    world.updateDrag(220, 0);

    for (let i = 0; i < 45; i++) {
      world.step(1000 / 60);
    }

    expect(nodeA.x).toBeGreaterThan(150);
    // Connected node B should be pulled significantly to the right by the edge constraint
    expect(nodeB.x).toBeGreaterThan(initialBx + 55);
    // Unconnected distant node C should stay far from A's drag target
    expect(nodeC.x).toBeLessThan(-100);

    world.endDrag();
    expect(world.getDraggedNodeId()).toBeNull();

    world.destroy();
  });

  it("performs accurate hit-testing and handles dynamic parameter updates without NaN", () => {
    const world = new GraphPhysicsWorld({
      repelStrength: 520,
      linkDistance: 75,
      centerStrength: 0.035,
    });

    world.setGraph(
      [makeNode("n1"), makeNode("n2"), makeNode("n3")],
      [makeEdge("e1", "n1", "n2"), makeEdge("e2", "n2", "n3", "tag")]
    );

    const n1 = world.getNodeById("n1")!;
    const n2 = world.getNodeById("n2")!;
    const n3 = world.getNodeById("n3")!;

    Matter.Body.setPosition(n1.body, { x: -100, y: 0 });
    Matter.Body.setPosition(n2.body, { x: 0, y: 0 });
    Matter.Body.setPosition(n3.body, { x: 100, y: 0 });
    n1.x = -100;
    n1.y = 0;
    n2.x = 0;
    n2.y = 0;
    n3.x = 100;
    n3.y = 0;

    expect(world.findNodeAt(-100, 0, 1)?.id).toBe("n1");
    expect(world.findNodeAt(2, -1, 1)?.id).toBe("n2");
    expect(world.findNodeAt(100, 3, 1)?.id).toBe("n3");
    expect(world.findNodeAt(400, 400, 1)).toBeNull();

    // Update physics parameters aggressively (including edge-case values) and step
    world.updateParams({
      repelStrength: 1100,
      linkDistance: 140,
      centerStrength: 0.1,
    });
    expect(world.getEdges()[0].constraint.length).toBe(140);
    expect(world.getEdges()[1].constraint.length).toBeCloseTo(140 * 1.15, 4);

    world.reseed();
    for (let i = 0; i < 40; i++) {
      world.step(30); // larger delta triggers substepping
    }

    for (const n of world.getNodes()) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(Number.isFinite(n.body.velocity.x)).toBe(true);
      expect(Number.isFinite(n.body.velocity.y)).toBe(true);
    }

    // Preserve positions when filtering graph
    const savedPos = { x: n2.x, y: n2.y };
    world.setGraph([makeNode("n1"), makeNode("n2")], [makeEdge("e1", "n1", "n2")], {
      preservePositions: true,
    });
    const preservedN2 = world.getNodeById("n2")!;
    expect(preservedN2.x).toBeCloseTo(savedPos.x, 4);
    expect(preservedN2.y).toBeCloseTo(savedPos.y, 4);

    world.destroy();
    expect(world.getNodes()).toHaveLength(0);
    expect(world.getEdges()).toHaveLength(0);
  });

  it("scales cleanly to 160+ nodes using spatial-hash repulsion with finite coordinates inside bounds", () => {
    const world = new GraphPhysicsWorld({
      repelStrength: 520,
      linkDistance: 75,
      centerStrength: 0.035,
    });

    const nodes = Array.from({ length: 165 }, (_, i) =>
      makeNode(`n_${i}`, {
        group: i % 3 === 0 ? "system" : i % 3 === 1 ? "tech" : "personal",
      })
    );
    const edges = Array.from({ length: 164 }, (_, i) =>
      makeEdge(`e_${i}`, `n_${Math.floor(i / 4)}`, `n_${i + 1}`)
    );

    world.setGraph(nodes, edges);
    for (let i = 0; i < 30; i++) {
      world.step(1000 / 60);
    }

    const bounds = world.getWorldBounds();
    expect(world.getNodes()).toHaveLength(165);
    for (const n of world.getNodes()) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(n.x).toBeGreaterThanOrEqual(bounds.minX);
      expect(n.x).toBeLessThanOrEqual(bounds.maxX);
      expect(n.y).toBeGreaterThanOrEqual(bounds.minY);
      expect(n.y).toBeLessThanOrEqual(bounds.maxY);
    }

    world.destroy();
  });
});
