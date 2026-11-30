import type { CanvasAgentTarget, CanvasNode, CanvasWorkflow } from "./workflowCanvas.logic";
import type { analyzeWorkflowGraph } from "./workflowGraph";

type Topology = NonNullable<ReturnType<typeof analyzeWorkflowGraph>>;
const literal = (value: string) => JSON.stringify(value);

export const hasCanvasTarget = (target: CanvasAgentTarget) =>
  (target.project ?? target.threadId).trim() !== "";

/** A Yokai's conversation is continued; a project target starts a fresh thread there. */
export const canvasTargetCode = (target: CanvasAgentTarget) =>
  target.project === undefined
    ? `thread: { threadId: ${literal(target.threadId)} }`
    : `project: ${literal(target.project)}${target.model ? `, model: ${JSON.stringify({ instanceId: target.model.instanceId, model: target.model.model })}` : ""}`;

/**
 * When steps share one conversation, the first new project thread becomes it and later project
 * work continues that thread. `started` names the expression holding its `thread`.
 */
export function canvasConversation(shared: boolean) {
  let thread: string | null = null;
  return {
    starts: (target: CanvasAgentTarget) =>
      shared && thread === null && target.project !== undefined,
    target: (target: CanvasAgentTarget) =>
      shared && thread !== null && target.project !== undefined
        ? `thread: ${thread}`
        : canvasTargetCode(target),
    started: (expression: string) => {
      thread ??= expression;
    },
  };
}

/** Only a Yokai conversation is exclusive: two new threads never collide. */
export const distinctCanvasYokais = (targets: ReadonlyArray<CanvasAgentTarget>) => {
  const yokais = targets.filter((target) => target.project === undefined);
  return new Set(yokais.map((target) => target.threadId)).size === yokais.length;
};

/** Compile a directed, acyclic graph without executing the unselected condition path. */
export function compileBranchCanvas(graph: CanvasWorkflow, topology: Topology): string {
  if (!graph.name.trim() || !Number.isSafeInteger(graph.version) || graph.version < 1)
    throw new Error("A workflow needs a name and a positive version.");
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const hasReply = new Map<string, boolean>();
  const keys: string[] = [];
  for (const id of topology.order) {
    const node = nodes.get(id)!;
    if (!["start", "end", "agent", "approval", "condition", "parallel"].includes(node.kind))
      throw new Error("This workflow contains an unsupported step.");
    const prior = topology.predecessors.get(id)!.every((parent) => hasReply.get(parent) === true);
    if (node.kind === "agent") {
      if (!node.name.trim() || !node.brief.trim() || !hasCanvasTarget(node))
        throw new Error("Each agent step needs a name, where it runs, and instructions.");
      keys.push(node.stepKey ?? node.id);
    } else if (node.kind === "approval") {
      if (!node.name.trim() || !node.question.trim())
        throw new Error("Each approval needs a name and a question.");
      keys.push(node.stepKey ?? node.id);
    } else if (node.kind === "condition") {
      if (!node.name.trim() || !node.rule.trim() || !hasCanvasTarget(node) || !prior)
        throw new Error(
          "Each condition needs a name, rule, deciding agent, and a preceding reply on every path.",
        );
      const key = node.stepKey ?? node.id;
      keys.push(`${key}/decision`);
      if (!topology.branches.has(id)) {
        if (
          !hasCanvasTarget(node.yes) ||
          !node.yes.brief.trim() ||
          !hasCanvasTarget(node.no) ||
          !node.no.brief.trim()
        )
          throw new Error("Each condition needs a task for each outcome.");
        keys.push(`${key}/yes`, `${key}/no`);
      }
    } else if (node.kind === "parallel") {
      if (
        !node.name.trim() ||
        node.tasks.length < 2 ||
        node.tasks.length > 8 ||
        node.tasks.some((task) => !task.id || !hasCanvasTarget(task) || !task.brief.trim()) ||
        !distinctCanvasYokais(node.tasks)
      )
        throw new Error(
          "Parallel work needs a name and two to eight agents, each with a task and a different Yokai.",
        );
      keys.push(
        ...node.tasks.map((task) => task.stepKey ?? `${node.stepKey ?? node.id}/${task.id}`),
      );
    }
    hasReply.set(
      id,
      node.kind === "agent" ||
        node.kind === "parallel" ||
        (node.kind === "condition" && !topology.branches.has(id)) ||
        (node.kind !== "start" && prior),
    );
  }
  if (new Set(keys).size !== keys.length) throw new Error("Each step needs a unique identity.");
  const hasLoops = topology.loopEdges.length > 0;
  const loopLimit = graph.loopLimit ?? 20;
  if (hasLoops && (!Number.isSafeInteger(loopLimit) || loopLimit < 1 || loopLimit > 1000))
    throw new Error("Choose a loop repeat limit between 1 and 1000.");
  if (hasLoops && keys.some((key) => / · iteration [1-9]\d*$/.test(key)))
    throw new Error("Step names cannot end with an iteration number when a workflow has loops.");
  const mode = graph.scheduleMode ?? (graph.schedule.trim() ? "interval" : "manual");
  let trigger: string | undefined;
  if (mode === "webhook") trigger = `Hyakki.webhook("incoming")`;
  else if (mode === "daily") {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(graph.schedule))
      throw new Error("Choose a valid time for the schedule.");
    const days = graph.weekdays ?? [];
    if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
      throw new Error("Choose valid weekdays for the schedule.");
    const selected = [...new Set(days)].toSorted();
    trigger = `Hyakki.daily(${literal(graph.schedule)}${selected.length ? `, { weekdays: ${JSON.stringify(selected)} }` : ""})`;
  } else if (mode === "interval" && graph.schedule.trim())
    trigger = `Hyakki.every(${literal(graph.schedule.trim())})`;
  else if (mode === "interval") throw new Error("Enter an interval for the schedule.");
  else if (mode !== "manual") throw new Error("Choose a valid schedule.");
  const options = trigger
    ? `payload: Hyakki.${mode === "webhook" ? "WebhookRequest" : "Tick"}, triggers: [${trigger}]`
    : "payload: Schema.Struct({})";
  const brief = (value: string, alwaysPassPrevious = false) => {
    const context =
      graph.passResults || alwaysPassPrevious
        ? `previous !== undefined ? ${literal("\n\nPrevious Yokai response:\n")} + previous : `
        : "";
    const initial =
      mode === "webhook"
        ? `!hadWork ? ${literal("\n\nWebhook request body:\n")} + request.body : ""`
        : `""`;
    return `${literal(value)} + (${context}${initial})`;
  };
  const shared = graph.oneThread === true;
  // Which step starts the conversation is only known at run time, so the thread is a variable.
  const target = (item: CanvasAgentTarget) =>
    shared && item.project !== undefined
      ? `...(thread === undefined ? { ${canvasTargetCode(item)} } : { thread })`
      : canvasTargetCode(item);
  const keep = (reply: string, item: CanvasAgentTarget) =>
    shared && item.project !== undefined ? [`thread ??= ${reply}.thread;`] : [];
  const code = topology.order.flatMap((id) => {
    const node = nodes.get(id)!;
    if (node.kind === "end") return [];
    const next = graph.edges.find((edge) => edge.from === id && edge.branch === undefined)?.to;
    const lines: string[] = [];
    const productive = node.kind !== "start";
    if (hasLoops && productive)
      lines.push(
        `const visit = (visits[${literal(id)}] ?? 0) + 1;`,
        `visits[${literal(id)}] = visit;`,
        `const suffix = visit === 1 ? "" : " · iteration " + visit;`,
      );
    const stepKey = (key: string) => `${literal(key)}${hasLoops ? " + suffix" : ""}`;
    if (node.kind === "agent") {
      const call = `yield* Hyakki.agent(${stepKey(node.stepKey ?? id)}, { brief: ${brief(node.brief, node.alwaysPassPrevious)}, ${target(node)} })`;
      lines.push(
        ...(keep("reply", node).length > 0
          ? [`const reply = ${call};`, ...keep("reply", node), "previous = reply.value;"]
          : [`previous = (${call}).value;`]),
        "hadWork = true;",
      );
    } else if (node.kind === "approval") {
      lines.push(
        `const answer = yield* Hyakki.ask(${stepKey(node.stepKey ?? id)}, { title: ${literal(node.question)}, choices: ["Approve", "Stop"] });`,
        `if (Option.isNone(answer) || answer.value.choice !== "Approve") return yield* Hyakki.stop("Not approved");`,
      );
    } else if (node.kind === "parallel") {
      const tasks = node.tasks
        .map(
          (task) =>
            `Hyakki.agent(${stepKey(task.stepKey ?? `${node.stepKey ?? id}/${task.id}`)}, { brief: ${brief(task.brief)}, ${canvasTargetCode(task)} })`,
        )
        .join(", ");
      lines.push(
        `previous = (yield* Effect.all([${tasks}], { concurrency: ${node.tasks.length} })).map((result) => result.value).join("\\n\\n");`,
        "hadWork = true;",
      );
    } else if (node.kind === "condition") {
      const key = node.stepKey ?? id;
      lines.push(
        `const decision = yield* Hyakki.agent(${stepKey(`${key}/decision`)}, { brief: ${literal(node.rule + "\n\nPrevious Yokai response:\n")} + previous, ${target(node)}, returns: Schema.Boolean });`,
        ...keep("decision", node),
      );
      const branch = topology.branches.get(id);
      if (branch) {
        const destination = (side: "yes" | "no") => {
          const loop = graph.edges.find((edge) => edge.from === id && edge.branch === side)?.loop;
          const counter = literal(`${id}/${side}`);
          return `${loop ? `loopCounts[${counter}] = (loopCounts[${counter}] ?? 0) + 1; if (loopCounts[${counter}] > ${loopLimit}) return yield* Hyakki.stop("Loop repeat limit reached"); ` : ""}current = ${literal(branch[side])};`;
        };
        lines.push(
          hasLoops
            ? `if (decision.value) { ${destination("yes")} } else { ${destination("no")} }`
            : `current = decision.value ? ${literal(branch.yes)} : ${literal(branch.no)};`,
          "break;",
        );
      } else {
        const action = (side: "yes" | "no") =>
          `Hyakki.agent(${stepKey(`${key}/${side}`)}, { brief: ${literal(node[side].brief + "\n\nPrevious Yokai response:\n")} + previous, ${target(node[side])} })`;
        const call = `yield* (decision.value ? ${action("yes")} : ${action("no")})`;
        const yes = keep("reply", node.yes);
        const no = keep("reply", node.no);
        lines.push(
          ...(yes.length + no.length > 0
            ? [
                `const reply = ${call};`,
                ...(yes.length && no.length
                  ? yes
                  : yes.length
                    ? [`if (decision.value) ${yes[0]}`]
                    : [`if (!decision.value) ${no[0]}`]),
                "previous = reply.value;",
              ]
            : [`previous = (${call}).value;`]),
          "hadWork = true;",
        );
      }
    }
    if (next) lines.push(`current = ${literal(next)};`, "break;");
    return [`      case ${literal(id)}: {\n        ${lines.join("\n        ")}\n      }`];
  });
  const start = graph.nodes.find((node: CanvasNode) => node.kind === "start")!;
  const end = graph.nodes.find((node: CanvasNode) => node.kind === "end")!;
  return `// hyakki-canvas-v1 ${encodeURIComponent(JSON.stringify(graph))}\nHyakki.workflow(${literal(graph.name.trim())}, { version: ${graph.version}, ${options} },\n  Effect.fn(function* (${mode === "webhook" ? "request" : ""}) {\n${graph.labelRuns ? `    yield* Hyakki.title(${literal(graph.name.trim())});\n` : ""}    let current = ${literal(start.id)};\n    let previous;\n    let hadWork = false;\n${shared ? "    let thread;\n" : ""}${hasLoops ? "    const visits = Object.create(null);\n    const loopCounts = Object.create(null);\n" : ""}    while (current !== ${literal(end.id)}) {\n      switch (current) {\n${code.join("\n")}\n      }\n    }\n  }),\n);\n`;
}
