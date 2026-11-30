import { msg } from "gt-react";

import { newCanvasWorkflow, type CanvasNode, type CanvasWorkflow } from "./workflowCanvas.logic";
import type { WorkflowGraphEdge } from "./workflowGraph";

export const WORKFLOW_TEMPLATES = [
  {
    id: "morning-brief",
    title: msg("Morning brief"),
    description: msg("Every day at 08:00, an agent gathers five lines of news on your topics."),
  },
  {
    id: "answer-issues",
    title: msg("Answer new issues"),
    description: msg(
      "When a webhook arrives, an agent triages the issue and takes one of two paths.",
    ),
  },
  {
    id: "weekly-report",
    title: msg("Weekly report"),
    description: msg("Fridays at 16:00, summarize the week, ask you to approve, then send it."),
  },
  {
    id: "price-watch",
    title: msg("Price watch"),
    description: msg(
      "Every day at 09:00, check a price and notify you when it drops below a limit.",
    ),
  },
  {
    id: "review-prs",
    title: msg("Review open PRs"),
    description: msg("Weekday mornings, two agents review open pull requests side by side."),
  },
  {
    id: "blank",
    title: msg("Blank canvas"),
    description: msg("Start from an empty workflow and add your own steps."),
  },
] as const;

export type WorkflowTemplateId = (typeof WORKFLOW_TEMPLATES)[number]["id"];

export const isWorkflowTemplateId = (value: string): value is WorkflowTemplateId =>
  WORKFLOW_TEMPLATES.some((template) => template.id === value);

type Step =
  | { readonly kind: "agent"; readonly name: string; readonly brief: string }
  | { readonly kind: "approval"; readonly name: string; readonly question: string }
  | { readonly kind: "condition"; readonly name: string; readonly rule: string }
  | {
      readonly kind: "parallel";
      readonly name: string;
      readonly tasks: ReadonlyArray<{ readonly label: string; readonly brief: string }>;
    };

/**
 * A ready graph whose agent work starts new threads in `project`. Step names and briefs stay
 * English: they are sent to agents and become durable step identities.
 */
export function workflowTemplate(
  id: WorkflowTemplateId,
  project: string | undefined,
  newId: () => string,
): CanvasWorkflow {
  const target = project === undefined ? { threadId: "" } : { threadId: "", project };
  const node = (step: Step, x: number, y: number): CanvasNode => {
    const base = { id: newId(), x, y, name: step.name };
    if (step.kind === "agent") return { ...base, ...target, kind: "agent", brief: step.brief };
    if (step.kind === "approval") return { ...base, kind: "approval", question: step.question };
    if (step.kind === "parallel")
      return {
        ...base,
        kind: "parallel",
        tasks: step.tasks.map((task) => ({ ...target, ...task, id: newId() })),
      };
    return {
      ...base,
      ...target,
      kind: "condition",
      rule: step.rule,
      yes: { ...target, brief: "" },
      no: { ...target, brief: "" },
    };
  };
  const chain = (steps: ReadonlyArray<Step>) => {
    const nodes = steps.map((step, index) => node(step, 360 + index * 280, 180));
    return {
      nodes,
      edges: nodes.slice(1).map((item, index) => ({ from: nodes[index]!.id, to: item.id })),
    };
  };
  const workflow = (
    name: string,
    schedule: Pick<CanvasWorkflow, "scheduleMode" | "schedule" | "weekdays">,
    nodes: ReadonlyArray<CanvasNode>,
    edges: ReadonlyArray<WorkflowGraphEdge>,
  ): CanvasWorkflow => {
    const last = Math.max(...nodes.map((item) => item.x));
    const first = nodes.find((item) => !edges.some((edge) => edge.to === item.id))!;
    const finals = nodes.filter((item) => !edges.some((edge) => edge.from === item.id));
    return {
      ...newCanvasWorkflow(),
      name,
      ...schedule,
      nodes: [
        { id: "start", kind: "start", x: 80, y: 180 },
        ...nodes,
        { id: "end", kind: "end", x: last + 280, y: 180 },
      ],
      edges: [
        { from: "start", to: first.id },
        ...edges,
        ...finals.map((item) => ({ from: item.id, to: "end" })),
      ],
    };
  };
  const branch = (
    name: string,
    schedule: Pick<CanvasWorkflow, "scheduleMode" | "schedule" | "weekdays">,
    before: Step,
    decide: Step,
    yes: Step,
    no: Step | null,
  ): CanvasWorkflow => {
    const first = node(before, 360, 180);
    const condition = node(decide, 640, 180);
    const ifYes = node(yes, 920, 30);
    const ifNo = no ? node(no, 920, 360) : null;
    const graph = workflow(
      name,
      schedule,
      [first, condition, ifYes, ...(ifNo ? [ifNo] : [])],
      [
        { from: first.id, to: condition.id },
        { from: condition.id, to: ifYes.id, branch: "yes" },
        ...(ifNo ? [{ from: condition.id, to: ifNo.id, branch: "no" as const }] : []),
      ],
    );
    return ifNo
      ? graph
      : { ...graph, edges: [...graph.edges, { from: condition.id, to: "end", branch: "no" }] };
  };

  switch (id) {
    case "blank":
      return newCanvasWorkflow();
    case "morning-brief": {
      const { nodes, edges } = chain([
        {
          kind: "agent",
          name: "Gather news",
          brief:
            "Find today's most important news on these topics: <your topics>. Reply with five short lines, one per story, each with its source link.",
        },
      ]);
      return workflow(
        "Morning brief",
        { scheduleMode: "daily", schedule: "08:00", weekdays: [] },
        nodes,
        edges,
      );
    }
    case "answer-issues":
      return branch(
        "Answer new issues",
        { scheduleMode: "webhook", schedule: "", weekdays: [] },
        {
          kind: "agent",
          name: "Triage the issue",
          brief:
            "A new issue arrived. Summarize it in two sentences and say whether it reports a bug or asks a question.",
        },
        {
          kind: "condition",
          name: "Is it a bug?",
          rule: "Answer yes if the issue reports a bug, and no if it is a question or a request.",
        },
        {
          kind: "agent",
          name: "Plan a fix",
          brief:
            "Investigate the bug in this project and propose the smallest fix, with the files it touches.",
        },
        {
          kind: "agent",
          name: "Draft a reply",
          brief: "Draft a friendly, concise reply that answers the issue.",
        },
      );
    case "weekly-report": {
      const { nodes, edges } = chain([
        {
          kind: "agent",
          name: "Summarize the week",
          brief:
            "Summarize this week's work in this project: what changed, open problems, and next steps. Keep it under 200 words.",
        },
        { kind: "approval", name: "Approve the report", question: "Send this week's report?" },
        {
          kind: "agent",
          name: "Send the report",
          brief:
            "Send the report from the previous reply the way this project shares updates, then say where it went.",
        },
      ]);
      return workflow(
        "Weekly report",
        { scheduleMode: "daily", schedule: "16:00", weekdays: [5] },
        nodes,
        edges,
      );
    }
    case "price-watch":
      return branch(
        "Price watch",
        { scheduleMode: "daily", schedule: "09:00", weekdays: [] },
        {
          kind: "agent",
          name: "Check the price",
          brief:
            "Look up the current price of <product> at <store link>. Reply with the price only.",
        },
        {
          kind: "condition",
          name: "Below my limit?",
          rule: "Answer yes if the price in the reply is below <your limit>.",
        },
        {
          kind: "agent",
          name: "Notify me",
          brief:
            "The price dropped below the limit. Write a short alert with the price and a link.",
        },
        null,
      );
    case "review-prs": {
      const { nodes, edges } = chain([
        {
          kind: "agent",
          name: "Find open PRs",
          brief:
            "List the open pull requests in this project's repository that wait for review, with titles and links.",
        },
        {
          kind: "parallel",
          name: "Review",
          tasks: [
            {
              // oxlint-disable-next-line hyakki/no-untranslated-copy -- Sent to agents and kept as the step's identity.
              label: "Correctness",
              brief: "Review these pull requests for bugs and risky changes. List findings per PR.",
            },
            {
              // oxlint-disable-next-line hyakki/no-untranslated-copy -- Sent to agents and kept as the step's identity.
              label: "Tests",
              brief: "Check whether these pull requests are tested well enough. List gaps per PR.",
            },
          ],
        },
        {
          kind: "agent",
          name: "Summarize",
          brief: "Combine the reviews into one short summary per pull request, most urgent first.",
        },
      ]);
      return workflow(
        "Review open PRs",
        { scheduleMode: "daily", schedule: "10:00", weekdays: [1, 2, 3, 4, 5] },
        nodes,
        edges,
      );
    }
  }
}
