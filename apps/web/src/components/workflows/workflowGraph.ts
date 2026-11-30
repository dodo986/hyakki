export type WorkflowGraphEdge = {
  readonly from: string;
  readonly to: string;
  readonly branch?: "yes" | "no";
  readonly loop?: boolean;
};

/** Validate the directed flow independently of the canvas layout. */
export function analyzeWorkflowGraph(
  nodes: ReadonlyArray<{ readonly id: string; readonly kind: string }>,
  edges: ReadonlyArray<WorkflowGraphEdge>,
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  if (byId.size !== nodes.length || nodes.some((node) => !node.id)) return null;
  const starts = nodes.filter((node) => node.kind === "start");
  const ends = nodes.filter((node) => node.kind === "end");
  if (starts.length !== 1 || ends.length !== 1) return null;
  const incoming = new Map(nodes.map((node) => [node.id, [] as string[]]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as WorkflowGraphEdge[]]));
  for (const edge of edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) return null;
    if (!edge.loop) incoming.get(edge.to)!.push(edge.from);
    outgoing.get(edge.from)!.push(edge);
  }
  const branches = new Map<string, { yes: string; no: string }>();
  for (const node of nodes) {
    const inputs = incoming.get(node.id)!;
    const outputs = outgoing.get(node.id)!;
    if (node.kind === "start" ? inputs.length !== 0 : inputs.length === 0) return null;
    if (node.kind === "end") {
      if (outputs.length !== 0) return null;
      continue;
    }
    if (node.kind === "condition" && outputs.length === 2) {
      const yes = outputs.find((edge) => edge.branch === "yes");
      const no = outputs.find((edge) => edge.branch === "no");
      if (!yes || !no) return null;
      branches.set(node.id, { yes: yes.to, no: no.to });
    } else if (outputs.length !== 1 || outputs[0]?.branch !== undefined) return null;
  }
  const forward = edges.filter((edge) => !edge.loop);
  const loopEdges = edges.filter((edge) => edge.loop);
  for (const edge of loopEdges) {
    if (
      byId.get(edge.from)?.kind !== "condition" ||
      !edge.branch ||
      byId.get(edge.to)?.kind === "start"
    )
      return null;
    const seen = new Set<string>();
    const pending = [edge.to];
    while (pending.length) {
      const id = pending.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      pending.push(...forward.filter((item) => item.from === id).map((item) => item.to));
    }
    if (!seen.has(edge.from)) return null;
  }
  const remaining = new Map([...incoming].map(([id, inputs]) => [id, inputs.length]));
  const ready = [starts[0]!.id];
  const order: string[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    order.push(id);
    for (const edge of outgoing.get(id)!) {
      if (edge.loop) continue;
      const count = remaining.get(edge.to)! - 1;
      remaining.set(edge.to, count);
      if (count === 0) ready.push(edge.to);
    }
  }
  if (order.length !== nodes.length || order.at(-1) !== ends[0]!.id) return null;
  const reachesEnd = new Set<string>([ends[0]!.id]);
  for (const id of [...order].reverse())
    if (outgoing.get(id)!.some((edge) => !edge.loop && reachesEnd.has(edge.to))) reachesEnd.add(id);
  if (reachesEnd.size !== nodes.length) return null;
  return { order, branches, predecessors: incoming, loopEdges };
}
