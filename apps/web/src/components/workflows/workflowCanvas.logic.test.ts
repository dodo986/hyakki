import { describe, expect, it } from "vite-plus/test";

import {
  compileCanvas,
  canInsertCanvasKind,
  canInsertOnCanvasEdge,
  canvasYokaiChoices,
  duplicateCanvasNode,
  removeCanvasNode,
  fitCanvasView,
  insertCanvasNode,
  insertCanvasNodeOnEdge,
  moveCanvasNode,
  moveCanvasNodeToEdge,
  missingCanvasYokai,
  newCanvasWorkflow,
  readCanvas,
  revealCanvasNode,
  tidyCanvas,
  zoomCanvasAt,
  nameNewSteps,
  splitCanvasCondition,
  incompleteCanvasNode,
  withCanvasTarget,
  type CanvasWorkflow,
} from "./workflowCanvas.logic";
import { WORKFLOW_TEMPLATES, workflowTemplate } from "./workflowTemplates";

const graph: CanvasWorkflow = {
  name: "review",
  version: 1,
  schedule: "1 day",
  nodes: [
    { id: "start", kind: "start", x: 10, y: 20 },
    {
      id: "agent-1",
      kind: "agent",
      x: 300,
      y: 20,
      name: "Research",
      brief: 'Inspect "this"',
      threadId: "thread-1",
    },
    { id: "approve-1", kind: "approval", x: 600, y: 20, name: "Approve", question: "Continue?" },
    { id: "end", kind: "end", x: 900, y: 20 },
  ],
  edges: [
    { from: "start", to: "agent-1" },
    { from: "agent-1", to: "approve-1" },
    { from: "approve-1", to: "end" },
  ],
};

describe("visual workflow definitions", () => {
  it("splits existing condition outcomes into durable branch steps and inserts on one path", () => {
    const condition = {
      id: "check",
      kind: "condition" as const,
      x: 0,
      y: 0,
      name: "Check",
      rule: "Ready?",
      threadId: "thread-1",
      stepKey: "Check · old",
      yes: { threadId: "thread-1", brief: "Proceed" },
      no: { threadId: "thread-2", brief: "Revise" },
    };
    const original = insertCanvasNode({ ...graph, passResults: false }, "agent-1", condition)!;
    const split = splitCanvasCondition(
      original,
      "check",
      { yes: "yes-id", no: "no-id" },
      { yes: "Proceed", no: "Revise" },
    )!;
    expect(split.nodes.find((node) => node.id === "yes-id")).toMatchObject({
      stepKey: "Check · old/yes",
      brief: "Proceed",
      alwaysPassPrevious: true,
    });
    expect(split.nodes.find((node) => node.id === "no-id")).toMatchObject({
      stepKey: "Check · old/no",
      brief: "Revise",
      alwaysPassPrevious: true,
    });
    const yesEdge = split.edges.find((edge) => edge.from === "check" && edge.branch === "yes")!;
    expect(canInsertOnCanvasEdge(split, yesEdge, "approval")).toBe(true);
    const inserted = insertCanvasNodeOnEdge(split, yesEdge, {
      id: "approval",
      kind: "approval",
      x: 0,
      y: 0,
      name: "Confirm",
      question: "Continue?",
    })!;
    expect(inserted.edges).toContainEqual({ from: "check", to: "approval", branch: "yes" });
    expect(inserted.edges).toContainEqual({ from: "approval", to: "yes-id" });
    expect(inserted.edges).toContainEqual({ from: "check", to: "no-id", branch: "no" });
    expect(readCanvas(compileCanvas(inserted))).toEqual(inserted);
    const removed = removeCanvasNode(inserted, "approval")!;
    expect(removed.edges).toContainEqual({ from: "check", to: "yes-id", branch: "yes" });
    expect(removed.edges).toContainEqual({ from: "check", to: "no-id", branch: "no" });
    const noEdge = inserted.edges.find((edge) => edge.from === "check" && edge.branch === "no")!;
    const moved = moveCanvasNodeToEdge(inserted, "approval", noEdge)!;
    expect(moved.edges).toContainEqual({ from: "check", to: "approval", branch: "no" });
    expect(moved.edges).toContainEqual({ from: "check", to: "yes-id", branch: "yes" });
    expect(moved.nodes.find((node) => node.id === "approval")).toMatchObject({ name: "Confirm" });
    expect(moved.nodes.find((node) => node.id === "end")?.x).toBe(1760);
    expect(readCanvas(compileCanvas(moved))).toEqual(moved);
    expect(moveCanvasNodeToEdge(inserted, "agent-1", noEdge)).toBeNull();
  });
  it("offers only Yokais with uniquely owned conversations", () => {
    const profiles = [
      { id: "one", threadId: "shared" },
      { id: "two", threadId: "shared" },
      { id: "three", threadId: "unique" },
      { id: "four", threadId: null },
    ];
    expect(canvasYokaiChoices(profiles)).toEqual([profiles[2]]);
  });
  it("finds unavailable Yokais in agent, parallel and conditional steps", () => {
    const available = new Set(["thread-1"]);
    expect(missingCanvasYokai(graph, available)).toBeUndefined();
    const missingAgent = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.kind === "agent" ? { ...node, threadId: "removed" } : node,
      ),
    };
    expect(missingCanvasYokai(missingAgent, available)?.id).toBe("agent-1");
    const missingBranch: CanvasWorkflow = {
      ...graph,
      nodes: [
        ...graph.nodes,
        {
          id: "condition",
          kind: "condition",
          x: 0,
          y: 0,
          name: "Check",
          rule: "Ready?",
          threadId: "thread-1",
          yes: { threadId: "thread-1", brief: "Go" },
          no: { threadId: "removed", brief: "Stop" },
        },
      ],
    };
    expect(missingCanvasYokai(missingBranch, available)?.id).toBe("condition");
    const missingTeam: CanvasWorkflow = {
      ...graph,
      nodes: [
        ...graph.nodes,
        {
          id: "team",
          kind: "parallel",
          x: 0,
          y: 0,
          name: "Team",
          tasks: [
            { id: "one", threadId: "thread-1", brief: "Review" },
            { id: "two", threadId: "removed", brief: "Test" },
          ],
        },
      ],
    };
    expect(missingCanvasYokai(missingTeam, available)?.id).toBe("team");
  });
  it("starts a workflow with the selected Yokai as an editable step", () => {
    const draft = newCanvasWorkflow({
      threadId: "thread-kappa",
      name: "Kappa",
      stepId: "aabbccdd-0000-4000-8000-000000000000",
    });
    expect(draft.nodes.find((node) => node.kind === "agent")).toMatchObject({
      kind: "agent",
      name: "Kappa",
      threadId: "thread-kappa",
      brief: "",
    });
    expect(draft.edges).toEqual([
      { from: "start", to: "aabbccdd-0000-4000-8000-000000000000" },
      { from: "aabbccdd-0000-4000-8000-000000000000", to: "end" },
    ]);
    expect(nameNewSteps(draft, null).nodes.find((node) => node.kind === "agent")).toMatchObject({
      stepKey: "Kappa · aabbccdd",
    });
    expect(newCanvasWorkflow().nodes).toHaveLength(2);
  });
  it("keeps the point under the cursor stationary when zooming", () => {
    expect(zoomCanvasAt({ left: 200, top: 80 }, { x: 150, y: 100 }, 1, 1.5)).toEqual({
      left: 375,
      top: 170,
    });
    expect(zoomCanvasAt({ left: 0, top: 0 }, { x: 100, y: 100 }, 1, 0.5)).toEqual({
      left: 0,
      top: 0,
    });
  });
  it("preserves the preceding Yokai required by a condition when inserting steps", () => {
    expect(canInsertCanvasKind(graph, "agent-1", "condition")).toBe(true);
    expect(canInsertCanvasKind(graph, "approve-1", "condition")).toBe(true);
    const withCondition: CanvasWorkflow = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "approve-1"
          ? {
              id: node.id,
              x: node.x,
              y: node.y,
              kind: "condition",
              name: "Decide",
              rule: "Ready?",
              threadId: "thread-1",
              yes: { threadId: "thread-1", brief: "Continue" },
              no: { threadId: "thread-1", brief: "Stop" },
            }
          : node,
      ),
    };
    expect(canInsertCanvasKind(withCondition, "agent-1", "approval")).toBe(true);
    expect(canInsertCanvasKind(withCondition, "agent-1", "agent")).toBe(true);
    expect(removeCanvasNode(withCondition, "agent-1")).toBeNull();
    const withPredecessor = insertCanvasNode(withCondition, "start", {
      id: "earlier-agent",
      kind: "agent",
      x: 0,
      y: 0,
      name: "Earlier",
      brief: "Prepare",
      threadId: "thread-1",
    })!;
    expect(removeCanvasNode(withPredecessor, "agent-1")?.edges).toContainEqual({
      from: "earlier-agent",
      to: "approve-1",
    });
    const withoutCondition = removeCanvasNode(withCondition, "approve-1");
    expect(withoutCondition?.edges).toContainEqual({ from: "agent-1", to: "end" });
    expect(removeCanvasNode(graph, "start")).toBeNull();
  });

  it("passes a Yokai response through an approval to a condition", () => {
    const flow = insertCanvasNode({ ...graph, passResults: false }, "approve-1", {
      id: "decision",
      kind: "condition",
      x: 0,
      y: 0,
      name: "Decide",
      rule: "Ready?",
      threadId: "reviewer",
      yes: { threadId: "one", brief: "Continue" },
      no: { threadId: "two", brief: "Revise" },
    })!;
    expect(flow).not.toBeNull();
    const source = compileCanvas(flow);
    expect(source).toContain("const reply_1 = yield* Hyakki.agent");
    expect(source).toContain("+ reply_1.value");
    expect(readCanvas(source)).toEqual(flow);
    expect(removeCanvasNode(flow, "agent-1")).toBeNull();
  });
  it("reveals offscreen steps without moving a visible canvas", () => {
    const viewport = { left: 0, top: 0, width: 400, height: 300 };
    expect(revealCanvasNode(graph.nodes[0]!, 1, viewport)).toEqual({ left: 0, top: 0 });
    expect(revealCanvasNode(graph.nodes[2]!, 1, viewport)).toEqual({ left: 444, top: 0 });
    expect(revealCanvasNode(graph.nodes[0]!, 1, { ...viewport, left: 500 })).toEqual({
      left: 0,
      top: 0,
    });
  });
  it("fits all workflow steps within the available canvas", () => {
    const view = fitCanvasView(graph.nodes, 704, 699);
    expect(view.zoom).toBeLessThan(0.75);
    expect((900 + 260 - 10) * view.zoom).toBeLessThanOrEqual(704 - 48);
    const shifted = graph.nodes.map((node) => ({ ...node, x: node.x + 1200, y: node.y + 1200 }));
    const shiftedView = fitCanvasView(shifted, 704, 699);
    expect(shiftedView.zoom).toBe(view.zoom);
    expect((1200 + (10 + 1160) / 2) * shiftedView.zoom - shiftedView.left).toBeCloseTo(352);
    expect(shiftedView.top).toBeGreaterThan(0);
  });
  it("includes separate loop return tracks when fitting the canvas", () => {
    const loops = [
      { from: "condition", to: "first", branch: "yes" as const, loop: true },
      { from: "condition", to: "first", branch: "no" as const, loop: true },
    ];
    const withoutLoops = fitCanvasView(graph.nodes, 2000, 400);
    const withLoops = fitCanvasView(graph.nodes, 2000, 400, loops);
    expect(withLoops.zoom).toBeLessThan(withoutLoops.zoom);
    const trackBottom = Math.max(...graph.nodes.map((node) => node.y + 240)) + 140 + 48;
    expect(
      (trackBottom - Math.min(...graph.nodes.map((node) => node.y))) * withLoops.zoom,
    ).toBeLessThanOrEqual(400 - 48);
  });
  it("reorders connected steps without changing their identities or configuration", () => {
    const moved = moveCanvasNode(graph, "approve-1", "earlier");
    expect(moved?.edges).toEqual([
      { from: "start", to: "approve-1" },
      { from: "approve-1", to: "agent-1" },
      { from: "agent-1", to: "end" },
    ]);
    expect(moved?.nodes.find((node) => node.id === "approve-1")).toEqual({
      ...graph.nodes[2],
      x: 300,
    });
    expect(moveCanvasNode(moved!, "approve-1", "later")).toEqual(graph);
    expect(moveCanvasNode(graph, "agent-1", "earlier")).toBeNull();
    expect(moveCanvasNode(graph, "end", "earlier")).toBeNull();
  });
  it("arranges connected steps in execution order without changing their settings", () => {
    const shuffled: CanvasWorkflow = {
      ...graph,
      nodes: [graph.nodes[2]!, graph.nodes[0]!, graph.nodes[3]!, graph.nodes[1]!],
    };
    const tidy = tidyCanvas(shuffled)!;
    expect(tidy.edges).toEqual(graph.edges);
    expect(tidy.nodes.map(({ id, x, y }) => ({ id, x, y }))).toEqual([
      { id: "approve-1", x: 640, y: 180 },
      { id: "start", x: 80, y: 180 },
      { id: "end", x: 920, y: 180 },
      { id: "agent-1", x: 360, y: 180 },
    ]);
    expect(tidy.nodes.find((node) => node.id === "agent-1")).toMatchObject({
      brief: 'Inspect "this"',
      threadId: "thread-1",
    });
    expect(tidyCanvas(tidy)).toBeNull();
    expect(
      tidyCanvas({ ...graph, edges: [...graph.edges, { from: "end", to: "start" }] }),
    ).toBeNull();
  });
  it("duplicates a configured step with fresh durable identities", () => {
    const source: CanvasWorkflow = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "agent-1" ? { ...node, stepKey: "original" } : node,
      ),
    };
    const copy = duplicateCanvasNode(source, "agent-1", () => "copy-id")!;
    expect(copy.edges).toContainEqual({ from: "agent-1", to: "copy-id" });
    expect(copy.nodes.find((node) => node.id === "copy-id")).toMatchObject({
      kind: "agent",
      name: "Research",
      threadId: "thread-1",
      brief: 'Inspect "this"',
    });
    expect(copy.nodes.find((node) => node.id === "copy-id")).not.toHaveProperty("stepKey");
    expect(duplicateCanvasNode(source, "start", () => "copy-id")).toBeNull();
    const parallel: CanvasWorkflow = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "approve-1"
          ? {
              id: node.id,
              kind: "parallel",
              x: node.x,
              y: node.y,
              name: "Team",
              stepKey: "old-team",
              tasks: [
                { id: "old-task", stepKey: "old-task-key", threadId: "thread-1", brief: "Review" },
              ],
            }
          : node,
      ),
    };
    let index = 0;
    const teamCopy = duplicateCanvasNode(parallel, "approve-1", () => `new-${++index}`)!;
    expect(teamCopy.nodes.find((node) => node.id === "new-1")).toMatchObject({
      kind: "parallel",
      tasks: [{ id: "new-2", threadId: "thread-1", brief: "Review" }],
    });
    const copiedTeam = teamCopy.nodes.find((node) => node.id === "new-1");
    expect(copiedTeam).not.toHaveProperty("stepKey");
    if (copiedTeam?.kind === "parallel") expect(copiedTeam.tasks[0]).not.toHaveProperty("stepKey");
  });
  it("starts from a webhook and passes its body into the first Yokai task", () => {
    const hooked: CanvasWorkflow = {
      ...graph,
      scheduleMode: "webhook",
      schedule: "",
      passResults: true,
    };
    const source = compileCanvas(hooked);
    expect(source).toContain(
      'payload: Hyakki.WebhookRequest, triggers: [Hyakki.webhook("incoming")]',
    );
    expect(source).toContain("function* (request)");
    expect(source).toContain('Webhook request body:\\n" + request.body');
    expect(readCanvas(source)).toEqual(hooked);
  });
  it("hands results across approvals, parallel work and subsequent Yokai steps", () => {
    const flow: CanvasWorkflow = {
      ...graph,
      passResults: true,
      nodes: [
        graph.nodes[0]!,
        graph.nodes[1]!,
        graph.nodes[2]!,
        {
          id: "team",
          kind: "parallel",
          x: 900,
          y: 20,
          name: "Team",
          tasks: [
            { id: "one", threadId: "one", brief: "Review code" },
            { id: "two", threadId: "two", brief: "Review tests" },
          ],
        },
        {
          id: "finish-work",
          kind: "agent",
          x: 1200,
          y: 20,
          name: "Summarize",
          threadId: "one",
          brief: "Summarize",
        },
        { ...graph.nodes[3]!, x: 1500 },
      ],
      edges: [
        { from: "start", to: "agent-1" },
        { from: "agent-1", to: "approve-1" },
        { from: "approve-1", to: "team" },
        { from: "team", to: "finish-work" },
        { from: "finish-work", to: "end" },
      ],
    };
    const source = compileCanvas(flow);
    expect(source).toContain("const reply_1 = yield* Hyakki.agent");
    expect(source).toContain('Previous Yokai response:\\n" + reply_1.value');
    expect(source).toContain("const reply_3 = yield* Effect.all");
    expect(source).toContain('reply_3.map((result) => result.value).join("\\n\\n")');
    expect(readCanvas(source)).toEqual(flow);
    const legacy = { ...graph, nodes: flow.nodes, edges: flow.edges };
    expect(compileCanvas(legacy)).not.toContain("Previous Yokai response:");
    expect(readCanvas(compileCanvas(legacy))).toEqual(legacy);
  });
  it("compiles a decision from the previous reply and runs exactly one branch", () => {
    const branch: CanvasWorkflow = {
      ...graph,
      nodes: [
        graph.nodes[0]!,
        graph.nodes[1]!,
        {
          id: "decision",
          kind: "condition",
          x: 600,
          y: 20,
          name: "Check",
          rule: "Is it ready?",
          threadId: "reviewer",
          yes: { threadId: "one", brief: "Proceed" },
          no: { threadId: "two", brief: "Fix it" },
        },
        graph.nodes[3]!,
      ],
      edges: [
        { from: "start", to: "agent-1" },
        { from: "agent-1", to: "decision" },
        { from: "decision", to: "end" },
      ],
    };
    const source = compileCanvas(branch);
    expect(source).toContain("const reply_1 = yield* Hyakki.agent");
    expect(source).toContain(" + reply_1.value");
    expect(source).toContain("returns: Schema.Boolean");
    expect(source).toContain("if (decision_2.value)");
    expect(source).toContain('Hyakki.agent("decision/yes"');
    expect(source).toContain('Hyakki.agent("decision/no"');
    expect(readCanvas(source)).toEqual(branch);
    expect(moveCanvasNode(branch, "decision", "earlier")).toBeNull();
    const continued = insertCanvasNode({ ...branch, passResults: true }, "decision", {
      id: "after",
      kind: "agent",
      x: 0,
      y: 0,
      name: "After",
      brief: "Continue",
      threadId: "one",
    });
    const continuedSource = compileCanvas(continued!);
    expect(continuedSource).toContain("let reply_2;");
    expect(continuedSource).toContain('reply_2 = yield* Hyakki.agent("decision/yes"');
    expect(continuedSource).toContain('reply_2 = yield* Hyakki.agent("decision/no"');
    expect(continuedSource).toContain('Previous Yokai response:\\n" + reply_2.value');
    expect(readCanvas(continuedSource)).toEqual(continued);
    for (const answer of [true, false]) {
      const invoked: string[] = [];
      let decisionBrief = "";
      const Hyakki = {
        workflow: (_name: string, _options: unknown, run: () => Generator) => {
          const iterator = run();
          while (!iterator.next().done) {
            /* drain the synchronous test effects */
          }
        },
        *agent(key: string, options: { brief: string }) {
          invoked.push(key);
          if (key === "decision/decision") decisionBrief = options.brief;
          return { value: key === "decision/decision" ? answer : "Previous response" };
        },
        every: () => ({}),
        Tick: {},
      };
      new Function("Hyakki", "Effect", "Schema", "Option", source)(
        Hyakki,
        { fn: (run: () => Generator) => run },
        { Boolean: {}, Struct: () => ({}) },
        {},
      );
      expect(decisionBrief).toContain("Previous response");
      expect(invoked).toEqual([
        "agent-1",
        "decision/decision",
        answer ? "decision/yes" : "decision/no",
      ]);
    }
    expect(() =>
      compileCanvas({
        ...branch,
        nodes: branch.nodes.map((node) =>
          node.id === "agent-1"
            ? {
                id: node.id,
                kind: "approval" as const,
                x: node.x,
                y: node.y,
                name: "Check",
                question: "Go?",
              }
            : node,
        ),
      }),
    ).toThrow();
  });

  it("allows a condition to evaluate parallel responses and a previous decision branch", () => {
    const condition = (id: string) => ({
      id,
      kind: "condition" as const,
      x: 0,
      y: 0,
      name: id,
      rule: "Ready?",
      threadId: "reviewer",
      yes: { threadId: "one", brief: "Continue" },
      no: { threadId: "two", brief: "Revise" },
    });
    const flow: CanvasWorkflow = {
      ...graph,
      nodes: [
        graph.nodes[0]!,
        {
          id: "team",
          kind: "parallel",
          x: 300,
          y: 20,
          name: "Team",
          tasks: [
            { id: "one", threadId: "one", brief: "Review" },
            { id: "two", threadId: "two", brief: "Test" },
          ],
        },
        condition("first"),
        condition("second"),
        graph.nodes[3]!,
      ],
      edges: [
        { from: "start", to: "team" },
        { from: "team", to: "first" },
        { from: "first", to: "second" },
        { from: "second", to: "end" },
      ],
    };
    expect(canInsertCanvasKind(flow, "team", "condition")).toBe(true);
    expect(canInsertCanvasKind(flow, "first", "condition")).toBe(true);
    const source = compileCanvas(flow);
    expect(source).toContain('reply_1.map((result) => result.value).join("\\n\\n")');
    expect(source).toContain("+ reply_2.value");
    expect(readCanvas(source)).toEqual(flow);
    expect(removeCanvasNode(flow, "first")?.edges).toContainEqual({ from: "team", to: "second" });
  });
  it("inserts after the selected step and keeps downstream identities and positions", () => {
    const inserted = insertCanvasNode(graph, "agent-1", {
      id: "new",
      kind: "approval",
      x: 0,
      y: 0,
      name: "Check",
      question: "Ready?",
    });
    expect(inserted?.edges).toContainEqual({ from: "agent-1", to: "new" });
    expect(inserted?.edges).toContainEqual({ from: "new", to: "approve-1" });
    expect(inserted?.nodes.find((node) => node.id === "approve-1")).toEqual({
      ...graph.nodes[2],
      x: 880,
    });
    expect(readCanvas(compileCanvas(inserted!))).toEqual(inserted);
    expect(insertCanvasNode(graph, "missing", graph.nodes[1]!)).toBeNull();
    const appended = insertCanvasNode(graph, "end", {
      id: "new",
      kind: "approval",
      x: 0,
      y: 0,
      name: "Check",
      question: "Ready?",
    });
    expect(appended?.edges).toContainEqual({ from: "approve-1", to: "new" });
  });

  it("reuses an empty slot after removing a step instead of spreading the canvas", () => {
    const withoutApproval = removeCanvasNode(graph, "approve-1")!;
    const inserted = insertCanvasNode(withoutApproval, "agent-1", {
      id: "replacement",
      kind: "approval",
      x: 0,
      y: 0,
      name: "Check",
      question: "Ready?",
    })!;
    expect(inserted.nodes.find((node) => node.id === "replacement")?.x).toBe(580);
    expect(inserted.nodes.find((node) => node.id === "end")?.x).toBe(900);
  });
  it("makes room for an inserted step when its successor was dragged to the left", () => {
    const rearranged: CanvasWorkflow = {
      ...graph,
      nodes: graph.nodes.map((node) => (node.id === "approve-1" ? { ...node, x: 100 } : node)),
    };
    const inserted = insertCanvasNode(rearranged, "agent-1", {
      id: "new",
      kind: "approval",
      x: 0,
      y: 0,
      name: "Check",
      question: "Ready?",
    })!;
    const added = inserted.nodes.find((node) => node.id === "new")!;
    const successor = inserted.nodes.find((node) => node.id === "approve-1")!;
    expect(successor.x).toBeGreaterThanOrEqual(added.x + 280);
    expect(inserted.nodes.find((node) => node.id === "end")!.x - successor.x).toBe(800);
  });
  it("round trips the canvas and compiles real scheduled agent and approval steps", () => {
    const source = compileCanvas(graph);
    expect(readCanvas(source)).toEqual(graph);
    expect(source).toContain('Hyakki.every("1 day")');
    expect(source).toContain('threadId: "thread-1"');
    expect(source).toContain('Hyakki.ask("approve-1"');
    expect(source).toContain('Hyakki.stop("Not approved")');
  });

  it("round trips daily schedules with selected weekdays and keeps legacy intervals readable", () => {
    const scheduled = {
      ...graph,
      scheduleMode: "daily" as const,
      schedule: "09:30",
      weekdays: [1, 3, 5],
    };
    const source = compileCanvas(scheduled);
    expect(source).toContain('Hyakki.daily("09:30", { weekdays: [1,3,5] })');
    expect(readCanvas(source)).toEqual(scheduled);
    expect(readCanvas(compileCanvas(graph))).toEqual(graph);
    expect(() => compileCanvas({ ...scheduled, schedule: "25:00" })).toThrow();
    expect(() => compileCanvas({ ...scheduled, weekdays: [7] })).toThrow();
  });

  it("runs distinct Yokais concurrently and preserves each task's identity", () => {
    const parallel: CanvasWorkflow = {
      ...graph,
      schedule: "",
      nodes: [
        { id: "start", kind: "start", x: 0, y: 0 },
        {
          id: "team",
          kind: "parallel",
          x: 300,
          y: 0,
          name: "Review together",
          tasks: [
            { id: "first", threadId: "one", brief: "Review code" },
            { id: "second", threadId: "two", brief: "Review tests" },
          ],
        },
        { id: "end", kind: "end", x: 600, y: 0 },
      ],
      edges: [
        { from: "start", to: "team" },
        { from: "team", to: "end" },
      ],
    };
    const source = compileCanvas(parallel);
    expect(() =>
      compileCanvas({
        ...parallel,
        nodes: parallel.nodes.map((node) =>
          node.kind === "parallel" ? { ...node, name: "" } : node,
        ),
      }),
    ).toThrow("Parallel work needs a name");
    expect(source).toContain("Effect.all([");
    expect(source).toContain(
      'Hyakki.agent("team/first", { brief: "Review code", thread: { threadId: "one" } })',
    );
    expect(source).toContain(
      'Hyakki.agent("team/second", { brief: "Review tests", thread: { threadId: "two" } })',
    );
    expect(source).toContain("{ concurrency: 2 }");
    expect(readCanvas(source)).toEqual(parallel);
    const node = parallel.nodes[1]!;
    if (node.kind !== "parallel") throw new Error("Expected parallel node");
    const named = nameNewSteps(
      {
        ...parallel,
        nodes: [
          parallel.nodes[0]!,
          {
            ...node,
            tasks: node.tasks.map((task, index) => ({
              ...task,
              label: index === 0 ? "Kappa" : "Tengu",
            })),
          },
          parallel.nodes[2]!,
        ],
      },
      null,
    );
    const namedSource = compileCanvas(named);
    expect(namedSource).toContain('Hyakki.agent("Kappa · first"');
    expect(namedSource).toContain('Hyakki.agent("Tengu · second"');
    expect(readCanvas(namedSource)).toEqual(named);
    const fromProfiles = nameNewSteps(parallel, null, (threadId) =>
      threadId === "one" ? "Kappa" : threadId === "two" ? "Tengu" : undefined,
    );
    expect(compileCanvas(fromProfiles)).toContain('Hyakki.agent("Kappa · first"');
    expect(compileCanvas(fromProfiles)).toContain('Hyakki.agent("Tengu · second"');
    expect(compileCanvas(nameNewSteps(parallel, parallel))).toBe(source);
    expect(compileCanvas(nameNewSteps(parallel, parallel, () => "Renamed"))).toBe(source);
    expect(() =>
      compileCanvas({
        ...parallel,
        nodes: [
          parallel.nodes[0]!,
          { ...node, tasks: [node.tasks[0]!, { ...node.tasks[1]!, threadId: "one" }] },
          parallel.nodes[2]!,
        ],
      }),
    ).toThrow();
  });

  it("does not treat a hand-edited definition as a safe canvas file", () => {
    const source = compileCanvas(graph);
    expect(readCanvas(source + "\n// manual change\n")).toBeNull();
    expect(readCanvas("// ordinary workflow\n")).toBeNull();
  });

  it("names new runs without changing the format of older saved graphs", () => {
    const named = { ...graph, labelRuns: true };
    expect(compileCanvas(named)).toContain('yield* Hyakki.title("review")');
    expect(readCanvas(compileCanvas(named))).toEqual(named);
    expect(readCanvas(compileCanvas(graph))).toEqual(graph);
  });

  it("rejects disconnected, branching, cyclic, and incomplete graphs", () => {
    expect(() => compileCanvas({ ...graph, edges: graph.edges.slice(0, 2) })).toThrow();
    expect(() =>
      compileCanvas({ ...graph, edges: [...graph.edges, { from: "start", to: "end" }] }),
    ).toThrow();
    expect(() =>
      compileCanvas({ ...graph, edges: [...graph.edges, { from: "end", to: "start" }] }),
    ).toThrow();
    expect(() =>
      compileCanvas({
        ...graph,
        nodes: graph.nodes.map((node) =>
          node.kind === "agent" ? { ...node, threadId: "" } : node,
        ),
      }),
    ).toThrow();
  });

  it("gives new steps readable stable keys without changing existing run identities", () => {
    const old = { ...graph, nodes: graph.nodes.filter((node) => node.kind !== "approval") };
    const named = nameNewSteps(graph, old);
    const agent = named.nodes.find((node) => node.kind === "agent");
    const approval = named.nodes.find((node) => node.kind === "approval");
    expect(agent && "stepKey" in agent ? agent.stepKey : undefined).toBeUndefined();
    expect(approval && "stepKey" in approval ? approval.stepKey : undefined).toBe(
      "Approve · approve-",
    );
    expect(compileCanvas(named)).toContain('Hyakki.ask("Approve · approve-"');
    const renamed = {
      ...named,
      nodes: named.nodes.map((node) =>
        node.kind === "approval" ? { ...node, name: "Changed" } : node,
      ),
    };
    expect(compileCanvas(renamed)).toContain('Hyakki.ask("Approve · approve-"');
  });
  it("keeps repeated step names distinct without changing existing keys", () => {
    const duplicate: CanvasWorkflow = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.kind === "approval" ? { ...node, name: "Research" } : node,
      ),
    };
    const named = nameNewSteps(duplicate, null);
    const keys = named.nodes.flatMap((node) =>
      "stepKey" in node && node.stepKey ? [node.stepKey] : [],
    );
    expect(keys).toEqual(["Research · agent-1", "Research · approve-"]);
    expect(readCanvas(compileCanvas(named))).toEqual(named);
    expect(nameNewSteps(named, named)).toEqual(named);
  });
  it("does not reuse a deleted step's identity for a new step with the same name", () => {
    const original = nameNewSteps(graph, null);
    const replacement = {
      ...original,
      nodes: original.nodes.map((node) => {
        if (node.kind !== "agent") return node;
        const { stepKey: _stepKey, ...rest } = node;
        return { ...rest, id: "new-agent" };
      }),
    };
    const newStep = nameNewSteps(replacement, original).nodes.find((node) => node.kind === "agent");
    const oldStep = original.nodes.find((node) => node.kind === "agent");
    expect(newStep && "stepKey" in newStep ? newStep.stepKey : undefined).not.toBe(
      oldStep && "stepKey" in oldStep ? oldStep.stepKey : undefined,
    );
  });

  it("starts a new thread in a project instead of continuing a Yokai", () => {
    const fresh: CanvasWorkflow = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.kind === "agent"
          ? {
              ...node,
              threadId: "",
              project: "project-1",
              model: { instanceId: "codex", model: "gpt-5" },
            }
          : node,
      ),
    };
    const source = compileCanvas(fresh);
    expect(source).toContain('project: "project-1", model: {"instanceId":"codex","model":"gpt-5"}');
    expect(source).not.toContain("thread: {");
    expect(readCanvas(source)).toEqual(fresh);
    const unset = {
      ...fresh,
      nodes: fresh.nodes.map((node) =>
        node.kind === "agent"
          ? withCanvasTarget(node, { threadId: "", project: "project-1" })
          : node,
      ),
    };
    expect(compileCanvas(unset)).toContain('project: "project-1" }');
    expect(() =>
      compileCanvas({
        ...fresh,
        nodes: fresh.nodes.map((node) => (node.kind === "agent" ? { ...node, project: "" } : node)),
      }),
    ).toThrow("where it runs");
    expect(missingCanvasYokai(fresh, new Set())).toBeUndefined();
  });

  it("lets parallel tasks share a project but not a Yokai", () => {
    const parallel = (
      tasks: Extract<CanvasWorkflow["nodes"][number], { kind: "parallel" }>["tasks"],
    ) =>
      compileCanvas({
        ...graph,
        nodes: [
          ...graph.nodes.filter((node) => node.kind !== "agent"),
          { id: "p", kind: "parallel", x: 0, y: 0, name: "Both", tasks },
        ],
        edges: [
          { from: "start", to: "p" },
          { from: "p", to: "approve-1" },
          { from: "approve-1", to: "end" },
        ],
      });
    expect(
      parallel([
        { id: "a", threadId: "", project: "project-1", brief: "One" },
        { id: "b", threadId: "", project: "project-1", brief: "Two" },
      ]),
    ).toContain('project: "project-1"');
    expect(() =>
      parallel([
        { id: "a", threadId: "thread-1", brief: "One" },
        { id: "b", threadId: "thread-1", brief: "Two" },
      ]),
    ).toThrow();
  });

  it("compiles every template and opens it again on the canvas", () => {
    for (const template of WORKFLOW_TEMPLATES) {
      if (template.id === "blank") continue;
      let next = 0;
      const graph = nameNewSteps(
        workflowTemplate(template.id, "project-1", () => `id-${next++}`),
        null,
      );
      const source = compileCanvas(graph);
      expect(readCanvas(source)).toEqual(graph);
      expect(source).not.toContain("thread: {");
    }
    expect(workflowTemplate("blank", "project-1", () => "x")).toEqual(newCanvasWorkflow());
  });

  it("points at the first step that is not ready to run", () => {
    expect(incompleteCanvasNode(graph)).toBeUndefined();
    const blank = {
      ...graph,
      nodes: graph.nodes.map((node) => (node.kind === "agent" ? { ...node, brief: " " } : node)),
    };
    expect(incompleteCanvasNode(blank)?.id).toBe("agent-1");
    let next = 0;
    expect(
      incompleteCanvasNode(workflowTemplate("answer-issues", "project-1", () => `id-${next++}`)),
    ).toBeUndefined();
  });

  describe("steps sharing one conversation", () => {
    type Node = CanvasWorkflow["nodes"][number];
    const inProject = { threadId: "", project: "project-1" };
    const agent = (id: string, target: object = inProject): Node =>
      ({ id, kind: "agent", x: 0, y: 0, name: id, brief: `Do ${id}`, ...target }) as Node;
    const chain = (nodes: ReadonlyArray<Node>, oneThread?: boolean): CanvasWorkflow => {
      const all: Node[] = [
        { id: "start", kind: "start", x: 0, y: 0 },
        ...nodes,
        { id: "end", kind: "end", x: 0, y: 0 },
      ];
      return {
        name: "shared",
        version: 1,
        schedule: "",
        ...(oneThread === undefined ? {} : { oneThread }),
        nodes: all,
        edges: all.slice(1).map((node, index) => ({ from: all[index]!.id, to: node.id })),
      };
    };
    /** Runs the compiled source, recording where each agent step was sent. */
    const placements = (source: string) => {
      const placed: Record<string, string> = {};
      let started = 0;
      const Hyakki = {
        workflow: (_name: string, _options: unknown, run: () => Generator) => {
          const iterator = run();
          while (!iterator.next().done) {
            /* drain the synchronous test effects */
          }
        },
        *agent(
          key: string,
          options: { project?: string; thread?: { threadId: string }; returns?: unknown },
        ) {
          yield* [];
          const threadId = options.thread?.threadId ?? `new-${started++}`;
          placed[key] = options.thread ? `continues ${threadId}` : `starts ${threadId}`;
          return { value: options.returns ? true : "reply", thread: { threadId } };
        },
      };
      const Effect = {
        fn: (run: () => Generator) => run,
        *all(items: ReadonlyArray<Generator>) {
          const out: unknown[] = [];
          for (const item of items) out.push(yield* item);
          return out;
        },
      };
      new Function("Hyakki", "Effect", "Schema", "Option", source)(
        Hyakki,
        Effect,
        { Boolean: {}, Struct: () => ({}) },
        {},
      );
      return placed;
    };

    it("leaves graphs without the setting unchanged", () => {
      const flow = chain([agent("a"), agent("b")]);
      const source = compileCanvas(flow);
      expect(source.match(/project: "project-1"/g)).toHaveLength(2);
      expect(source).not.toContain(".thread");
      expect(readCanvas(source)).toEqual(flow);
      expect(placements(source)).toEqual({ a: "starts new-0", b: "starts new-1" });
      expect(newCanvasWorkflow().oneThread).toBe(true);
    });

    it("continues the first project thread in later steps and decisions", () => {
      const flow = chain(
        [
          agent("yokai", { threadId: "kappa" }),
          agent("a"),
          agent("b"),
          {
            id: "check",
            kind: "condition",
            x: 0,
            y: 0,
            name: "Check",
            rule: "Done?",
            ...inProject,
            yes: { ...inProject, brief: "Ship" },
            no: { threadId: "kappa", brief: "Ask" },
          },
          agent("c", { threadId: "", project: "project-2" }),
        ],
        true,
      );
      const source = compileCanvas(flow);
      expect(source).toContain("thread: reply_2.thread");
      expect(readCanvas(source)).toEqual(flow);
      expect(placements(source)).toEqual({
        yokai: "continues kappa",
        a: "starts new-0",
        b: "continues new-0",
        "check/decision": "continues new-0",
        "check/yes": "continues new-0",
        c: "continues new-0",
      });
    });

    it("keeps parallel work in threads of its own", () => {
      const source = compileCanvas(
        chain(
          [
            {
              id: "both",
              kind: "parallel",
              x: 0,
              y: 0,
              name: "Both",
              tasks: [
                { id: "one", ...inProject, brief: "One" },
                { id: "two", ...inProject, brief: "Two" },
              ],
            },
            agent("a"),
            agent("b"),
          ],
          true,
        ),
      );
      expect(placements(source)).toEqual({
        "both/one": "starts new-0",
        "both/two": "starts new-1",
        a: "starts new-2",
        b: "continues new-2",
      });
    });

    it("shares the conversation across branches decided at run time", () => {
      const branched: CanvasWorkflow = {
        ...chain([agent("a")], true),
        nodes: [
          { id: "start", kind: "start", x: 0, y: 0 },
          agent("a", { threadId: "kappa" }),
          {
            id: "check",
            kind: "condition",
            x: 0,
            y: 0,
            name: "Check",
            rule: "Done?",
            ...inProject,
            yes: { ...inProject, brief: "" },
            no: { ...inProject, brief: "" },
          },
          agent("yes"),
          agent("no"),
          { id: "end", kind: "end", x: 0, y: 0 },
        ],
        edges: [
          { from: "start", to: "a" },
          { from: "a", to: "check" },
          { from: "check", to: "yes", branch: "yes" },
          { from: "check", to: "no", branch: "no" },
          { from: "yes", to: "end" },
          { from: "no", to: "end" },
        ],
      };
      const source = compileCanvas(branched);
      expect(readCanvas(source)).toEqual(branched);
      expect(placements(source)).toEqual({
        a: "continues kappa",
        "check/decision": "starts new-0",
        yes: "continues new-0",
      });
      const separate = compileCanvas({ ...branched, oneThread: false });
      expect(separate).not.toContain("thread ??=");
      expect(placements(separate)).toMatchObject({ yes: "starts new-1" });
    });
  });
});

describe("canvas library access", () => {
  it("writes the option only when set and reads it back", () => {
    expect(compileCanvas(graph)).not.toContain("libraryAccess");
    const scoped: CanvasWorkflow = { ...graph, libraryAccess: "private" };
    const source = compileCanvas(scoped);
    expect(source).toContain('libraryAccess: "private"');
    expect(readCanvas(source)).toEqual(scoped);
  });
});
