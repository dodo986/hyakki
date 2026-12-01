import type { LibraryAccess } from "@hyakki/contracts";
import { analyzeWorkflowGraph, type WorkflowGraphEdge } from "./workflowGraph";
import {
  canvasTargetCode,
  canvasConversation,
  compileBranchCanvas,
  distinctCanvasYokais,
  hasCanvasTarget,
} from "./workflowGraphCompile";

type CanvasPoint = { readonly id: string; readonly x: number; readonly y: number };

/**
 * Where agent work runs. A set `project` starts a new thread in that project, with `model` or the
 * project's default; otherwise the Yokai conversation `threadId` is continued.
 */
export type CanvasAgentTarget = {
  readonly threadId: string;
  readonly project?: string;
  readonly model?: { readonly instanceId: string; readonly model: string };
};

/** Swap where work runs without leaving the old target's fields behind. */
export function withCanvasTarget<T extends CanvasAgentTarget>(
  item: T,
  target: CanvasAgentTarget,
): T {
  const { project: _project, model: _model, ...rest } = item;
  return { ...rest, ...target } as T;
}

export type CanvasNode =
  | (CanvasPoint & { readonly kind: "start" })
  | (CanvasPoint & { readonly kind: "end" })
  | (CanvasPoint &
      CanvasAgentTarget & {
        readonly kind: "agent";
        readonly name: string;
        readonly stepKey?: string;
        readonly brief: string;
        readonly alwaysPassPrevious?: boolean;
      })
  | (CanvasPoint & {
      readonly kind: "approval";
      readonly name: string;
      readonly stepKey?: string;
      readonly question: string;
    })
  | (CanvasPoint &
      CanvasAgentTarget & {
        readonly kind: "condition";
        readonly name: string;
        readonly stepKey?: string;
        readonly rule: string;
        readonly yes: CanvasAgentTarget & { readonly brief: string };
        readonly no: CanvasAgentTarget & { readonly brief: string };
      })
  | (CanvasPoint & {
      readonly kind: "parallel";
      readonly name: string;
      readonly stepKey?: string;
      readonly tasks: ReadonlyArray<
        CanvasAgentTarget & {
          readonly id: string;
          readonly brief: string;
          readonly label?: string;
          readonly stepKey?: string;
        }
      >;
    });

export type CanvasWorkflow = {
  readonly name: string;
  readonly version: number;
  readonly schedule: string;
  readonly scheduleMode?: "manual" | "interval" | "daily" | "webhook";
  readonly weekdays?: ReadonlyArray<number>;
  readonly labelRuns?: boolean;
  readonly passResults?: boolean;
  /** Later agent steps continue the first new project thread, so they see the earlier work. */
  readonly oneThread?: boolean;
  /** Absent means the server default, "public". */
  readonly libraryAccess?: LibraryAccess;
  readonly loopLimit?: number;
  readonly nodes: ReadonlyArray<CanvasNode>;
  readonly edges: ReadonlyArray<WorkflowGraphEdge>;
};

const marker = "// hyakki-canvas-v1 ";
export function newCanvasWorkflow(yokai?: {
  threadId: string;
  name: string;
  stepId: string;
}): CanvasWorkflow {
  return {
    name: "",
    version: 1,
    schedule: "",
    labelRuns: true,
    passResults: true,
    oneThread: true,
    nodes: [
      { id: "start", kind: "start", x: 80, y: 180 },
      ...(yokai
        ? [
            {
              id: yokai.stepId,
              kind: "agent" as const,
              x: 360,
              y: 180,
              name: yokai.name,
              brief: "",
              threadId: yokai.threadId,
            },
          ]
        : []),
      { id: "end", kind: "end", x: yokai ? 640 : 400, y: 180 },
    ],
    edges: yokai
      ? [
          { from: "start", to: yokai.stepId },
          { from: yokai.stepId, to: "end" },
        ]
      : [{ from: "start", to: "end" }],
  };
}
const literal = (value: string) => JSON.stringify(value);
const producesResponse = (kind: CanvasNode["kind"]) =>
  kind === "agent" || kind === "parallel" || kind === "condition";

export function canvasYokaiChoices<T extends { readonly threadId: string | null }>(
  profiles: ReadonlyArray<T>,
): ReadonlyArray<T> {
  const counts = new Map<string, number>();
  for (const profile of profiles) {
    if (profile.threadId !== null)
      counts.set(profile.threadId, (counts.get(profile.threadId) ?? 0) + 1);
  }
  return profiles.filter(
    (profile) => profile.threadId !== null && counts.get(profile.threadId) === 1,
  );
}

export function missingCanvasYokai(graph: CanvasWorkflow, availableThreadIds: ReadonlySet<string>) {
  return graph.nodes.find((node) => {
    const targets =
      node.kind === "agent"
        ? [node]
        : node.kind === "parallel"
          ? node.tasks
          : node.kind === "condition"
            ? graph.edges.some((edge) => edge.from === node.id && edge.branch !== undefined)
              ? [node]
              : [node, node.yes, node.no]
            : [];
    return targets.some(
      (target) =>
        target.project === undefined &&
        target.threadId.trim() !== "" &&
        !availableThreadIds.has(target.threadId),
    );
  });
}

function responseAtOrBefore(graph: CanvasWorkflow, id: string): boolean {
  const seen = new Set<string>();
  let current: string | undefined = id;
  while (current && !seen.has(current)) {
    seen.add(current);
    const node = graph.nodes.find((item) => item.id === current);
    if (!node) return false;
    if (producesResponse(node.kind)) return true;
    if (node.kind !== "approval") return false;
    current = graph.edges.find((edge) => edge.to === current)?.from;
  }
  return false;
}

function precedingResponseIndex(sequence: ReadonlyArray<CanvasNode>, index: number) {
  let previous = index - 1;
  while (sequence[previous]?.kind === "approval") previous--;
  return producesResponse(sequence[previous]?.kind ?? "start") ? previous : -1;
}

function graphReplyAvailability(graph: CanvasWorkflow) {
  const topology = analyzeWorkflowGraph(graph.nodes, graph.edges);
  if (!topology) return null;
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const available = new Map<string, boolean>();
  for (const id of topology.order) {
    const node = nodes.get(id)!;
    const previous = topology.predecessors
      .get(id)!
      .every((parent) => available.get(parent) === true);
    available.set(
      id,
      node.kind === "agent" ||
        node.kind === "parallel" ||
        (node.kind === "condition" && !topology.branches.has(id)) ||
        (node.kind !== "start" && previous),
    );
  }
  return available;
}

/** Reconnect an output without allowing a cycle; incomplete drafts are allowed until save. */
export function reconnectCanvasOutput(
  graph: CanvasWorkflow,
  from: string,
  to: string,
  branch?: "yes" | "no",
): CanvasWorkflow | null {
  const source = graph.nodes.find((node) => node.id === from);
  const target = graph.nodes.find((node) => node.id === to);
  if (!source || !target || source.kind === "end" || target.kind === "start") return null;
  const outputs = graph.edges.filter((edge) => edge.from === from);
  const split = outputs.some((edge) => edge.branch !== undefined);
  if (
    (branch !== undefined && (source.kind !== "condition" || !split)) ||
    (branch === undefined && split)
  )
    return null;
  const previous = outputs.find((edge) => edge.branch === branch);
  if (previous?.to === to) return null;
  const remaining = graph.edges.filter((edge) => edge !== previous);
  const visited = new Set<string>();
  const pending = [to];
  let makesLoop = false;
  while (pending.length) {
    const id = pending.pop()!;
    if (id === from) {
      makesLoop = true;
      break;
    }
    if (visited.has(id)) continue;
    visited.add(id);
    pending.push(
      ...remaining.filter((edge) => edge.from === id && !edge.loop).map((edge) => edge.to),
    );
  }
  if (makesLoop && (source.kind !== "condition" || !branch)) return null;
  return {
    ...graph,
    edges: [
      ...remaining,
      { from, to, ...(branch ? { branch } : {}), ...(makesLoop ? { loop: true } : {}) },
    ],
  };
}

export function canInsertOnCanvasEdge(
  graph: CanvasWorkflow,
  edge: WorkflowGraphEdge,
  kind: CanvasNode["kind"],
) {
  const available = graphReplyAvailability(graph);
  const target = graph.nodes.find((node) => node.id === edge.to);
  if (!available || !target || edge.loop || !graph.edges.includes(edge)) return false;
  const prior = available.get(edge.from) === true;
  return (
    (kind !== "condition" || prior) &&
    (target.kind !== "condition" || producesResponse(kind) || (kind === "approval" && prior))
  );
}

/** Turn the old embedded outcomes into separate nodes, retaining durable step identities. */
export function splitCanvasCondition(
  graph: CanvasWorkflow,
  id: string,
  ids: { yes: string; no: string },
  names: { yes: string; no: string },
): CanvasWorkflow | null {
  const node = graph.nodes.find((item) => item.id === id);
  const outgoing = graph.edges.filter((edge) => edge.from === id);
  if (
    node?.kind !== "condition" ||
    outgoing.length !== 1 ||
    outgoing[0]?.branch ||
    ids.yes === ids.no ||
    graph.nodes.some((item) => item.id === ids.yes || item.id === ids.no) ||
    !analyzeWorkflowGraph(graph.nodes, graph.edges)
  )
    return null;
  const edge = outgoing[0]!;
  const successor = graph.nodes.find((item) => item.id === edge.to)!;
  const downstream = new Set<string>();
  const pending = [successor.id];
  while (pending.length) {
    const next = pending.pop()!;
    if (downstream.has(next)) continue;
    downstream.add(next);
    pending.push(
      ...graph.edges.filter((item) => item.from === next && !item.loop).map((item) => item.to),
    );
  }
  const x = node.x + 280;
  const shift = Math.max(0, x + 280 - successor.x);
  const key = node.stepKey ?? node.id;
  const branchNodes = (["yes", "no"] as const).map((branch) => ({
    ...node[branch],
    id: ids[branch],
    kind: "agent" as const,
    x,
    y: branch === "yes" ? Math.max(40, node.y - 150) : node.y + 180,
    name: names[branch],
    stepKey: `${key}/${branch}`,
    alwaysPassPrevious: true,
  }));
  const result = {
    ...graph,
    nodes: [
      ...graph.nodes.map((item) =>
        downstream.has(item.id) ? { ...item, x: item.x + shift } : item,
      ),
      ...branchNodes,
    ],
    edges: [
      ...graph.edges.filter((item) => item !== edge),
      { from: id, to: ids.yes, branch: "yes" as const },
      { from: id, to: ids.no, branch: "no" as const },
      { from: ids.yes, to: edge.to },
      { from: ids.no, to: edge.to },
    ],
  };
  return analyzeWorkflowGraph(result.nodes, result.edges) ? result : null;
}

/** Insert into one exact connection, preserving its branch label and downstream joins. */
export function insertCanvasNodeOnEdge(
  graph: CanvasWorkflow,
  edge: WorkflowGraphEdge,
  node: CanvasNode,
): CanvasWorkflow | null {
  if (
    !canInsertOnCanvasEdge(graph, edge, node.kind) ||
    graph.nodes.some((item) => item.id === node.id)
  )
    return null;
  const from = graph.nodes.find((item) => item.id === edge.from)!;
  const to = graph.nodes.find((item) => item.id === edge.to)!;
  const downstream = new Set<string>();
  const pending = [to.id];
  while (pending.length) {
    const id = pending.pop()!;
    if (downstream.has(id)) continue;
    downstream.add(id);
    pending.push(
      ...graph.edges.filter((item) => item.from === id && !item.loop).map((item) => item.to),
    );
  }
  const x = from.x + 280;
  const shift = Math.max(0, x + 280 - to.x);
  const result = {
    ...graph,
    nodes: [
      ...graph.nodes.map((item) =>
        downstream.has(item.id) ? { ...item, x: item.x + shift } : item,
      ),
      { ...node, x, y: edge.branch ? to.y : from.y },
    ],
    edges: [
      ...graph.edges.filter((item) => item !== edge),
      { from: edge.from, to: node.id, ...(edge.branch ? { branch: edge.branch } : {}) },
      { from: node.id, to: edge.to },
    ],
  };
  return analyzeWorkflowGraph(result.nodes, result.edges) ? result : null;
}

/** Move one step to another connection without changing its durable identity. */
export function moveCanvasNodeToEdge(
  graph: CanvasWorkflow,
  id: string,
  edge: WorkflowGraphEdge,
): CanvasWorkflow | null {
  if (!graph.edges.some((item) => item.branch !== undefined) || !graph.edges.includes(edge))
    return null;
  const node = graph.nodes.find((item) => item.id === id);
  if (!node || node.kind === "start" || node.kind === "end" || edge.from === id || edge.to === id)
    return null;
  const without = removeCanvasNode(graph, id);
  if (!without || !without.edges.includes(edge)) return null;
  const moved = insertCanvasNodeOnEdge(without, edge, node);
  return moved ? (tidyCanvas(moved) ?? moved) : null;
}

export function zoomCanvasAt(
  scroll: { left: number; top: number },
  anchor: { x: number; y: number },
  zoom: number,
  nextZoom: number,
) {
  const ratio = nextZoom / zoom;
  return {
    left: Math.max(0, (scroll.left + anchor.x) * ratio - anchor.x),
    top: Math.max(0, (scroll.top + anchor.y) * ratio - anchor.y),
  };
}

export function canInsertCanvasKind(
  graph: CanvasWorkflow,
  selected: string,
  kind: CanvasNode["kind"],
) {
  if (graph.edges.some((edge) => edge.branch !== undefined)) return false;
  const edge =
    selected === "end"
      ? graph.edges.find((item) => item.to === "end")
      : graph.edges.find((item) => item.from === selected);
  const previous = graph.nodes.find((node) => node.id === edge?.from);
  const next = graph.nodes.find((node) => node.id === edge?.to);
  return Boolean(
    edge &&
    previous &&
    next &&
    (kind !== "condition" || responseAtOrBefore(graph, previous.id)) &&
    (next.kind !== "condition" ||
      producesResponse(kind) ||
      (kind === "approval" && responseAtOrBefore(graph, previous.id))),
  );
}

export function revealCanvasNode(
  node: CanvasNode,
  zoom: number,
  viewport: { left: number; top: number; width: number; height: number },
) {
  const margin = 24;
  const left = node.x * zoom;
  const top = node.y * zoom;
  const right = (node.x + 220) * zoom;
  const bottom =
    (node.y + (node.kind === "condition" || node.kind === "parallel" ? 240 : 150)) * zoom;
  return {
    left: Math.max(
      0,
      left - margin < viewport.left
        ? left - margin
        : right + margin > viewport.left + viewport.width
          ? right + margin - viewport.width
          : viewport.left,
    ),
    top: Math.max(
      0,
      top - margin < viewport.top
        ? top - margin
        : bottom + margin > viewport.top + viewport.height
          ? bottom + margin - viewport.height
          : viewport.top,
    ),
  };
}

export function fitCanvasView(
  nodes: ReadonlyArray<CanvasNode>,
  width: number,
  height: number,
  edges: ReadonlyArray<WorkflowGraphEdge> = [],
) {
  if (nodes.length === 0) return { zoom: 1, left: 0, top: 0 };
  const loopCount = edges.filter((edge) => edge.loop).length;
  const left = Math.max(0, Math.min(...nodes.map((node) => node.x)) - (loopCount ? 70 : 0));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + (loopCount ? 290 : 260)));
  const bottom = Math.max(
    loopCount ? Math.max(...nodes.map((node) => node.y + 240)) + 140 + (loopCount - 1) * 48 : 0,
    ...nodes.map(
      (node) => node.y + (node.kind === "condition" || node.kind === "parallel" ? 240 : 180),
    ),
  );
  const zoom = Math.max(
    0.25,
    Math.min(
      1,
      (width - 48) / Math.max(1, right - left),
      (height - 48) / Math.max(1, bottom - top),
    ),
  );
  return {
    zoom,
    left: Math.max(0, ((left + right) / 2) * zoom - width / 2),
    top: Math.max(0, ((top + bottom) / 2) * zoom - height / 2),
  };
}

/** Insert on the selected connection while retaining existing step identities. */
export function insertCanvasNode(
  graph: CanvasWorkflow,
  selected: string,
  node: CanvasNode,
): CanvasWorkflow | null {
  if (graph.edges.some((edge) => edge.branch !== undefined)) return null;
  const edge =
    selected === "end"
      ? graph.edges.find((item) => item.to === "end")
      : graph.edges.find((item) => item.from === selected);
  if (!edge || graph.nodes.some((item) => item.id === node.id)) return null;
  const previous = graph.nodes.find((item) => item.id === edge.from);
  if (!previous) return null;
  const downstream = new Set<string>();
  let next: string | undefined = edge.to;
  while (next && !downstream.has(next)) {
    downstream.add(next);
    next = graph.edges.find((item) => item.from === next)?.to;
  }
  if (next || downstream.has(previous.id)) return null;
  const x = previous.x + 280;
  const y = previous.y;
  const successor = graph.nodes.find((item) => item.id === edge.to);
  const shift =
    successor && successor.x >= x + 280 ? 0 : Math.max(280, x + 280 - (successor?.x ?? x));
  return {
    ...graph,
    nodes: [
      ...graph.nodes.map((item) =>
        shift && downstream.has(item.id) ? { ...item, x: item.x + shift } : item,
      ),
      { ...node, x, y },
    ],
    edges: [
      ...graph.edges.filter((item) => item !== edge),
      { from: edge.from, to: node.id },
      { from: node.id, to: edge.to },
    ],
  };
}

export function duplicateCanvasNode(
  graph: CanvasWorkflow,
  id: string,
  newId: () => string,
): CanvasWorkflow | null {
  const node = graph.nodes.find((item) => item.id === id);
  if (
    !node ||
    node.kind === "start" ||
    node.kind === "end" ||
    !canInsertCanvasKind(graph, id, node.kind)
  )
    return null;
  const { stepKey: _stepKey, ...copy } = node;
  const nextId = newId();
  return insertCanvasNode(
    graph,
    id,
    copy.kind === "parallel"
      ? {
          ...copy,
          id: nextId,
          tasks: copy.tasks.map(({ stepKey: _taskStepKey, ...task }) => ({ ...task, id: newId() })),
        }
      : { ...copy, id: nextId },
  );
}

export function removeCanvasNode(graph: CanvasWorkflow, id: string): CanvasWorkflow | null {
  const node = graph.nodes.find((item) => item.id === id);
  if (!node || node.kind === "start" || node.kind === "end") return null;
  if (graph.edges.some((edge) => edge.branch !== undefined)) {
    const incoming = graph.edges.filter((edge) => edge.to === id);
    const outgoing = graph.edges.filter((edge) => edge.from === id);
    if (
      incoming.length !== 1 ||
      outgoing.length !== 1 ||
      incoming[0]?.loop ||
      outgoing[0]?.loop ||
      outgoing[0]?.branch
    )
      return null;
    const before = incoming[0]!;
    const after = outgoing[0]!;
    const result = {
      ...graph,
      nodes: graph.nodes.filter((item) => item.id !== id),
      edges: [
        ...graph.edges.filter((edge) => edge !== before && edge !== after),
        { from: before.from, to: after.to, ...(before.branch ? { branch: before.branch } : {}) },
      ],
    };
    const topology = analyzeWorkflowGraph(result.nodes, result.edges);
    const available = graphReplyAvailability(result);
    if (
      !topology ||
      !available ||
      result.nodes.some(
        (item) =>
          item.kind === "condition" &&
          topology.predecessors.get(item.id)!.some((parent) => !available.get(parent)),
      )
    )
      return null;
    return result;
  }
  const before = graph.edges.find((edge) => edge.to === id);
  const after = graph.edges.find((edge) => edge.from === id);
  if (!before || !after) return null;
  const previous = graph.nodes.find((item) => item.id === before.from);
  const next = graph.nodes.find((item) => item.id === after.to);
  if (!previous || !next) return null;
  const result = {
    ...graph,
    nodes: graph.nodes.filter((item) => item.id !== id),
    edges: [
      ...graph.edges.filter((edge) => edge !== before && edge !== after),
      { from: before.from, to: after.to },
    ],
  };
  if (
    result.nodes.some(
      (item) =>
        item.kind === "condition" &&
        !responseAtOrBefore(result, result.edges.find((edge) => edge.to === item.id)?.from ?? ""),
    )
  )
    return null;
  return result;
}

export function tidyCanvas(graph: CanvasWorkflow): CanvasWorkflow | null {
  if (graph.edges.some((edge) => edge.branch !== undefined)) {
    const topology = analyzeWorkflowGraph(graph.nodes, graph.edges);
    if (!topology) return null;
    const ranks = new Map<string, number>();
    for (const id of topology.order) {
      const parents = topology.predecessors.get(id)!;
      ranks.set(
        id,
        parents.length ? Math.max(...parents.map((parent) => ranks.get(parent)! + 1)) : 0,
      );
    }
    let changed = false;
    const nodes = graph.nodes.map((node) => {
      const x = 80 + ranks.get(node.id)! * 280;
      if (node.x === x) return node;
      changed = true;
      return { ...node, x };
    });
    return changed ? { ...graph, nodes } : null;
  }
  const start = graph.nodes.find((node) => node.kind === "start");
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  if (!start || byId.size !== graph.nodes.length || graph.edges.length !== graph.nodes.length - 1)
    return null;
  const positions = new Map<string, { x: number; y: number }>();
  let current: CanvasNode | undefined = start;
  while (current && !positions.has(current.id)) {
    positions.set(current.id, { x: 80 + positions.size * 280, y: 180 });
    const outgoing = graph.edges.filter((edge) => edge.from === current!.id);
    if (outgoing.length > 1) return null;
    if (outgoing.length === 0 && current.kind !== "end") return null;
    current = outgoing[0] ? byId.get(outgoing[0].to) : undefined;
  }
  if (current || positions.size !== graph.nodes.length) return null;
  let changed = false;
  const nodes = graph.nodes.map((node) => {
    const position = positions.get(node.id)!;
    if (position.x === node.x && position.y === node.y) return node;
    changed = true;
    return { ...node, ...position };
  });
  return changed ? { ...graph, nodes } : null;
}

export function moveCanvasNode(
  graph: CanvasWorkflow,
  id: string,
  direction: "earlier" | "later",
): CanvasWorkflow | null {
  const start = graph.nodes.find((node) => node.kind === "start");
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  if (!start || byId.size !== graph.nodes.length || graph.edges.length !== graph.nodes.length - 1)
    return null;
  const sequence: CanvasNode[] = [];
  const seen = new Set<string>();
  let current: CanvasNode | undefined = start;
  while (current && !seen.has(current.id)) {
    sequence.push(current);
    seen.add(current.id);
    const outgoing = graph.edges.filter((edge) => edge.from === current!.id);
    if (outgoing.length > 1) return null;
    current = outgoing[0] ? byId.get(outgoing[0].to) : undefined;
  }
  if (current || sequence.length !== graph.nodes.length || sequence.at(-1)?.kind !== "end")
    return null;
  const index = sequence.findIndex((node) => node.id === id);
  const otherIndex = index + (direction === "earlier" ? -1 : 1);
  if (
    index < 1 ||
    index >= sequence.length - 1 ||
    otherIndex < 1 ||
    otherIndex >= sequence.length - 1
  )
    return null;
  const first = sequence[index]!;
  const second = sequence[otherIndex]!;
  sequence[index] = second;
  sequence[otherIndex] = first;
  if (
    sequence.some(
      (node, position) =>
        node.kind === "condition" && precedingResponseIndex(sequence, position) < 0,
    )
  )
    return null;
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      node.id === first.id
        ? { ...node, x: second.x, y: second.y }
        : node.id === second.id
          ? { ...node, x: first.x, y: first.y }
          : node,
    ),
    edges: sequence
      .slice(1)
      .map((node, position) => ({ from: sequence[position]!.id, to: node.id })),
  };
}

/** Keep old step identities for durable runs; give newly created steps readable identities. */
export function nameNewSteps(
  graph: CanvasWorkflow,
  previous: CanvasWorkflow | null,
  yokaiNameForThread: (threadId: string) => string | undefined = () => undefined,
): CanvasWorkflow {
  const oldIds = new Set(previous?.nodes.map((node) => node.id) ?? []);
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (node.kind === "parallel") {
        const old = previous?.nodes.find((item) => item.id === node.id && item.kind === "parallel");
        const oldTasks = new Set(old?.kind === "parallel" ? old.tasks.map((task) => task.id) : []);
        return {
          ...node,
          ...(!node.stepKey && !oldIds.has(node.id)
            ? { stepKey: `${node.name.trim()} · ${node.id.slice(0, 8)}` }
            : {}),
          tasks: node.tasks.map((task) =>
            task.stepKey || oldTasks.has(task.id)
              ? task
              : {
                  ...task,
                  stepKey: `${task.label?.trim() || yokaiNameForThread(task.threadId)?.trim() || (task.project === undefined ? "Yokai" : "Agent")} · ${task.id.slice(0, 8)}`,
                },
          ),
        };
      }
      return (node.kind === "agent" || node.kind === "approval" || node.kind === "condition") &&
        !node.stepKey &&
        !oldIds.has(node.id)
        ? { ...node, stepKey: `${node.name.trim()} · ${node.id.slice(0, 8)}` }
        : node;
    }),
  };
}

/** Refuse graphs the current compiler cannot execute without changing their meaning. */
function orderedNodes(graph: CanvasWorkflow): ReadonlyArray<CanvasNode> {
  if (!graph.name.trim() || !Number.isSafeInteger(graph.version) || graph.version < 1) {
    throw new Error("A workflow needs a name and a positive version.");
  }
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  if (nodes.size !== graph.nodes.length || graph.nodes.some((node) => !node.id)) {
    throw new Error("Each step needs a unique identity.");
  }
  const stepKeys = graph.nodes.flatMap((node) => {
    if (node.kind === "parallel")
      return node.tasks.map((task) => task.stepKey ?? `${node.stepKey ?? node.id}/${task.id}`);
    if (node.kind === "condition") {
      const key = node.stepKey ?? node.id;
      return [`${key}/decision`, `${key}/yes`, `${key}/no`];
    }
    return node.kind === "agent" || node.kind === "approval" ? [node.stepKey ?? node.id] : [];
  });
  if (new Set(stepKeys).size !== stepKeys.length)
    throw new Error("Each step needs a unique identity.");
  const starts = graph.nodes.filter((node) => node.kind === "start");
  const ends = graph.nodes.filter((node) => node.kind === "end");
  const topology = analyzeWorkflowGraph(graph.nodes, graph.edges);
  if (!topology || topology.branches.size > 0)
    throw new Error("Connect every step between one start and one end.");
  if (starts.length !== 1 || ends.length !== 1 || graph.edges.length !== nodes.size - 1) {
    throw new Error("Connect every step between one start and one end.");
  }
  const next = new Map<string, string>();
  const incoming = new Set<string>();
  for (const edge of graph.edges) {
    if (
      !nodes.has(edge.from) ||
      !nodes.has(edge.to) ||
      next.has(edge.from) ||
      incoming.has(edge.to)
    ) {
      throw new Error("Each step must have a single connection in and out.");
    }
    next.set(edge.from, edge.to);
    incoming.add(edge.to);
  }
  const ordered: CanvasNode[] = [];
  const seen = new Set<string>();
  let current: CanvasNode | undefined = starts[0];
  while (current !== undefined && !seen.has(current.id)) {
    seen.add(current.id);
    ordered.push(current);
    current = nodes.get(next.get(current.id) ?? "");
  }
  if (seen.size !== nodes.size || ordered.at(-1)?.kind !== "end") {
    throw new Error("Connect every step between one start and one end.");
  }
  for (const node of ordered) {
    if (
      node.kind === "agent" &&
      (!node.name.trim() || !node.brief.trim() || !hasCanvasTarget(node))
    )
      throw new Error("Each agent step needs a name, where it runs, and instructions.");
    if (node.kind === "approval" && (!node.name.trim() || !node.question.trim())) {
      throw new Error("Each approval needs a name and a question.");
    }
    if (
      node.kind === "condition" &&
      (!node.name.trim() ||
        !node.rule.trim() ||
        !hasCanvasTarget(node) ||
        !hasCanvasTarget(node.yes) ||
        !node.yes.brief.trim() ||
        !hasCanvasTarget(node.no) ||
        !node.no.brief.trim())
    ) {
      throw new Error(
        "Each condition needs a name, a rule, an agent to decide, and a task for each outcome.",
      );
    }
    if (node.kind === "condition" && precedingResponseIndex(ordered, ordered.indexOf(node)) < 0) {
      throw new Error("Place a condition after a step that produces an agent reply.");
    }
    if (
      node.kind === "parallel" &&
      (!node.name.trim() ||
        node.tasks.length < 2 ||
        node.tasks.length > 8 ||
        node.tasks.some((task) => !task.id || !hasCanvasTarget(task) || !task.brief.trim()) ||
        !distinctCanvasYokais(node.tasks))
    )
      throw new Error(
        "Parallel work needs a name and two to eight agents, each with a task and a different Yokai.",
      );
  }
  return ordered;
}

export function compileCanvas(graph: CanvasWorkflow): string {
  const topology = analyzeWorkflowGraph(graph.nodes, graph.edges);
  if (graph.edges.some((edge) => edge.branch !== undefined)) {
    if (!topology || topology.branches.size === 0)
      throw new Error("Connect every step between one start and one end.");
    return compileBranchCanvas(graph, topology);
  }
  const ordered = orderedNodes(graph);
  const mode = graph.scheduleMode ?? (graph.schedule.trim() ? "interval" : "manual");
  if (mode !== "manual" && mode !== "interval" && mode !== "daily" && mode !== "webhook")
    throw new Error("Choose a valid schedule.");
  let trigger: string | undefined;
  if (mode === "webhook") {
    trigger = `Hyakki.webhook("incoming")`;
  } else if (mode === "daily") {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(graph.schedule))
      throw new Error("Choose a valid time for the schedule.");
    const days = graph.weekdays ?? [];
    if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
      throw new Error("Choose valid weekdays for the schedule.");
    const selected = [...new Set(days)].toSorted();
    trigger = `Hyakki.daily(${literal(graph.schedule)}${selected.length ? `, { weekdays: ${JSON.stringify(selected)} }` : ""})`;
  } else if (mode === "interval" && graph.schedule.trim()) {
    trigger = `Hyakki.every(${literal(graph.schedule.trim())})`;
  } else if (mode === "interval") {
    throw new Error("Enter an interval for the schedule.");
  }
  const options = `${
    trigger
      ? `payload: Hyakki.${mode === "webhook" ? "WebhookRequest" : "Tick"}, triggers: [${trigger}]`
      : "payload: Schema.Struct({})"
  }${graph.libraryAccess === undefined ? "" : `, libraryAccess: ${literal(graph.libraryAccess)}`}`;
  const previousOutput = (index: number) => {
    let previous = index - 1;
    while (ordered[previous]?.kind === "approval") previous--;
    const source = ordered[previous];
    if (
      !graph.passResults ||
      (source?.kind !== "agent" && source?.kind !== "parallel" && source?.kind !== "condition")
    )
      return null;
    return source.kind === "parallel"
      ? `reply_${previous}.map((result) => result.value).join("\\n\\n")`
      : `reply_${previous}.value`;
  };
  const needsOutput = (index: number) => {
    let next = index + 1;
    while (ordered[next]?.kind === "approval") next++;
    const target = ordered[next];
    return (
      target?.kind === "condition" ||
      (graph.passResults === true && (target?.kind === "agent" || target?.kind === "parallel"))
    );
  };
  const briefFor = (brief: string, index: number) => {
    const previous = previousOutput(index);
    if (previous) return `${literal(brief + "\n\nPrevious Yokai response:\n")} + ${previous}`;
    const priorWork = ordered
      .slice(0, index)
      .some(
        (item) => item.kind === "agent" || item.kind === "parallel" || item.kind === "condition",
      );
    return mode === "webhook" && !priorWork
      ? `${literal(brief + "\n\nWebhook request body:\n")} + request.body`
      : literal(brief);
  };
  const conversation = canvasConversation(graph.oneThread === true);
  const steps = ordered.flatMap((node) => {
    if (node.kind === "agent") {
      const index = ordered.indexOf(node);
      const starts = conversation.starts(node);
      const target = conversation.target(node);
      if (starts) conversation.started(`reply_${index}.thread`);
      return [
        `    ${needsOutput(index) || starts ? `const reply_${index} = ` : ""}yield* Hyakki.agent(${literal(node.stepKey ?? node.id)}, { brief: ${briefFor(node.brief, index)}, ${target} });`,
      ];
    }
    if (node.kind === "approval") {
      return [
        `    const answer_${ordered.indexOf(node)} = yield* Hyakki.ask(${literal(node.stepKey ?? node.id)}, { title: ${literal(node.question)}, choices: ["Approve", "Stop"] });`,
        `    if (Option.isNone(answer_${ordered.indexOf(node)}) || answer_${ordered.indexOf(node)}.value.choice !== "Approve") return yield* Hyakki.stop("Not approved");`,
      ];
    }
    if (node.kind === "condition") {
      const key = node.stepKey ?? node.id;
      const index = ordered.indexOf(node);
      const priorIndex = precedingResponseIndex(ordered, index);
      const prior =
        ordered[priorIndex]?.kind === "parallel"
          ? `reply_${priorIndex}.map((result) => result.value).join("\\n\\n")`
          : `reply_${priorIndex}.value`;
      const decider = conversation.target(node);
      if (conversation.starts(node)) conversation.started(`decision_${index}.thread`);
      // Either outcome may start the conversation, so it is shared only when both would.
      const starts = conversation.starts(node.yes) && conversation.starts(node.no);
      const yes = conversation.target(node.yes);
      const no = conversation.target(node.no);
      if (starts) conversation.started(`reply_${index}.thread`);
      const capture = needsOutput(index) || starts;
      return [
        `    const decision_${index} = yield* Hyakki.agent(${literal(`${key}/decision`)}, { brief: ${literal(node.rule + "\n\nPrevious Yokai response:\n")} + ${prior}, ${decider}, returns: Schema.Boolean });`,
        ...(capture ? [`    let reply_${index};`] : []),
        `    if (decision_${index}.value) {`,
        `      ${capture ? `reply_${index} = ` : ""}yield* Hyakki.agent(${literal(`${key}/yes`)}, { brief: ${literal(node.yes.brief + "\n\nPrevious Yokai response:\n")} + ${prior}, ${yes} });`,
        `    } else {`,
        `      ${capture ? `reply_${index} = ` : ""}yield* Hyakki.agent(${literal(`${key}/no`)}, { brief: ${literal(node.no.brief + "\n\nPrevious Yokai response:\n")} + ${prior}, ${no} });`,
        `    }`,
      ];
    }
    if (node.kind === "parallel") {
      const index = ordered.indexOf(node);
      const tasks = node.tasks.map(
        (task) =>
          `      Hyakki.agent(${literal(task.stepKey ?? `${node.stepKey ?? node.id}/${task.id}`)}, { brief: ${briefFor(task.brief, index)}, ${canvasTargetCode(task)} }),`,
      );
      return [
        `    ${needsOutput(index) ? `const reply_${index} = ` : ""}yield* Effect.all([\n${tasks.join("\n")}\n    ], { concurrency: ${node.tasks.length} });`,
      ];
    }
    return [];
  });
  if (graph.labelRuns) steps.unshift(`    yield* Hyakki.title(${literal(graph.name.trim())});`);
  // oxlint-disable-next-line hyakki/no-untranslated-copy -- This is TypeScript source, not UI copy.
  return `${marker}${encodeURIComponent(JSON.stringify(graph))}\nHyakki.workflow(${literal(graph.name.trim())}, { version: ${graph.version}, ${options} },\n  Effect.fn(function* (${mode === "webhook" ? "request" : ""}) {\n${steps.join("\n")}\n  }),\n);\n`;
}

/** What a step still needs before it can run, or null when it is ready. */
export function canvasNodeGap(graph: CanvasWorkflow, node: CanvasNode) {
  if (node.kind === "start" || node.kind === "end") return null;
  if (!node.name.trim()) return "name";
  if (node.kind === "approval") return node.question.trim() ? null : "question";
  const targets = node.kind === "parallel" ? node.tasks : [node];
  if (!targets.every(hasCanvasTarget)) return "target";
  if (node.kind === "agent") return node.brief.trim() ? null : "task";
  if (node.kind === "parallel")
    return node.tasks.every((task) => task.brief.trim()) ? null : "task";
  if (!node.rule.trim()) return "rule";
  const branched = graph.edges.some((edge) => edge.from === node.id && edge.branch !== undefined);
  return branched || [node.yes, node.no].every((side) => side.brief.trim() && hasCanvasTarget(side))
    ? null
    : "outcome";
}

/** The first step still missing something it needs to run, so the editor can point at it. */
export function incompleteCanvasNode(graph: CanvasWorkflow) {
  return graph.nodes.find((node) => canvasNodeGap(graph, node) !== null);
}

export const canvasScheduleMode = (graph: CanvasWorkflow) =>
  graph.scheduleMode ?? (graph.schedule.trim() ? "interval" : "manual");

/** The payload a manual run of a saved canvas starts with, matching its trigger's schema. */
export function canvasRunInput(graph: CanvasWorkflow, now: Date) {
  const mode = canvasScheduleMode(graph);
  if (mode === "webhook") return { method: "POST", headers: {}, query: "", body: "" };
  return mode === "manual" ? {} : { scheduledAt: now.toISOString() };
}

/** Only open an unmodified generated file; arbitrary TypeScript stays in the code editor. */
export function readCanvas(source: string): CanvasWorkflow | null {
  if (!source.startsWith(marker)) return null;
  try {
    const end = source.indexOf("\n");
    if (end < 0) return null;
    const graph: CanvasWorkflow = JSON.parse(decodeURIComponent(source.slice(marker.length, end)));
    return compileCanvas(graph) === source ? graph : null;
  } catch {
    return null;
  }
}
