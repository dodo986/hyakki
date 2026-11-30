import { describe, expect, it } from "vite-plus/test";

import { analyzeWorkflowGraph } from "./workflowGraph";
import {
  canInsertCanvasKind,
  compileCanvas,
  reconnectCanvasOutput,
  removeCanvasNode,
  readCanvas,
  type CanvasWorkflow,
} from "./workflowCanvas.logic";

const nodes = [
  { id: "start", kind: "start" },
  { id: "decision", kind: "condition" },
  { id: "yes", kind: "agent" },
  { id: "no", kind: "agent" },
  { id: "end", kind: "end" },
];
const edges = [
  { from: "start", to: "decision" },
  { from: "decision", to: "yes", branch: "yes" as const },
  { from: "decision", to: "no", branch: "no" as const },
  { from: "yes", to: "end" },
  { from: "no", to: "end" },
];

describe("workflow graph analysis", () => {
  it("recognizes both outcomes and their join without relying on node positions", () => {
    const result = analyzeWorkflowGraph(nodes.toReversed(), edges);
    expect(result?.order[0]).toBe("start");
    expect(result?.order.at(-1)).toBe("end");
    expect(result?.branches.get("decision")).toEqual({ yes: "yes", no: "no" });
    expect(result?.predecessors.get("end")).toEqual(["yes", "no"]);
  });

  it("rejects missing outcomes, cycles, disconnected steps and unknown endpoints", () => {
    expect(
      analyzeWorkflowGraph(
        nodes,
        edges.filter((edge) => edge.branch !== "no"),
      ),
    ).toBeNull();
    expect(analyzeWorkflowGraph(nodes, [...edges, { from: "end", to: "decision" }])).toBeNull();
    expect(analyzeWorkflowGraph([...nodes, { id: "orphan", kind: "agent" }], edges)).toBeNull();
    expect(analyzeWorkflowGraph(nodes, [...edges, { from: "yes", to: "missing" }])).toBeNull();
  });

  it("accepts the legacy linear condition used in saved canvases", () => {
    expect(
      analyzeWorkflowGraph(
        nodes.filter((node) => node.id !== "yes" && node.id !== "no"),
        [
          { from: "start", to: "decision" },
          { from: "decision", to: "end" },
        ],
      )?.order,
    ).toEqual(["start", "decision", "end"]);
  });
});

it("compiles explicit branches and rejoins without executing both outcomes", () => {
  const graph: CanvasWorkflow = {
    name: "Branch review",
    version: 1,
    schedule: "",
    passResults: true,
    nodes: [
      { id: "start", kind: "start", x: 0, y: 0 },
      { id: "first", kind: "agent", x: 0, y: 0, name: "First", brief: "Inspect", threadId: "a" },
      {
        id: "check",
        kind: "condition",
        x: 0,
        y: 0,
        name: "Check",
        rule: "Ready?",
        threadId: "b",
        yes: { threadId: "", brief: "" },
        no: { threadId: "", brief: "" },
      },
      { id: "yes", kind: "agent", x: 0, y: 0, name: "Yes", brief: "Proceed", threadId: "c" },
      { id: "no", kind: "agent", x: 0, y: 0, name: "No", brief: "Revise", threadId: "d" },
      { id: "end", kind: "end", x: 0, y: 0 },
    ],
    edges: [
      { from: "start", to: "first" },
      { from: "first", to: "check" },
      { from: "check", to: "yes", branch: "yes" },
      { from: "check", to: "no", branch: "no" },
      { from: "yes", to: "end" },
      { from: "no", to: "end" },
    ],
  };
  const source = compileCanvas(graph);
  expect(readCanvas(source)).toEqual(graph);
  expect(canInsertCanvasKind(graph, "check", "agent")).toBe(false);
  expect(removeCanvasNode(graph, "check")).toBeNull();
  const draft = reconnectCanvasOutput(graph, "check", "end", "yes")!;
  expect(draft.edges).toContainEqual({ from: "check", to: "end", branch: "yes" });
  expect(() => compileCanvas(draft)).toThrow();
  const restored = reconnectCanvasOutput(draft, "check", "yes", "yes")!;
  expect(readCanvas(compileCanvas(restored))).toEqual(restored);
  expect(reconnectCanvasOutput(graph, "yes", "check")).toBeNull();
  expect(reconnectCanvasOutput(graph, "yes", "start")).toBeNull();
  const incomplete = {
    ...graph,
    nodes: graph.nodes.filter((node) => node.id !== "yes"),
    edges: graph.edges.filter((edge) => edge.from !== "yes" && edge.to !== "yes"),
    loopLimit: 2,
  };
  const loop = reconnectCanvasOutput(incomplete, "check", "first", "yes")!;
  expect(loop.edges).toContainEqual({ from: "check", to: "first", branch: "yes", loop: true });
  const loopSource = compileCanvas(loop);
  expect(readCanvas(loopSource)).toEqual(loop);
  expect(loopSource).toContain('" · iteration " + visit');
  expect(loopSource).toContain('> 2) return yield* Hyakki.stop("Loop repeat limit reached")');
  expect(() => compileCanvas({ ...loop, loopLimit: 0 })).toThrow("loop repeat limit");
  expect(compileCanvas(loop)).toBe(loopSource);
  expect(() =>
    compileCanvas({
      ...loop,
      nodes: loop.nodes.map((node) =>
        node.id === "first" && node.kind === "agent"
          ? { ...node, stepKey: "Review · iteration 2" }
          : node,
      ),
    }),
  ).toThrow("Step names cannot end with an iteration number");
  expect(
    analyzeWorkflowGraph(
      loop.nodes,
      loop.edges.map((edge) => (edge.from === "no" ? { ...edge, loop: true } : edge)),
    ),
  ).toBeNull();
  expect(source).toContain('current = decision.value ? "yes" : "no"');
  expect(source).toContain('case "yes":');
  expect(source).toContain('case "no":');
  const withoutReply = {
    ...graph,
    nodes: graph.nodes.filter((node) => node.id !== "first"),
    edges: graph.edges
      .filter((edge) => edge.from !== "start" && edge.from !== "first")
      .concat({ from: "start", to: "check" }),
  };
  expect(() => compileCanvas(withoutReply)).toThrow("preceding reply on every path");
});
