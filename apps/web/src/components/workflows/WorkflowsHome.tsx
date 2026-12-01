import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@hyakki/client-runtime/state/runtime";
import {
  groupWorkflowRuns,
  listedWorkflowRuns,
  workflowRunLists,
  workflowRunNow,
} from "@hyakki/client-runtime/workflows";
import type { EnvironmentId } from "@hyakki/contracts";
import { T, useGT, useMessages } from "gt-react";
import { CirclePlayIcon, FileCode2Icon, BotIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { randomUUID } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import {
  canvasRunInput,
  canvasScheduleMode,
  newCanvasWorkflow,
  readCanvas,
  type CanvasNode,
  type CanvasWorkflow,
} from "./workflowCanvas.logic";
import { RelativeLabel, WorkflowChip, WorkflowStateWord } from "./WorkflowRunFeed";
import { WORKFLOW_TEMPLATES, workflowTemplate, type WorkflowTemplateId } from "./workflowTemplates";

const WORKFLOWS_GUIDE_URL = "https://github.com/Ryoku-dev/hyakki/blob/main/docs/user/workflows.md";
const NODE_FILL: Record<CanvasNode["kind"], string> = {
  start: "fill-success",
  end: "fill-muted-foreground",
  ["agent"]: "fill-primary",
  approval: "fill-warning",
  parallel: "fill-info",
  condition: "fill-guest",
};

const templateThumbnails = new Map(
  WORKFLOW_TEMPLATES.map(({ id }) => {
    let next = 0;
    return [id, workflowTemplate(id, "", () => `node-${next++}`)];
  }),
);

/** The graph in miniature: one rounded block per step, joined as on the canvas. */
function WorkflowThumbnail({ graph }: { readonly graph: CanvasWorkflow }) {
  const xs = graph.nodes.map((node) => node.x);
  const ys = graph.nodes.map((node) => node.y);
  const left = Math.min(...xs) - 40;
  const top = Math.min(...ys) - 40;
  const width = Math.max(...xs) + 260 - left;
  const height = Math.max(...ys) + 130 - top;
  return (
    <svg aria-hidden="true" viewBox={`${left} ${top} ${width} ${height}`} className="h-24 w-full">
      {graph.edges.map((edge) => {
        const from = graph.nodes.find((node) => node.id === edge.from);
        const to = graph.nodes.find((node) => node.id === edge.to);
        if (!from || !to) return null;
        const x1 = from.x + 220;
        const y1 = from.y + 45;
        const y2 = to.y + 45;
        return (
          <path
            key={`${edge.from}:${edge.to}:${edge.branch ?? ""}`}
            d={`M ${x1} ${y1} C ${x1 + 40} ${y1}, ${to.x - 40} ${y2}, ${to.x} ${y2}`}
            fill="none"
            className="stroke-muted-foreground/40"
            strokeWidth="8"
          />
        );
      })}
      {graph.nodes.map((node) => (
        <rect
          key={node.id}
          x={node.x}
          y={node.y}
          width="220"
          height="90"
          rx="28"
          className={NODE_FILL[node.kind]}
          fillOpacity="0.75"
        />
      ))}
    </svg>
  );
}

export function WorkflowsHome({
  environmentId,
  onOpenCanvas,
  onOpenCode,
  onNew,
  onOpenRun,
  onShowRuns,
}: {
  readonly environmentId: EnvironmentId;
  readonly onOpenCanvas: (file: string) => void;
  readonly onOpenCode: (file: string | null) => void;
  readonly onNew: (template: WorkflowTemplateId) => void;
  readonly onOpenRun: (runId: string) => void;
  readonly onShowRuns: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const definitions = useEnvironmentQuery(
    serverEnvironment.workflowDefinition({ environmentId, input: {} }),
  );
  const live = useEnvironmentQuery(serverEnvironment.workflowsLive({ environmentId, input: {} }));
  const canRun = useAtomValue(serverEnvironment.startWorkflowRun.permissionAtom(environmentId));
  const start = useAtomCommand(serverEnvironment.startWorkflowRun, {
    label: "workflow home start",
  });
  const { defaultProjectRef, handleNewThread } = useHandleNewThread();
  const [starting, setStarting] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const weekdays = [gt("Sun"), gt("Mon"), gt("Tue"), gt("Wed"), gt("Thu"), gt("Fri"), gt("Sat")];
  const scheduleLabel = (graph: CanvasWorkflow) => {
    const mode = canvasScheduleMode(graph);
    if (mode === "webhook") return gt("When a webhook arrives");
    if (mode === "interval") return gt("Every {interval}", { interval: graph.schedule });
    if (mode === "manual") return gt("Manually");
    const days = (graph.weekdays ?? []).toSorted((a, b) => a - b);
    return days.length === 0
      ? gt("Daily at {time}", { time: graph.schedule })
      : gt("{days} at {time}", {
          days: days.map((day) => weekdays[day]).join(", "),
          time: graph.schedule,
        });
  };
  const run = async (graph: CanvasWorkflow) => {
    setStarting(graph.name);
    setFailure(null);
    const result = await start({
      environmentId,
      input: {
        workflow: graph.name.trim(),
        input: canvasRunInput(graph, new Date()),
        idempotencyKey: randomUUID(),
      },
    });
    setStarting(null);
    if (result._tag === "Success") onOpenRun(result.value.runId);
    else if (!isAtomCommandInterrupted(result))
      setFailure(String(squashAtomCommandFailure(result)));
  };
  const files = definitions.data?.files ?? [];
  const snapshot = live.data;
  const groups = snapshot
    ? groupWorkflowRuns(
        snapshot.workflows,
        listedWorkflowRuns(snapshot.runs, false).runs,
        snapshot.questions,
      )
    : null;
  const lists = groups ? workflowRunLists(groups) : null;
  const recent = lists?.all.slice(0, 5) ?? [];
  const needsYou = lists?.["needs-you"].length ?? 0;
  const active = lists?.all.filter((node) => node.run.status === "running").length ?? 0;
  const describe = () => {
    if (defaultProjectRef === null) return;
    void handleNewThread(defaultProjectRef, { prompt: gt("Build a workflow that ") });
  };
  const GRID = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6";

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-8 px-4 py-6 sm:px-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-1">
            <h2 className="text-2xl font-semibold tracking-tight">
              <T>Put agents to work</T>
            </h2>
            <p className="text-sm text-muted-foreground">
              {files.length > 0 ? (
                gt(
                  "{count, plural, one {{count} workflow} other {{count} workflows}}, {active} running now, {waiting} waiting on you.",
                  { count: files.length, active, waiting: needsYou },
                )
              ) : (
                <T>
                  A workflow chains agent steps, approvals and decisions into one run that survives
                  restarts. Start from a template, describe one to Hyakki, or{" "}
                  <a
                    href={WORKFLOWS_GUIDE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    read the guide
                  </a>
                  .
                </T>
              )}
            </p>
          </div>
          <Button variant="outline" disabled={defaultProjectRef === null} onClick={describe}>
            <BotIcon />
            <T>Describe a workflow</T>
          </Button>
        </header>
        {snapshot?.definition?.problem == null ? null : (
          <div
            role="alert"
            className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/4 px-3 py-2 text-xs"
          >
            <span className="min-w-0 flex-1 text-muted-foreground">
              <T>
                <span className="font-medium text-destructive-foreground">
                  A workflow file has a problem.
                </span>{" "}
                The last version that did keeps running.
              </T>
            </span>
            <Button size="xs" variant="outline" onClick={() => onOpenCode(null)}>
              <T>Open the file</T>
            </Button>
          </div>
        )}
        {failure ? (
          <p role="alert" className="text-sm text-destructive-foreground">
            {failure}
          </p>
        ) : null}
        {files.length > 0 ? (
          <section aria-labelledby="workflows-yours" className="space-y-3">
            <h2 id="workflows-yours" className="text-sm font-semibold">
              <T>Your workflows</T>
            </h2>
            <ul className={GRID}>
              {files.map((file) => {
                const graph = readCanvas(file.source);
                return (
                  <li
                    key={file.name}
                    className="flex flex-col overflow-hidden rounded-xl border bg-card"
                  >
                    <button
                      type="button"
                      className="flex flex-1 cursor-pointer flex-col text-start hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      onClick={() => (graph ? onOpenCanvas(file.name) : onOpenCode(file.name))}
                    >
                      <span className="block border-b bg-muted/40 px-3 py-2">
                        {graph ? (
                          <WorkflowThumbnail graph={graph} />
                        ) : (
                          <span className="flex h-24 items-center justify-center text-muted-foreground">
                            <FileCode2Icon className="size-6" />
                          </span>
                        )}
                      </span>
                      <span className="flex flex-col gap-0.5 px-3 pt-2.5">
                        <span className="truncate text-sm font-medium">
                          {graph?.name ?? file.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {graph
                            ? scheduleLabel(graph)
                            : gt("Code workflow · {file}", { file: file.name })}
                        </span>
                      </span>
                    </button>
                    <span className="flex items-center gap-2 px-3 pt-2 pb-3">
                      {graph ? (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => onOpenCanvas(file.name)}
                          >
                            <T>Open</T>
                          </Button>
                          <Button
                            size="xs"
                            disabled={!canRun || starting !== null}
                            onClick={() => void run(graph)}
                          >
                            <CirclePlayIcon />
                            {starting === graph.name ? gt("Starting…") : gt("Run")}
                          </Button>
                        </>
                      ) : (
                        <Button size="xs" variant="outline" onClick={() => onOpenCode(file.name)}>
                          <T>Edit code</T>
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {recent.length > 0 ? (
          <section aria-labelledby="workflows-recent" className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 id="workflows-recent" className="flex-1 text-sm font-semibold">
                <T>Recent runs</T>
              </h2>
              {needsYou > 0 ? (
                <span className="rounded-full bg-warning/12 px-2 py-0.5 text-xs text-warning">
                  {gt(
                    "{count, plural, one {{count} run waiting on you} other {{count} runs waiting on you}}",
                    {
                      count: needsYou,
                    },
                  )}
                </span>
              ) : null}
              <Button size="xs" variant="ghost" onClick={onShowRuns}>
                <T>View all runs</T>
              </Button>
            </div>
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {recent.map((node) => (
                <li key={node.run.runId}>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-start hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    onClick={() => onOpenRun(node.run.runId)}
                  >
                    <WorkflowChip name={node.run.workflow} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{node.run.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {workflowRunNow(node, m)}
                      </span>
                    </span>
                    <WorkflowStateWord node={node} />
                    <span className="shrink-0 text-xs text-muted-foreground">
                      <RelativeLabel value={node.run.updatedAt} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section aria-labelledby="workflows-templates" className="space-y-3">
          <h2 id="workflows-templates" className="text-sm font-semibold">
            <T>Start from a template</T>
          </h2>
          <ul className={GRID}>
            {WORKFLOW_TEMPLATES.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  className="flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl border bg-card text-start transition-colors hover:border-foreground/25 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none"
                  onClick={() => onNew(template.id)}
                >
                  <span className="block border-b bg-muted/40 px-3 py-2">
                    {template.id === "blank" ? (
                      <span className="flex h-24 items-center justify-center text-muted-foreground">
                        <PlusIcon className="size-6" />
                      </span>
                    ) : (
                      <WorkflowThumbnail
                        graph={templateThumbnails.get(template.id) ?? newCanvasWorkflow()}
                      />
                    )}
                  </span>
                  <span className="flex flex-col gap-0.5 px-3 py-2.5">
                    <span className="text-sm font-medium">{m(template.title)}</span>
                    <span className="text-xs text-muted-foreground">{m(template.description)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ScrollArea>
  );
}
