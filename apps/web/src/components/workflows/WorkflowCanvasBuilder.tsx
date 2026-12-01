import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@hyakki/client-runtime/state/runtime";
import { DEFAULT_LIBRARY_ACCESS, type EnvironmentId } from "@hyakki/contracts";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  CheckCircle2Icon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CirclePlayIcon,
  FolderIcon,
  GhostIcon,
  GitForkIcon,
  SplitIcon,
  PlusIcon,
  SaveIcon,
  ShieldCheckIcon,
  Trash2Icon,
  ZoomInIcon,
  ZoomOutIcon,
  MaximizeIcon,
  Maximize2Icon,
  Minimize2Icon,
  LayoutGridIcon,
  Undo2Icon,
  Redo2Icon,
  PanelRightIcon,
  CopyPlusIcon,
  ExternalLinkIcon,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type PointerEvent,
} from "react";

import { requestConfirmDialog } from "../../confirmDialog";
import { isMacPlatform, randomUUID } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { LibraryAccessSelect } from "../library/LibraryAccessSelect";
import { Kbd } from "../ui/kbd";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Textarea } from "../ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  CanvasTargetFields,
  CanvasTargetSelect,
  canvasTargetName,
  type CanvasTargetChoices,
} from "./CanvasTargetFields";
import {
  compileCanvas,
  canInsertCanvasKind,
  canInsertOnCanvasEdge,
  canvasNodeGap,
  canvasRunInput,
  canvasScheduleMode,
  canvasYokaiChoices,
  duplicateCanvasNode,
  fitCanvasView,
  incompleteCanvasNode,
  insertCanvasNode,
  insertCanvasNodeOnEdge,
  moveCanvasNode,
  moveCanvasNodeToEdge,
  missingCanvasYokai,
  newCanvasWorkflow,
  nameNewSteps,
  readCanvas,
  revealCanvasNode,
  removeCanvasNode,
  reconnectCanvasOutput,
  splitCanvasCondition,
  tidyCanvas,
  withCanvasTarget,
  zoomCanvasAt,
  type CanvasAgentTarget,
  type CanvasNode,
  type CanvasWorkflow,
} from "./workflowCanvas.logic";
import type { WorkflowGraphEdge } from "./workflowGraph";
import { canvasHistory } from "./workflowCanvasHistory";
import { openCanvasWindow } from "./openCanvasWindow";
import { workflowTemplate, type WorkflowTemplateId } from "./workflowTemplates";

const KIND_TONE: Record<CanvasNode["kind"], string> = {
  start: "bg-success/12 text-success",
  end: "bg-muted text-muted-foreground",
  ["agent"]: "bg-primary/12 text-primary",
  approval: "bg-warning/12 text-warning",
  parallel: "bg-info/12 text-info",
  condition: "bg-guest/12 text-guest",
};

type StepKind = "agent" | "approval" | "parallel" | "condition";

function TipButton({
  label,
  children,
  ...props
}: ComponentProps<typeof Button> & { readonly label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button size="icon-xs" variant="ghost" aria-label={label} {...props} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

export default function WorkflowCanvasBuilder({
  environmentId,
  connected,
  initialYokaiThreadId,
  initiallyExpanded = false,
  initialFile,
  initialTemplate,
  onSaved,
}: {
  readonly environmentId: EnvironmentId;
  readonly connected: boolean;
  readonly initialYokaiThreadId?: string;
  readonly initiallyExpanded?: boolean;
  readonly initialFile?: { name: string; source: string };
  readonly initialTemplate?: WorkflowTemplateId;
  /** Called after a save, with the file it went to, so the address can name it. */
  readonly onSaved?: (file: string) => void;
}) {
  const gt = useGT();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const choices = canvasYokaiChoices(settings?.yokais ?? []);
  const projects = useProjects().filter(
    (project) => project.environmentId === environmentId && project.archivedAt === null,
  );
  const targets: CanvasTargetChoices = { projects, yokais: choices };
  const defaultTarget: CanvasAgentTarget = projects[0]
    ? { threadId: "", project: projects[0].id }
    : { threadId: "" };
  const targetName = (target: CanvasAgentTarget) => {
    const name = canvasTargetName(target, targets);
    if (name === null) return gt("Choose where it runs");
    return target.project === undefined
      ? name
      : gt("New conversation in {project}", { project: name });
  };
  const canSave = useAtomValue(
    serverEnvironment.saveWorkflowDefinition.permissionAtom(environmentId),
  );
  const canRun = useAtomValue(serverEnvironment.startWorkflowRun.permissionAtom(environmentId));
  const canRevealHook = useAtomValue(
    serverEnvironment.getWorkflowHook.permissionAtom(environmentId),
  );
  const query = useEnvironmentQuery(
    serverEnvironment.workflowDefinition({ environmentId, input: {} }),
  );
  const save = useAtomCommand(serverEnvironment.saveWorkflowDefinition, {
    label: "workflow canvas save",
  });
  const start = useAtomCommand(serverEnvironment.startWorkflowRun, {
    label: "workflow canvas start",
  });
  const getHook = useAtomCommand(serverEnvironment.getWorkflowHook, {
    label: "workflow webhook address",
    reportFailure: false,
  });
  const navigate = useNavigate();
  const initialYokaiName = initialYokaiThreadId
    ? (choices.find((yokai) => yokai.threadId === initialYokaiThreadId)?.name ?? gt("Yokai step"))
    : "";
  const [initial] = useState(
    () =>
      (initialFile ? readCanvas(initialFile.source) : null) ??
      (initialTemplate ? workflowTemplate(initialTemplate, projects[0]?.id, randomUUID) : null) ??
      newCanvasWorkflow(
        initialYokaiThreadId
          ? { threadId: initialYokaiThreadId, name: initialYokaiName, stepId: randomUUID() }
          : undefined,
      ),
  );
  const [graph, setGraph] = useState<CanvasWorkflow>(initial);
  const [history, setHistory] = useState(() => canvasHistory.empty<CanvasWorkflow>());
  const savedGraph = useRef<CanvasWorkflow>(initial);
  const [file, setFile] = useState<string | null>(initialFile?.name ?? null);
  const [baseline, setBaseline] = useState<string | null>(initialFile?.source ?? null);
  const [selected, setSelected] = useState(
    initial.nodes.find((node) => node.kind === "agent")?.id ?? "start",
  );
  const [insertingAfter, setInsertingAfter] = useState<string | null>(null);
  const [connection, setConnection] = useState<{
    from: string;
    branch: WorkflowGraphEdge["branch"];
    point: { x: number; y: number } | null;
  } | null>(null);
  const [showSettings, setShowSettings] = useState(true);
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [draggingNode, setDraggingNode] = useState(false);
  const [zoom, setZoom] = useState(initialYokaiThreadId ? 0.75 : 0.9);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [nameMissing, setNameMissing] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const [hookPath, setHookPath] = useState<string | null>(null);
  const draftRevision = useRef(0);
  const canvasViewport = useRef<HTMLDivElement>(null);
  const canvasWorld = useRef<HTMLDivElement>(null);
  const portDrag = useRef<{
    from: string;
    branch: WorkflowGraphEdge["branch"];
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const fittedInitialFile = useRef(false);
  const pendingZoomScroll = useRef<{ left: number; top: number } | null>(null);
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const drag = useRef<{
    id: string;
    x: number;
    y: number;
    originalX: number;
    originalY: number;
    recorded: boolean;
  } | null>(null);
  const current = graph.nodes.find((node) => node.id === selected);
  const scheduleMode = canvasScheduleMode(graph);
  const weekdays = [
    { short: gt("Sun"), full: gt("Sunday") },
    { short: gt("Mon"), full: gt("Monday") },
    { short: gt("Tue"), full: gt("Tuesday") },
    { short: gt("Wed"), full: gt("Wednesday") },
    { short: gt("Thu"), full: gt("Thursday") },
    { short: gt("Fri"), full: gt("Friday") },
    { short: gt("Sat"), full: gt("Saturday") },
  ];
  const existing =
    file === null ? undefined : query.data?.files.find((candidate) => candidate.name === file);
  const changedElsewhere = baseline !== null && existing?.source !== baseline;

  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- Keep the viewport scroll position aligned with the committed canvas scale.
  useLayoutEffect(() => {
    const viewport = canvasViewport.current;
    if (!viewport || !pendingZoomScroll.current || zoom <= 0) return;
    viewport.scrollTo(pendingZoomScroll.current);
    pendingZoomScroll.current = null;
  }, [zoom]);

  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- Fit a saved workflow after the viewport has a measured size.
  useLayoutEffect(() => {
    if ((!initialFile && !initialTemplate) || fittedInitialFile.current || !canvasViewport.current)
      return;
    const viewport = canvasViewport.current;
    const view = fitCanvasView(
      initial.nodes,
      viewport.clientWidth,
      viewport.clientHeight,
      initial.edges,
    );
    const frame = requestAnimationFrame(() => {
      fittedInitialFile.current = true;
      if (view.zoom === zoom) viewport.scrollTo({ left: view.left, top: view.top });
      else {
        pendingZoomScroll.current = { left: view.left, top: view.top };
        setZoom(view.zoom);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [initial, initialFile, initialTemplate, zoom]);

  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- A non-passive DOM listener prevents browser zoom during canvas pinch gestures.
  useEffect(() => {
    const viewport = canvasViewport.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const nextZoom = Math.max(0.25, Math.min(1.5, zoom * Math.exp(-event.deltaY * 0.002)));
      if (nextZoom === zoom) return;
      const bounds = viewport.getBoundingClientRect();
      pendingZoomScroll.current = zoomCanvasAt(
        { left: viewport.scrollLeft, top: viewport.scrollTop },
        { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
        zoom,
        nextZoom,
      );
      setZoom(nextZoom);
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [zoom]);

  const zoomFromCenter = (nextZoom: number) => {
    const viewport = canvasViewport.current;
    if (viewport) {
      pendingZoomScroll.current = zoomCanvasAt(
        { left: viewport.scrollLeft, top: viewport.scrollTop },
        { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 },
        zoom,
        nextZoom,
      );
    }
    setZoom(nextZoom);
  };

  useBlocker({
    shouldBlockFn: async () =>
      dirty &&
      !(await (requestConfirmDialog(
        gt("Leave without saving? Your changes to this file are lost."),
        { variant: "destructive" },
      ) ?? Promise.resolve(false))),
    enableBeforeUnload: () => dirty,
  });

  const stepKinds = [
    {
      kind: "agent",
      label: gt("Agent step"),
      description: gt("An agent does a task in a new thread or a Yokai."),
      Icon: GhostIcon,
    },
    {
      kind: "approval",
      label: gt("Approval"),
      description: gt("Wait for you to approve before going on."),
      Icon: ShieldCheckIcon,
    },
    {
      kind: "parallel",
      label: gt("Parallel"),
      description: gt("Several agents work at the same time."),
      Icon: GitForkIcon,
    },
    {
      kind: "condition",
      label: gt("Condition"),
      description: gt("An agent answers yes or no to pick a path."),
      Icon: SplitIcon,
    },
  ] as const;
  const nodeTitle = (node: CanvasNode) =>
    node.kind === "start"
      ? gt("Start")
      : node.kind === "end"
        ? gt("Finish")
        : node.name || stepKinds.find((item) => item.kind === node.kind)!.label;
  const update = (next: CanvasWorkflow, record = true) => {
    if (record) setHistory((current) => canvasHistory.record(current, graph));
    draftRevision.current += 1;
    setGraph(next);
    setDirty(JSON.stringify(next) !== JSON.stringify(savedGraph.current));
    setMessage(null);
    setProblem(null);
    setHookPath(null);
  };
  const updateNode = (node: CanvasNode, record = true) =>
    update(
      { ...graph, nodes: graph.nodes.map((item) => (item.id === node.id ? node : item)) },
      record,
    );
  const connect = (from: string, to: string, branch: WorkflowGraphEdge["branch"]) => {
    const existing = graph.edges.find((edge) => edge.from === from && edge.branch === branch);
    setConnection(null);
    if (existing?.to === to) return;
    const next = reconnectCanvasOutput(graph, from, to, branch);
    if (next) {
      update(next);
      if (next.edges.some((edge) => edge.from === from && edge.branch === branch && edge.loop))
        setMessage(gt("Loop added. Adjust its repeat limit in Start settings."));
    } else setMessage(gt("That connection would create a loop or is not allowed."));
  };
  const travelHistory = (direction: "undo" | "redo") => {
    const result = canvasHistory[direction](history, graph);
    if (!result) return;
    setHistory(result.history);
    setGraph(result.value);
    setSelected((current) =>
      result.value.nodes.some((node) => node.id === current) ? current : "start",
    );
    setDirty(JSON.stringify(result.value) !== JSON.stringify(savedGraph.current));
    setMessage(null);
    setProblem(null);
    setHookPath(null);
    draftRevision.current += 1;
  };
  const loadHook = async (rotate: boolean) => {
    if (
      rotate &&
      !(await (requestConfirmDialog(
        gt("Replace this webhook path? The old address will stop working immediately."),
        { variant: "destructive" },
      ) ?? Promise.resolve(false)))
    )
      return;
    const revision = draftRevision.current;
    setBusy(true);
    const result = await getHook({
      environmentId,
      input: { workflow: graph.name.trim(), ...(rotate ? { rotate: true } : {}) },
    });
    setBusy(false);
    if (draftRevision.current !== revision) return;
    if (result._tag === "Success" && result.value) setHookPath(result.value.path);
    else setMessage(gt("Could not load the webhook address. Save the workflow and try again."));
  };
  const commitInsertion = (next: CanvasWorkflow, id: string) => {
    update(next);
    setSelected(id);
    const inserted = next.nodes.find((item) => item.id === id);
    const viewport = canvasViewport.current;
    if (inserted && viewport) {
      requestAnimationFrame(() => {
        if (!viewport.isConnected) return;
        if (next.nodes.length <= 3 || next.edges.some((edge) => edge.branch !== undefined)) {
          const view = fitCanvasView(
            next.nodes,
            viewport.clientWidth,
            viewport.clientHeight,
            next.edges,
          );
          if (view.zoom !== zoom) {
            pendingZoomScroll.current = { left: view.left, top: view.top };
            setZoom(view.zoom);
          } else {
            viewport.scrollTo({ left: view.left, top: view.top });
          }
          return;
        }
        const position = revealCanvasNode(inserted, zoom, {
          left: viewport.scrollLeft,
          top: viewport.scrollTop,
          width: viewport.clientWidth,
          height: viewport.clientHeight,
        });
        viewport.scrollTo({
          ...position,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
      });
    }
  };
  const branched = graph.edges.some((item) => item.branch !== undefined);
  // In a branched graph the toolbar inserts on the selected step's single way out.
  const slotAfter = (id: string) =>
    graph.edges.find(
      (edge) => !edge.loop && !edge.branch && (id === "end" ? edge.to === id : edge.from === id),
    );
  const canAdd = (
    kind: StepKind,
    after = selected,
    edge = branched ? slotAfter(after) : undefined,
  ) =>
    branched
      ? edge !== undefined && canInsertOnCanvasEdge(graph, edge, kind)
      : canInsertCanvasKind(graph, after, kind);
  const add = (kind: StepKind, after = selected, given?: WorkflowGraphEdge) => {
    const edge = given ?? (branched ? slotAfter(after) : undefined);
    if (!canAdd(kind, after, edge)) {
      setMessage(
        branched && !edge
          ? gt("Select a step with one next step, or use + on a connection.")
          : gt("A condition needs a previous agent reply."),
      );
      return;
    }
    const id = randomUUID();
    const x = 0;
    const y = 0;
    // Named after its kind, as its card reads, so an unnamed step does not block saving.
    const name = stepKinds.find((item) => item.kind === kind)!.label;
    const node: CanvasNode =
      kind === "agent"
        ? { ...defaultTarget, id, kind, x, y, name, brief: "" }
        : kind === "condition"
          ? {
              ...defaultTarget,
              id,
              kind,
              x,
              y,
              name,
              rule: "",
              yes: { ...defaultTarget, brief: "" },
              no: { ...defaultTarget, brief: "" },
            }
          : kind === "parallel"
            ? {
                id,
                kind,
                x,
                y,
                name,
                tasks: [
                  { ...defaultTarget, id: randomUUID(), brief: "" },
                  { ...defaultTarget, id: randomUUID(), brief: "" },
                ],
              }
            : { id, kind, x, y, name, question: "" };
    const next = edge
      ? insertCanvasNodeOnEdge(graph, edge, node)
      : insertCanvasNode(graph, after, node);
    if (!next) return;
    commitInsertion(next, id);
  };
  const remove = () => {
    if (!current || current.kind === "start" || current.kind === "end") return;
    const before = graph.edges.find((edge) => edge.to === current.id);
    const next = removeCanvasNode(graph, current.id);
    if (!before || !next) {
      setMessage(gt("A condition needs a previous agent reply."));
      return;
    }
    update(next);
    setSelected(before.from);
  };
  const open = async (name: string | null) => {
    if (
      dirty &&
      !(await (requestConfirmDialog(
        gt("Leave without saving? Your changes to this file are lost."),
        { variant: "destructive" },
      ) ?? Promise.resolve(false)))
    )
      return;
    const candidate = name === null ? null : query.data?.files.find((item) => item.name === name);
    const parsed = candidate ? readCanvas(candidate.source) : null;
    if (candidate && !parsed) return;
    const nextGraph = parsed ?? newCanvasWorkflow();
    setGraph(nextGraph);
    savedGraph.current = nextGraph;
    setHistory(canvasHistory.empty());
    setHookPath(null);
    const viewport = canvasViewport.current;
    if (viewport) {
      const view = fitCanvasView(
        nextGraph.nodes,
        viewport.clientWidth,
        viewport.clientHeight,
        nextGraph.edges,
      );
      const nextZoom = Math.max(view.zoom, 0.75);
      const start = nextGraph.nodes.find((node) => node.kind === "start");
      const position =
        nextZoom === view.zoom || !start
          ? { left: view.left, top: view.top }
          : revealCanvasNode(start, nextZoom, {
              left: 0,
              top: 0,
              width: viewport.clientWidth,
              height: viewport.clientHeight,
            });
      if (nextZoom === zoom) viewport.scrollTo(position);
      else {
        pendingZoomScroll.current = position;
        setZoom(nextZoom);
      }
    }
    setFile(candidate?.name ?? null);
    setBaseline(candidate?.source ?? null);
    setSelected("start");
    draftRevision.current += 1;
    setDirty(false);
    setMessage(null);
    setProblem(null);
  };
  /** Select a step, open its settings and scroll it into view, to show what it needs. */
  const reveal = (id: string) => {
    setSelected(id);
    setShowSettings(true);
    const node = graph.nodes.find((item) => item.id === id);
    const viewport = canvasViewport.current;
    if (!node || !viewport) return;
    viewport.scrollTo(
      revealCanvasNode(node, zoom, {
        left: viewport.scrollLeft,
        top: viewport.scrollTop,
        width: viewport.clientWidth,
        height: viewport.clientHeight,
      }),
    );
  };
  const saveNow = async () => {
    if (!connected || !canSave || busy || !query.data) return;
    if (!graph.name.trim()) {
      setNameMissing(true);
      nameInput.current?.focus();
      return;
    }
    const missing = missingCanvasYokai(graph, new Set(choices.map((yokai) => yokai.threadId!)));
    if (missing) {
      reveal(missing.id);
      setProblem(gt("This Yokai is no longer available. Choose another for this step."));
      return;
    }
    const incomplete = incompleteCanvasNode(graph);
    if (incomplete) {
      reveal(incomplete.id);
      const step = nodeTitle(incomplete);
      const gap = canvasNodeGap(graph, incomplete);
      setProblem(
        gap === "name"
          ? gt("Give this step a name in Step name, then save.")
          : gap === "target"
            ? gt("Choose where “{step}” runs, then save.", { step })
            : gap === "question"
              ? gt("Write the question for “{step}”, then save.", { step })
              : gap === "rule"
                ? gt("Write the decision rule for “{step}”, then save.", { step })
                : gap === "outcome"
                  ? gt("Give each outcome of “{step}” a task and where it runs, then save.", {
                      step,
                    })
                  : gt("Write the task for “{step}”, then save.", { step }),
      );
      return;
    }
    const savedRevision = draftRevision.current;
    let source: string;
    const namedGraph = nameNewSteps(
      graph,
      baseline === null ? null : readCanvas(baseline),
      (threadId) => choices.find((yokai) => yokai.threadId === threadId)?.name,
    );
    try {
      source = compileCanvas(namedGraph);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      setProblem(
        detail === "Choose a loop repeat limit between 1 and 1000."
          ? gt("Choose a loop repeat limit between 1 and 1000.")
          : detail === "Step names cannot end with an iteration number when a workflow has loops."
            ? gt("Step names cannot end with an iteration number when a workflow has loops.")
            : detail || gt("Could not save changes. Try again."),
      );
      return;
    }
    if (source === baseline) {
      savedGraph.current = graph;
      setDirty(false);
      setMessage(null);
      return;
    }
    const name =
      file ??
      `${graph.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")}.ts`;
    if (name === ".ts") {
      setNameMissing(true);
      nameInput.current?.focus();
      return;
    }
    if (file === null && query.data.files.some((candidate) => candidate.name === name)) {
      setProblem(
        gt("A workflow named “{name}” already exists. Give this one another name.", {
          name: graph.name.trim(),
        }),
      );
      nameInput.current?.focus();
      return;
    }
    if (changedElsewhere) {
      setProblem(
        gt("This workflow file changed or already exists. Open it from Definitions before saving."),
      );
      return;
    }
    setBusy(true);
    const result = await save({ environmentId, input: { name, source, expectedSource: baseline } });
    setBusy(false);
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) setProblem(String(squashAtomCommandFailure(result)));
      return;
    }
    if (!result.value.changed) {
      setProblem(
        result.value.problems.map((item) => item.message).join("\n") ||
          gt("Could not save changes. Try again."),
      );
      return;
    }
    setFile(name);
    onSaved?.(name);
    setBaseline(source);
    savedGraph.current = namedGraph;
    setHistory(canvasHistory.empty());
    setGraph((currentGraph) => ({
      ...currentGraph,
      nodes: currentGraph.nodes.map((node) => {
        const savedNode = namedGraph.nodes.find((candidate) => candidate.id === node.id);
        if (node.kind === "parallel" && savedNode?.kind === "parallel") {
          return {
            ...node,
            ...(savedNode.stepKey ? { stepKey: savedNode.stepKey } : {}),
            tasks: node.tasks.map((task) => {
              const saved = savedNode.tasks.find((item) => item.id === task.id);
              return saved?.stepKey ? { ...task, stepKey: saved.stepKey } : task;
            }),
          };
        }
        if (node.kind !== "agent" && node.kind !== "approval" && node.kind !== "condition")
          return node;
        return savedNode &&
          (savedNode.kind === "agent" ||
            savedNode.kind === "approval" ||
            savedNode.kind === "condition") &&
          savedNode.stepKey
          ? { ...node, stepKey: savedNode.stepKey }
          : node;
      }),
    }));
    setDirty(draftRevision.current !== savedRevision);
    setMessage(
      result.value.problems.length > 0
        ? result.value.problems.map((item) => item.message).join("\n")
        : null,
    );
  };
  const saveShortcut = useEffectEvent((event: KeyboardEvent) => {
    const mac = isMacPlatform(navigator.platform);
    if (event.key.toLowerCase() !== "s" || !(mac ? event.metaKey : event.ctrlKey)) return;
    event.preventDefault();
    void saveNow();
  });
  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- Cmd/Ctrl+S saves wherever focus is, including the canvas background.
  useEffect(() => {
    window.addEventListener("keydown", saveShortcut);
    return () => window.removeEventListener("keydown", saveShortcut);
  }, []);
  const runNow = async () => {
    if (!connected || !canRun || !file || dirty || changedElsewhere || busy) return;
    setBusy(true);
    const result = await start({
      environmentId,
      input: {
        workflow: graph.name.trim(),
        input: canvasRunInput(graph, new Date()),
        idempotencyKey: randomUUID(),
      },
    });
    setBusy(false);
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) setMessage(String(squashAtomCommandFailure(result)));
      return;
    }
    void navigate({ to: "/workflows", search: { env: environmentId, run: result.value.runId } });
  };
  const startDrag = (event: PointerEvent<HTMLDivElement>, node: CanvasNode) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.style.transitionProperty = "none";
    setDraggingNode(true);
    drag.current = {
      id: node.id,
      x: event.clientX,
      y: event.clientY,
      originalX: node.x,
      originalY: node.y,
      recorded: false,
    };
    setSelected(node.id);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const node = graph.nodes.find((item) => item.id === state.id);
    if (!node) return;
    const x = Math.max(16, state.originalX + (event.clientX - state.x) / zoom);
    const y = Math.max(16, state.originalY + (event.clientY - state.y) / zoom);
    if (x !== node.x || y !== node.y) {
      updateNode({ ...node, x, y }, !state.recorded);
      state.recorded = true;
    }
  };
  const loopEdges = graph.edges.filter((edge) => edge.loop);
  const width = Math.max(
    1100,
    ...graph.nodes.map((node) => node.x + (loopEdges.length ? 320 : 280)),
  );
  const height = Math.max(
    600,
    ...graph.nodes.map(
      (node) => node.y + (node.kind === "condition" || node.kind === "parallel" ? 240 : 180),
    ),
  );
  const loopBottom = Math.max(...graph.nodes.map((node) => node.y + 240)) + 100;
  const canvasHeight = loopEdges.length
    ? Math.max(height, loopBottom + (loopEdges.length - 1) * 48 + 70)
    : height;
  const stepKindItems = (after: string, edge: WorkflowGraphEdge | undefined, close: () => void) =>
    stepKinds.map(({ kind, label, description, Icon }) => (
      <button
        key={kind}
        type="button"
        disabled={!canAdd(kind, after, edge)}
        onClick={() => {
          close();
          add(kind, after, edge);
        }}
        className="flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-start hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md ${KIND_TONE[kind]}`}
        >
          <Icon className="size-3.5" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium">{label}</span>
          <span className="block text-xs text-muted-foreground">{description}</span>
        </span>
      </button>
    ));
  const files =
    query.data?.files.flatMap((candidate) => (readCanvas(candidate.source) ? [candidate] : [])) ??
    [];

  return (
    <div
      role={expanded ? "dialog" : undefined}
      aria-modal={expanded ? true : undefined}
      aria-label={expanded ? gt("Workflow") : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape" && connection) {
          event.preventDefault();
          event.stopPropagation();
          portDrag.current = null;
          setConnection(null);
          return;
        }
        if (!expanded || event.defaultPrevented) return;
        if (event.key === "Escape") {
          event.preventDefault();
          setExpanded(false);
          return;
        }
        if (event.key !== "Tab") return;
        const items = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            "button, input, select, textarea, a[href], [tabindex]",
          ),
        ].filter(
          (item) =>
            item.tabIndex >= 0 &&
            !item.matches(":disabled") &&
            !item.closest('[inert], [aria-hidden="true"]') &&
            item.getClientRects().length > 0,
        );
        const first = items[0];
        const last = items.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      className={
        expanded
          ? "fixed inset-0 z-[55] flex min-h-0 flex-col bg-background motion-safe:animate-step-in"
          : "relative flex min-h-0 flex-1 flex-col"
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 wco:pr-(--workspace-native-controls-inset)">
        {/* The workflows page lists saved workflows; a separate canvas window has only this. */}
        {initiallyExpanded ? (
          <select
            aria-label={gt("Workflow")}
            disabled={busy}
            value={file ?? ""}
            onChange={(event) => void open(event.target.value || null)}
            className="h-8 max-w-52 rounded-md border bg-background px-2 text-sm"
          >
            <option value="">{gt("New workflow")}</option>
            {files.map((candidate) => (
              <option key={candidate.name} value={candidate.name}>
                {readCanvas(candidate.source)?.name}
              </option>
            ))}
          </select>
        ) : null}
        <Input
          ref={nameInput}
          size="sm"
          className="w-56 max-w-full"
          aria-label={gt("Workflow name")}
          aria-invalid={nameMissing || undefined}
          aria-describedby={nameMissing ? "workflow-name-error" : undefined}
          placeholder={gt("Name this workflow")}
          value={graph.name}
          onChange={(event) => {
            setNameMissing(false);
            update({ ...graph, name: event.target.value });
          }}
        />
        <div className="flex items-center gap-1">
          <TipButton
            label={gt("Undo")}
            disabled={busy || history.past.length === 0}
            onClick={() => travelHistory("undo")}
          >
            <Undo2Icon />
          </TipButton>
          <TipButton
            label={gt("Redo")}
            disabled={busy || history.future.length === 0}
            onClick={() => travelHistory("redo")}
          >
            <Redo2Icon />
          </TipButton>
        </div>
        <div className="flex-1" />
        <span role="status" className="text-xs text-muted-foreground">
          {!canSave
            ? gt("Read-only")
            : !query.data
              ? query.error
                ? gt("Could not load workflows")
                : gt("Loading…")
              : dirty
                ? gt("Unsaved changes")
                : file !== null
                  ? gt("Saved")
                  : null}
        </span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="sm"
                variant={file === null || dirty ? "default" : "outline"}
                disabled={
                  !connected || !canSave || busy || !query.data || (file !== null && !dirty)
                }
                onClick={() => void saveNow()}
              />
            }
          >
            <SaveIcon />
            <T>Save</T>
          </TooltipTrigger>
          <TooltipPopup>
            <span className="flex items-center gap-2">
              {gt("Save")}
              <Kbd>{isMacPlatform(navigator.platform) ? "⌘S" : "Ctrl+S"}</Kbd>
            </span>
          </TooltipPopup>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="sm"
                variant={file !== null && !dirty ? "default" : "outline"}
                disabled={!connected || !canRun || busy || !file || dirty || changedElsewhere}
                onClick={() => void runNow()}
              />
            }
          >
            <CirclePlayIcon />
            <T>Run</T>
          </TooltipTrigger>
          <TooltipPopup>
            {file && !dirty ? gt("Run this workflow now") : gt("Save the workflow to run it")}
          </TooltipPopup>
        </Tooltip>
        {!initiallyExpanded && window.desktopBridge?.openWorkflowWindow ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={gt("Open in new window")}
                  disabled={busy || dirty}
                  onClick={() =>
                    void openCanvasWindow(
                      {
                        environmentId,
                        ...(file ? { file } : {}),
                      },
                      gt("Could not open the workflow window"),
                    )
                  }
                />
              }
            >
              <ExternalLinkIcon />
            </TooltipTrigger>
            <TooltipPopup>
              <T>Open in new window</T>
            </TooltipPopup>
          </Tooltip>
        ) : null}
        <TipButton
          size="icon-sm"
          label={showSettings ? gt("Hide settings") : gt("Show settings")}
          aria-expanded={showSettings}
          aria-controls="workflow-step-settings"
          onClick={() => setShowSettings((visible) => !visible)}
        >
          <PanelRightIcon />
        </TipButton>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={expanded ? gt("Exit expanded canvas") : gt("Expand canvas")}
                aria-pressed={expanded}
                onClick={() => setExpanded((value) => !value)}
              />
            }
          >
            {expanded ? <Minimize2Icon /> : <Maximize2Icon />}
          </TooltipTrigger>
          <TooltipPopup>{expanded ? gt("Exit expanded canvas") : gt("Expand canvas")}</TooltipPopup>
        </Tooltip>
      </div>
      {!connected ? (
        <p role="status" className="border-b px-4 py-2 text-sm text-muted-foreground">
          <T>Environment disconnected. Your draft is preserved.</T>
        </p>
      ) : null}
      {nameMissing ? (
        <p
          id="workflow-name-error"
          role="alert"
          className="border-b px-4 py-2 text-sm text-destructive-foreground"
        >
          <T>Name the workflow to save it.</T>
        </p>
      ) : problem ? (
        <p role="alert" className="border-b px-4 py-2 text-sm text-destructive-foreground">
          {problem}
        </p>
      ) : message ? (
        <p role="status" className="border-b px-4 py-2 text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
      {connection ? (
        <p
          role="status"
          className="pointer-events-none absolute bottom-16 left-1/2 z-[60] -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
        >
          <T>Choose a step to connect, or press Escape to cancel.</T>
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1">
          <div
            ref={canvasViewport}
            className="h-full min-h-0 min-w-0 cursor-grab overflow-auto bg-muted/35 [scrollbar-width:none] active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
            onKeyDown={(event) => {
              if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
              const target = event.target as HTMLElement;
              if (target.closest("input, textarea, select, [contenteditable='true']")) return;
              event.preventDefault();
              if (!busy) travelHistory(event.shiftKey ? "redo" : "undo");
            }}
            onPointerDown={(event) => {
              if (
                event.button !== 0 ||
                (event.target as Element).closest("[data-canvas-node], [data-canvas-control]")
              )
                return;
              const viewport = event.currentTarget;
              pan.current = {
                x: event.clientX,
                y: event.clientY,
                left: viewport.scrollLeft,
                top: viewport.scrollTop,
              };
              viewport.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!pan.current) return;
              event.currentTarget.scrollTo({
                left: pan.current.left + pan.current.x - event.clientX,
                top: pan.current.top + pan.current.y - event.clientY,
              });
            }}
            onPointerUp={() => {
              pan.current = null;
            }}
            onPointerCancel={() => {
              pan.current = null;
            }}
            style={{
              backgroundImage: "radial-gradient(currentColor 0.8px, transparent 0.8px)",
              backgroundSize: "24px 24px",
              color: "var(--border)",
            }}
          >
            <div
              className="relative"
              style={{
                width: `calc(${width * zoom}px + 50%)`,
                height: `calc(${canvasHeight * zoom}px + 50%)`,
              }}
            >
              <div
                ref={canvasWorld}
                className="absolute origin-top-left"
                style={{ width, height: canvasHeight, transform: `scale(${zoom})` }}
              >
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  width={width}
                  height={canvasHeight}
                >
                  {graph.edges.map((edge) => {
                    const from = graph.nodes.find((node) => node.id === edge.from);
                    const to = graph.nodes.find((node) => node.id === edge.to);
                    if (!from || !to) return null;
                    const loopTrack = loopBottom + loopEdges.indexOf(edge) * 48;
                    const x1 = from.x + 220,
                      y1 = from.y + (edge.branch === "yes" ? 118 : edge.branch === "no" ? 150 : 70),
                      x2 = to.x,
                      y2 = to.y + 70;
                    const active = edge.from === selected || edge.to === selected;
                    return (
                      <path
                        key={`${edge.from}:${edge.to}:${edge.branch ?? ""}`}
                        style={
                          {
                            d: edge.loop
                              ? `path("M ${x1} ${y1} C ${x1 + 70} ${y1}, ${x1 + 70} ${loopTrack}, ${x1} ${loopTrack} L ${x2} ${loopTrack} C ${Math.max(8, x2 - 70)} ${loopTrack}, ${Math.max(8, x2 - 70)} ${y2}, ${x2} ${y2}")`
                              : `path("M ${x1} ${y1} C ${x1 + 55} ${y1}, ${x2 - 55} ${y2}, ${x2} ${y2}")`,
                          } as CSSProperties
                        }
                        className={
                          draggingNode
                            ? ""
                            : "transition-[d,stroke,opacity] duration-200 ease-out motion-reduce:transition-none"
                        }
                        fill="none"
                        stroke={active ? "var(--primary)" : "var(--muted-foreground)"}
                        strokeOpacity={active ? 0.75 : 0.55}
                        strokeWidth="2"
                        strokeDasharray={active ? undefined : "5 5"}
                        strokeLinecap="round"
                      />
                    );
                  })}
                  {connection?.point
                    ? (() => {
                        const source = graph.nodes.find((node) => node.id === connection.from);
                        if (!source) return null;
                        const x1 = source.x + 220;
                        const y1 =
                          source.y +
                          (connection.branch === "yes"
                            ? 118
                            : connection.branch === "no"
                              ? 150
                              : 70);
                        return (
                          <path
                            d={`M ${x1} ${y1} C ${x1 + 55} ${y1}, ${connection.point.x - 55} ${connection.point.y}, ${connection.point.x} ${connection.point.y}`}
                            fill="none"
                            stroke="var(--primary)"
                            strokeWidth="2"
                            strokeDasharray="5 5"
                            strokeLinecap="round"
                          />
                        );
                      })()
                    : null}
                </svg>
                {graph.edges.map((edge) => {
                  if (edge.loop) return null;
                  const from = graph.nodes.find((node) => node.id === edge.from);
                  const to = graph.nodes.find((node) => node.id === edge.to);
                  if (!from || !to) return null;
                  const edgeKey = JSON.stringify([edge.from, edge.to, edge.branch ?? null]);
                  const y1 =
                    from.y + (edge.branch === "yes" ? 118 : edge.branch === "no" ? 150 : 70);
                  return (
                    <div
                      key={`insert:${edgeKey}`}
                      data-canvas-control=""
                      className={`absolute z-10 ${draggingNode ? "" : "transition-[left,top] duration-200 ease-out motion-reduce:transition-none"}`}
                      style={{
                        left: (from.x + 220 + to.x) / 2 - 12,
                        top: (y1 + to.y + 70) / 2 - 12,
                        transform: `scale(${Math.min(2, Math.max(1, 1 / zoom))})`,
                      }}
                    >
                      <Popover
                        open={insertingAfter === edgeKey}
                        onOpenChange={(open) => setInsertingAfter(open ? edgeKey : null)}
                      >
                        <PopoverTrigger
                          render={
                            <Button
                              size="icon-xs"
                              variant="outline"
                              aria-label={
                                edge.branch
                                  ? `${gt("Add step")} · ${edge.branch === "yes" ? gt("If yes") : gt("If no")}`
                                  : gt("Add step")
                              }
                            />
                          }
                        >
                          <PlusIcon />
                        </PopoverTrigger>
                        <PopoverPopup
                          width="sm"
                          padding="compact"
                          onPointerDown={(event) => event.stopPropagation()}
                        >
                          <div className="flex flex-col gap-1">
                            {stepKindItems(edge.from, branched ? edge : undefined, () =>
                              setInsertingAfter(null),
                            )}
                            {graph.edges.some((item) => item.branch !== undefined) &&
                            current &&
                            current.kind !== "start" &&
                            current.kind !== "end" ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={
                                  insertingAfter !== edgeKey ||
                                  !moveCanvasNodeToEdge(graph, current.id, edge)
                                }
                                onClick={() => {
                                  const next = moveCanvasNodeToEdge(graph, current.id, edge);
                                  setInsertingAfter(null);
                                  if (next) commitInsertion(next, current.id);
                                }}
                              >
                                <span className="flex w-full items-center gap-2">
                                  <ArrowRightIcon className="size-4 shrink-0" />
                                  <T>Move selected step here</T>
                                </span>
                              </Button>
                            ) : null}
                          </div>
                        </PopoverPopup>
                      </Popover>
                    </div>
                  );
                })}
                {graph.nodes.map((node) => {
                  const Icon =
                    node.kind === "agent"
                      ? GhostIcon
                      : node.kind === "condition"
                        ? SplitIcon
                        : node.kind === "parallel"
                          ? GitForkIcon
                          : node.kind === "approval"
                            ? ShieldCheckIcon
                            : node.kind === "start"
                              ? CirclePlayIcon
                              : CheckCircle2Icon;
                  const title = nodeTitle(node);
                  const outputBranches: ReadonlyArray<WorkflowGraphEdge["branch"]> =
                    node.kind === "condition" &&
                    graph.edges.some((edge) => edge.from === node.id && edge.branch)
                      ? ["yes", "no"]
                      : [undefined];
                  return (
                    <div
                      key={node.id}
                      role="group"
                      aria-label={title}
                      tabIndex={0}
                      data-canvas-node=""
                      onClick={() => setSelected(node.id)}
                      onFocus={(event) => {
                        if (event.target === event.currentTarget) setSelected(node.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Delete" || event.key === "Backspace") {
                          event.preventDefault();
                          remove();
                          return;
                        }
                        const delta = event.shiftKey ? 40 : 10;
                        const direction = {
                          ArrowLeft: [-delta, 0],
                          ArrowRight: [delta, 0],
                          ArrowUp: [0, -delta],
                          ArrowDown: [0, delta],
                        }[event.key];
                        if (!direction) return;
                        event.preventDefault();
                        updateNode({
                          ...node,
                          x: Math.max(16, node.x + direction[0]!),
                          y: Math.max(16, node.y + direction[1]!),
                        });
                      }}
                      onPointerDown={(event) => startDrag(event, node)}
                      onPointerMove={move}
                      onPointerUp={(event) => {
                        drag.current = null;
                        setDraggingNode(false);
                        event.currentTarget.style.removeProperty("transition-property");
                      }}
                      onPointerCancel={(event) => {
                        drag.current = null;
                        setDraggingNode(false);
                        event.currentTarget.style.removeProperty("transition-property");
                      }}
                      onLostPointerCapture={(event) => {
                        drag.current = null;
                        setDraggingNode(false);
                        event.currentTarget.style.removeProperty("transition-property");
                      }}
                      className="group/node absolute flex w-[220px] touch-none flex-col gap-1.5 rounded-xl text-start text-foreground transition-[left,top] duration-200 ease-out focus-visible:outline-none motion-safe:animate-step-in motion-reduce:transition-none"
                      style={{ left: node.x, top: node.y }}
                    >
                      <span className="flex min-w-0 items-center gap-1.5 px-1 text-xs font-semibold text-muted-foreground">
                        <span
                          className={`flex size-5 shrink-0 items-center justify-center rounded-md ${KIND_TONE[node.kind]}`}
                        >
                          <Icon className="size-3" />
                        </span>
                        <span className="truncate">{title}</span>
                      </span>
                      <span
                        className={`relative flex min-h-[88px] w-full flex-col gap-2 rounded-2xl border bg-card p-2 shadow-sm transition-[border-color,box-shadow,background-color] duration-200 group-hover/node:border-foreground/25 group-hover/node:shadow-lg group-focus-visible/node:ring-2 group-focus-visible/node:ring-inset group-focus-visible/node:ring-ring motion-reduce:transition-none ${selected === node.id ? "border-primary/60 shadow-md ring-2 ring-primary/15" : "border-border/70"}`}
                      >
                        {node.kind !== "start" ? (
                          <button
                            type="button"
                            data-canvas-input={node.id}
                            data-canvas-control=""
                            aria-label={gt("Connect to {name}", { name: title })}
                            className="group/port absolute z-20 -left-3 top-[35px] flex size-6 cursor-crosshair items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"
                            style={{ transform: `scale(${Math.max(1, 1 / zoom)})` }}
                            onPointerDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.stopPropagation();
                              if (connection) connect(connection.from, node.id, connection.branch);
                              else setSelected(node.id);
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className={`size-3 rounded-full border-2 border-background transition-transform duration-150 group-hover/port:scale-125 motion-reduce:transition-none ${connection ? "bg-primary" : "bg-muted-foreground/50"}`}
                            />
                          </button>
                        ) : null}
                        {node.kind !== "end"
                          ? outputBranches.map((branch) => {
                              const label = `${gt("Connect from {name}", { name: title })}${branch ? ` · ${branch === "yes" ? gt("If yes") : gt("If no")}` : ""}`;
                              return (
                                <button
                                  key={branch ?? "out"}
                                  type="button"
                                  data-canvas-control=""
                                  aria-label={label}
                                  className={`group/port absolute z-20 -right-3 flex size-6 cursor-crosshair items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring ${branch === "yes" ? "top-[84px]" : branch === "no" ? "top-[116px]" : "top-[35px]"}`}
                                  style={{ transform: `scale(${Math.max(1, 1 / zoom)})` }}
                                  onPointerDown={(event) => {
                                    if (event.button !== 0) return;
                                    event.stopPropagation();
                                    event.currentTarget.setPointerCapture(event.pointerId);
                                    portDrag.current = {
                                      from: node.id,
                                      branch,
                                      x: event.clientX,
                                      y: event.clientY,
                                      moved: false,
                                    };
                                    setSelected(node.id);
                                    setConnection({ from: node.id, branch, point: null });
                                  }}
                                  onPointerMove={(event) => {
                                    const state = portDrag.current;
                                    const world = canvasWorld.current;
                                    if (!state || !world) return;
                                    if (
                                      Math.hypot(event.clientX - state.x, event.clientY - state.y) >
                                      4
                                    )
                                      state.moved = true;
                                    if (!state.moved) return;
                                    const bounds = world.getBoundingClientRect();
                                    setConnection({
                                      from: state.from,
                                      branch: state.branch,
                                      point: {
                                        x: (event.clientX - bounds.left) / zoom,
                                        y: (event.clientY - bounds.top) / zoom,
                                      },
                                    });
                                  }}
                                  onPointerUp={(event) => {
                                    event.stopPropagation();
                                    const state = portDrag.current;
                                    portDrag.current = null;
                                    if (!state) return;
                                    const target = document
                                      .elementFromPoint(event.clientX, event.clientY)
                                      ?.closest("[data-canvas-input]")
                                      ?.getAttribute("data-canvas-input");
                                    if (target) connect(state.from, target, state.branch);
                                    else if (state.moved) setConnection(null);
                                  }}
                                  onPointerCancel={() => {
                                    portDrag.current = null;
                                    setConnection(null);
                                  }}
                                  onLostPointerCapture={() => {
                                    if (portDrag.current) {
                                      portDrag.current = null;
                                      setConnection(null);
                                    }
                                  }}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    if (event.detail === 0) {
                                      setSelected(node.id);
                                      setConnection({ from: node.id, branch, point: null });
                                    }
                                  }}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`size-3 rounded-full border-2 border-background transition-transform duration-150 group-hover/port:scale-125 motion-reduce:transition-none ${connection?.from === node.id && connection.branch === branch ? "bg-primary" : "bg-muted-foreground/50"}`}
                                  />
                                </button>
                              );
                            })
                          : null}
                        <span className="flex min-h-[70px] min-w-0 flex-1 flex-col justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2.5">
                          {node.kind === "agent" ||
                          node.kind === "approval" ||
                          node.kind === "condition" ? (
                            <textarea
                              aria-label={
                                node.kind === "agent"
                                  ? gt("Task")
                                  : node.kind === "approval"
                                    ? gt("Question")
                                    : gt("Decision rule")
                              }
                              value={
                                node.kind === "agent"
                                  ? node.brief
                                  : node.kind === "approval"
                                    ? node.question
                                    : node.rule
                              }
                              placeholder={
                                node.kind === "agent"
                                  ? gt("Task")
                                  : node.kind === "approval"
                                    ? gt("Question")
                                    : gt("Decision rule")
                              }
                              rows={2}
                              className="w-full resize-none rounded-sm border-0 bg-transparent p-0 text-xs leading-relaxed [scrollbar-width:none] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                              onPointerDown={(event) => event.stopPropagation()}
                              onFocus={() => setSelected(node.id)}
                              onChange={(event) => {
                                const value = event.currentTarget.value;
                                updateNode(
                                  node.kind === "agent"
                                    ? { ...node, brief: value }
                                    : node.kind === "approval"
                                      ? { ...node, question: value }
                                      : { ...node, rule: value },
                                );
                              }}
                            />
                          ) : node.kind === "parallel" ? (
                            <span className="flex min-w-0 flex-col gap-2">
                              {node.tasks.slice(0, 3).map((task) => (
                                <span key={task.id} className="flex min-w-0 items-start gap-2">
                                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-background text-primary shadow-sm">
                                    {task.project === undefined ? (
                                      <GhostIcon className="size-3" />
                                    ) : (
                                      <FolderIcon className="size-3" />
                                    )}
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block truncate text-xs font-medium text-foreground">
                                      {task.label || targetName(task)}
                                    </span>
                                    {task.brief ? (
                                      <span className="block truncate text-xs text-muted-foreground">
                                        {task.brief}
                                      </span>
                                    ) : null}
                                  </span>
                                </span>
                              ))}
                              {node.tasks.length > 3 ? (
                                <span className="text-xs text-muted-foreground">
                                  +{node.tasks.length - 3}
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="line-clamp-2 text-xs leading-relaxed text-foreground/85">
                              {node.kind === "start"
                                ? scheduleMode === "daily"
                                  ? gt("At a specific time")
                                  : scheduleMode === "interval"
                                    ? gt("At an interval")
                                    : scheduleMode === "webhook"
                                      ? gt("When a webhook arrives")
                                      : gt("Manually")
                                : gt("Workflow complete")}
                            </span>
                          )}
                          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                            {(node.kind === "agent" || node.kind === "condition") &&
                            node.project !== undefined ? (
                              <FolderIcon className="size-3 shrink-0" />
                            ) : (
                              <Icon className="size-3 shrink-0" />
                            )}
                            {node.kind === "agent" || node.kind === "condition" ? (
                              <CanvasTargetSelect
                                ariaLabel={node.kind === "agent" ? gt("Runs in") : gt("Decided by")}
                                target={node}
                                choices={targets}
                                inline
                                onFocus={() => setSelected(node.id)}
                                onChange={(target) => updateNode(withCanvasTarget(node, target))}
                              />
                            ) : (
                              <span className="truncate">
                                {node.kind === "start"
                                  ? scheduleMode === "daily" || scheduleMode === "interval"
                                    ? [
                                        graph.schedule,
                                        ...(scheduleMode === "daily"
                                          ? (graph.weekdays ?? [])
                                              .toSorted((a, b) => a - b)
                                              .map((day) => weekdays[day]?.short)
                                              .filter(Boolean)
                                          : []),
                                      ].join(" · ")
                                    : gt("Start")
                                  : node.kind === "end"
                                    ? gt("Finish")
                                    : node.kind === "parallel"
                                      ? gt("Work together")
                                      : gt("Wait for a decision")}
                              </span>
                            )}
                          </span>
                        </span>
                        {node.kind === "condition" ? (
                          <span className="space-y-1.5">
                            {(["yes", "no"] as const).map((branch) => {
                              const connected = graph.edges.find(
                                (edge) => edge.from === node.id && edge.branch === branch,
                              );
                              const target = graph.nodes.find((item) => item.id === connected?.to);
                              const next = target ? nodeTitle(target) : gt("Finish");
                              return (
                                <span
                                  key={branch}
                                  className="flex min-w-0 items-start gap-2 rounded-lg bg-muted/60 px-2 py-1.5 text-xs"
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`mt-1 size-1.5 shrink-0 rounded-full ${branch === "yes" ? "bg-success" : "bg-warning"}`}
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="flex min-w-0 items-center gap-1.5">
                                      <span className="shrink-0 font-medium text-foreground">
                                        {branch === "yes" ? gt("If yes") : gt("If no")}
                                      </span>
                                      <span aria-hidden="true" className="text-muted-foreground">
                                        →
                                      </span>
                                      <span className="truncate text-muted-foreground">
                                        {connected ? next : targetName(node[branch])}
                                      </span>
                                    </span>
                                    {!connected && node[branch].brief ? (
                                      <span className="mt-1 block truncate text-muted-foreground">
                                        {node[branch].brief}
                                      </span>
                                    ) : null}
                                  </span>
                                </span>
                              );
                            })}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="pointer-events-none absolute bottom-3 end-3 start-48 flex justify-center">
            <Popover
              open={insertingAfter === "toolbar"}
              onOpenChange={(open) => setInsertingAfter(open ? "toolbar" : null)}
            >
              <PopoverTrigger
                render={
                  <Button
                    className="pointer-events-auto"
                    disabled={!stepKinds.some(({ kind }) => canAdd(kind))}
                  />
                }
              >
                <PlusIcon />
                <T>Add step</T>
              </PopoverTrigger>
              <PopoverPopup side="top" width="sm" padding="compact">
                {current ? (
                  <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">
                    {current.kind === "end"
                      ? gt("Adds before Finish")
                      : gt("Adds after {name}", { name: nodeTitle(current) })}
                  </p>
                ) : null}
                <div className="flex flex-col gap-0.5">
                  {stepKindItems(selected, undefined, () => setInsertingAfter(null))}
                </div>
              </PopoverPopup>
            </Popover>
          </div>
          <div className="absolute bottom-3 start-3 flex items-center gap-1 rounded-xl border border-border/70 bg-background/90 p-1 shadow-lg backdrop-blur-md [&_button]:transition-transform [&_button:active]:scale-95 motion-reduce:[&_button]:transition-none">
            <TipButton
              label={gt("Zoom out")}
              disabled={zoom <= 0.25}
              onClick={() => zoomFromCenter(Math.max(0.25, Math.round((zoom - 0.1) * 100) / 100))}
            >
              <ZoomOutIcon />
            </TipButton>
            <span className="w-10 text-center text-xs tabular-nums text-muted-foreground">
              {Math.round(zoom * 100)}%
            </span>
            <TipButton
              label={gt("Zoom in")}
              disabled={zoom >= 1.5}
              onClick={() => zoomFromCenter(Math.min(1.5, Math.round((zoom + 0.1) * 100) / 100))}
            >
              <ZoomInIcon />
            </TipButton>
            <TipButton
              label={gt("Fit to screen")}
              onClick={() => {
                const viewport = canvasViewport.current;
                if (!viewport) return;
                const view = fitCanvasView(
                  graph.nodes,
                  viewport.clientWidth,
                  viewport.clientHeight,
                  graph.edges,
                );
                if (view.zoom === zoom) viewport.scrollTo({ left: view.left, top: view.top });
                else {
                  pendingZoomScroll.current = { left: view.left, top: view.top };
                  setZoom(view.zoom);
                }
              }}
            >
              <MaximizeIcon />
            </TipButton>
            <TipButton
              label={gt("Arrange steps")}
              disabled={!tidyCanvas(graph)}
              onClick={() => {
                const next = tidyCanvas(graph);
                const viewport = canvasViewport.current;
                if (!next) return;
                update(next);
                if (!viewport) return;
                const view = fitCanvasView(
                  next.nodes,
                  viewport.clientWidth,
                  viewport.clientHeight,
                  next.edges,
                );
                if (view.zoom === zoom) viewport.scrollTo({ left: view.left, top: view.top });
                else {
                  pendingZoomScroll.current = { left: view.left, top: view.top };
                  setZoom(view.zoom);
                }
              }}
            >
              <LayoutGridIcon />
            </TipButton>
          </div>
        </div>
        {showSettings ? (
          <aside
            id="workflow-step-settings"
            aria-labelledby="workflow-settings-title"
            className="w-full shrink-0 overflow-auto border-t bg-card/50 p-4 motion-safe:animate-step-in md:w-80 md:border-s md:border-t-0"
          >
            <h2 id="workflow-settings-title" className="mb-1 text-sm font-semibold">
              {current?.kind === "start"
                ? gt("Workflow settings")
                : current
                  ? nodeTitle(current)
                  : gt("Settings")}
            </h2>
            <p className="mb-5 text-xs text-muted-foreground">
              {current?.kind === "start"
                ? gt("When it runs and how steps share results.")
                : current?.kind === "end"
                  ? gt("Where the workflow ends.")
                  : (stepKinds.find((item) => item.kind === current?.kind)?.description ?? null)}
            </p>
            {current && current.kind !== "start" && current.kind !== "end" ? (
              <div className="mb-4 flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!moveCanvasNode(graph, current.id, "earlier")}
                  onClick={() => {
                    const next = moveCanvasNode(graph, current.id, "earlier");
                    if (next) update(next);
                  }}
                >
                  <ArrowLeftIcon />
                  <T>Move earlier</T>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!moveCanvasNode(graph, current.id, "later")}
                  onClick={() => {
                    const next = moveCanvasNode(graph, current.id, "later");
                    if (next) update(next);
                  }}
                >
                  <ArrowRightIcon />
                  <T>Move later</T>
                </Button>
                <TipButton
                  size="icon-sm"
                  label={gt("Duplicate")}
                  disabled={!canInsertCanvasKind(graph, current.id, current.kind)}
                  onClick={() => {
                    const next = duplicateCanvasNode(graph, current.id, randomUUID);
                    const copy = next?.nodes.find(
                      (node) => !graph.nodes.some((item) => item.id === node.id),
                    );
                    if (next && copy) commitInsertion(next, copy.id);
                  }}
                >
                  <CopyPlusIcon />
                </TipButton>
              </div>
            ) : null}
            {current?.kind === "start" ? (
              <div className="space-y-4">
                <div className="space-y-1 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="workflow-library-access">
                      <T>Library access</T>
                    </label>
                    <LibraryAccessSelect
                      id="workflow-library-access"
                      value={graph.libraryAccess ?? DEFAULT_LIBRARY_ACCESS}
                      onValueChange={(libraryAccess) => update({ ...graph, libraryAccess })}
                    />
                  </div>
                  <span className="block text-xs text-muted-foreground">
                    <T>Which library files and rules this workflow's agents can read and cite.</T>
                  </span>
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={graph.passResults === true}
                    onChange={(event) => update({ ...graph, passResults: event.target.checked })}
                    className="mt-1"
                  />
                  <span>
                    <T>Pass each reply to the next step</T>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={graph.oneThread === true}
                    onChange={(event) => update({ ...graph, oneThread: event.target.checked })}
                    className="mt-1"
                  />
                  <span className="space-y-1">
                    <span className="block">
                      <T>Steps share one conversation</T>
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      <T>
                        Later steps in a project continue the conversation the first one starts, so
                        they see the earlier work. Yokai steps and parallel work keep their own.
                      </T>
                    </span>
                  </span>
                </label>
                {graph.edges.some((edge) => edge.loop) ? (
                  <label className="block space-y-2 text-sm">
                    <span>
                      <T>Maximum loop repeats</T>
                    </span>
                    <Input
                      type="number"
                      min={1}
                      max={1000}
                      value={graph.loopLimit ?? 20}
                      onChange={(event) =>
                        update({ ...graph, loopLimit: Number(event.target.value) })
                      }
                    />
                    <span className="block text-xs text-muted-foreground">
                      <T>Each loop stops after this many repeats.</T>
                    </span>
                  </label>
                ) : null}
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Start workflow</T>
                  </span>
                  <select
                    value={scheduleMode}
                    onChange={(event) => {
                      const mode = event.target.value as
                        | "manual"
                        | "interval"
                        | "daily"
                        | "webhook";
                      update({
                        ...graph,
                        scheduleMode: mode,
                        schedule: mode === "daily" ? "09:00" : mode === "interval" ? "1 day" : "",
                        weekdays: [],
                      });
                    }}
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  >
                    <option value="manual">{gt("Manually")}</option>
                    <option value="interval">{gt("At an interval")}</option>
                    <option value="daily">{gt("At a specific time")}</option>
                    <option value="webhook">{gt("When a webhook arrives")}</option>
                  </select>
                </label>
                {scheduleMode === "webhook" ? (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      <T>
                        The request body is passed to the first agent step. The address contains a
                        secret; share it only with the sender.
                      </T>
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!file || dirty || changedElsewhere || busy || !canRevealHook}
                      onClick={() => {
                        if (hookPath !== null) {
                          setHookPath(null);
                          return;
                        }
                        void loadHook(false);
                      }}
                    >
                      {hookPath === null ? <T>Reveal webhook path</T> : <T>Hide webhook path</T>}
                    </Button>
                    {hookPath !== null ? (
                      <>
                        <Input
                          readOnly
                          aria-label={gt("Webhook path")}
                          value={hookPath}
                          onFocus={(event) => event.currentTarget.select()}
                        />
                        <p className="text-xs text-muted-foreground">
                          <T>Add this environment's address before the path.</T>
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={dirty || changedElsewhere || busy || !canRevealHook}
                          onClick={() => void loadHook(true)}
                        >
                          <T>Replace webhook path</T>
                        </Button>
                      </>
                    ) : null}
                    {!file || dirty ? (
                      <p className="text-xs text-muted-foreground">
                        <T>Save the workflow to create its webhook.</T>
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {scheduleMode === "interval" ? (
                  <label className="block space-y-2 text-sm">
                    <span>
                      <T>Repeat every</T>
                    </span>
                    <Input
                      value={graph.schedule}
                      placeholder={gt("For example, 1 day")}
                      onChange={(event) => update({ ...graph, schedule: event.target.value })}
                    />
                  </label>
                ) : null}
                {scheduleMode === "daily" ? (
                  <>
                    <label className="block space-y-2 text-sm">
                      <span>
                        <T>Time</T>
                      </span>
                      <Input
                        type="time"
                        value={graph.schedule}
                        onChange={(event) => update({ ...graph, schedule: event.target.value })}
                      />
                    </label>
                    <div className="space-y-2">
                      <span className="text-sm">
                        <T>Days</T>
                      </span>
                      <div className="grid grid-cols-7 gap-1">
                        {weekdays.map((day, index) => {
                          const selected = (graph.weekdays ?? []).includes(index);
                          return (
                            <button
                              key={day.full}
                              type="button"
                              aria-label={day.full}
                              aria-pressed={selected}
                              className={`rounded-md border px-0.5 py-1.5 text-xs transition-colors duration-150 motion-reduce:transition-none ${selected ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-accent"}`}
                              onClick={() =>
                                update({
                                  ...graph,
                                  weekdays: selected
                                    ? (graph.weekdays ?? []).filter((value) => value !== index)
                                    : [...(graph.weekdays ?? []), index],
                                })
                              }
                            >
                              {day.short}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        <T>
                          Choose days, or leave all unselected for every day. Times use the
                          environment's clock.
                        </T>
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
            {current?.kind === "end" ? (
              <p className="text-sm text-muted-foreground">
                <T>The workflow finishes after the previous step completes.</T>
              </p>
            ) : null}
            {current?.kind === "agent" ? (
              <div className="space-y-4">
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Step name</T>
                  </span>
                  <Input
                    value={current.name}
                    onChange={(event) => updateNode({ ...current, name: event.target.value })}
                  />
                </label>
                <CanvasTargetFields
                  label={gt("Runs in")}
                  target={current}
                  choices={targets}
                  environmentId={environmentId}
                  onChange={(target) => updateNode(withCanvasTarget(current, target))}
                />
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Task</T>
                  </span>
                  <Textarea
                    rows={5}
                    value={current.brief}
                    onChange={(event) => updateNode({ ...current, brief: event.target.value })}
                  />
                </label>
                <Button
                  variant="ghost-destructive"
                  size="sm"
                  disabled={!removeCanvasNode(graph, current.id)}
                  onClick={remove}
                >
                  <Trash2Icon />
                  <T>Remove step</T>
                </Button>
              </div>
            ) : null}
            {current?.kind === "approval" ? (
              <div className="space-y-4">
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Step name</T>
                  </span>
                  <Input
                    value={current.name}
                    onChange={(event) => updateNode({ ...current, name: event.target.value })}
                  />
                </label>
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Question</T>
                  </span>
                  <Textarea
                    rows={4}
                    value={current.question}
                    onChange={(event) => updateNode({ ...current, question: event.target.value })}
                  />
                </label>
                <Button
                  variant="ghost-destructive"
                  size="sm"
                  disabled={!removeCanvasNode(graph, current.id)}
                  onClick={remove}
                >
                  <Trash2Icon />
                  <T>Remove step</T>
                </Button>
              </div>
            ) : null}
            {current?.kind === "condition" ? (
              <div className="space-y-4">
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Step name</T>
                  </span>
                  <Input
                    value={current.name}
                    onChange={(event) => updateNode({ ...current, name: event.target.value })}
                  />
                </label>
                <CanvasTargetFields
                  label={gt("Decided by")}
                  target={current}
                  choices={targets}
                  environmentId={environmentId}
                  onChange={(target) => updateNode(withCanvasTarget(current, target))}
                />
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Decision rule</T>
                  </span>
                  <Textarea
                    rows={4}
                    value={current.rule}
                    onChange={(event) => updateNode({ ...current, rule: event.target.value })}
                  />
                </label>
                {!graph.edges.some((edge) => edge.from === current.id && edge.branch) ? (
                  <p className="text-xs text-muted-foreground">
                    <T>
                      Place this after an agent step. The deciding agent reads its reply and answers
                      yes or no. Only the matching task runs; then the workflow continues.
                    </T>
                  </p>
                ) : null}
                {(["yes", "no"] as const).map((branch) => {
                  const connected = graph.edges.find(
                    (edge) => edge.from === current.id && edge.branch === branch,
                  );
                  const target = graph.nodes.find((item) => item.id === connected?.to);
                  if (connected)
                    return (
                      <div key={branch} className="rounded-lg border border-border p-3 text-sm">
                        <span className="font-semibold">
                          {branch === "yes" ? gt("If yes") : gt("If no")}
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          {"→"} {target ? nodeTitle(target) : gt("Finish")}
                        </span>
                      </div>
                    );
                  return (
                    <div key={branch} className="space-y-3 rounded-lg border border-border p-3">
                      <div className="text-sm font-semibold">
                        {branch === "yes" ? gt("If yes") : gt("If no")}
                      </div>
                      <CanvasTargetFields
                        label={gt("Runs in")}
                        target={current[branch]}
                        choices={targets}
                        environmentId={environmentId}
                        onChange={(target) =>
                          updateNode({
                            ...current,
                            [branch]: withCanvasTarget(current[branch], target),
                          })
                        }
                      />
                      <label className="block space-y-2 text-sm">
                        <span>
                          <T>Task</T>
                        </span>
                        <Textarea
                          rows={3}
                          value={current[branch].brief}
                          onChange={(event) =>
                            updateNode({
                              ...current,
                              [branch]: { ...current[branch], brief: event.target.value },
                            })
                          }
                        />
                      </label>
                    </div>
                  );
                })}
                {!graph.edges.some((edge) => edge.from === current.id && edge.branch) ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const next = splitCanvasCondition(
                        graph,
                        current.id,
                        { yes: randomUUID(), no: randomUUID() },
                        {
                          yes:
                            choices.find((yokai) => yokai.threadId === current.yes.threadId)
                              ?.name ?? gt("If yes"),
                          no:
                            choices.find((yokai) => yokai.threadId === current.no.threadId)?.name ??
                            gt("If no"),
                        },
                      );
                      if (!next) return;
                      update(next);
                      const viewport = canvasViewport.current;
                      if (!viewport) return;
                      const view = fitCanvasView(
                        next.nodes,
                        viewport.clientWidth,
                        viewport.clientHeight,
                        next.edges,
                      );
                      if (view.zoom === zoom) viewport.scrollTo({ left: view.left, top: view.top });
                      else {
                        pendingZoomScroll.current = { left: view.left, top: view.top };
                        setZoom(view.zoom);
                      }
                    }}
                  >
                    <GitForkIcon />
                    <T>Split into branches</T>
                  </Button>
                ) : null}
                <Button
                  variant="ghost-destructive"
                  size="sm"
                  disabled={!removeCanvasNode(graph, current.id)}
                  onClick={remove}
                >
                  <Trash2Icon />
                  <T>Remove step</T>
                </Button>
              </div>
            ) : null}
            {current?.kind === "parallel" ? (
              <div className="space-y-4">
                <label className="block space-y-2 text-sm">
                  <span>
                    <T>Step name</T>
                  </span>
                  <Input
                    value={current.name}
                    onChange={(event) => updateNode({ ...current, name: event.target.value })}
                  />
                </label>
                {current.tasks.map((task, index) => {
                  const setTask = (next: typeof task) =>
                    updateNode({
                      ...current,
                      tasks: current.tasks.map((item) => (item.id === task.id ? next : item)),
                    });
                  return (
                    <div key={task.id} className="space-y-3 rounded-lg border border-border p-3">
                      <div className="flex items-center gap-2">
                        <Input
                          size="sm"
                          aria-label={gt("Agent {number} name", { number: index + 1 })}
                          placeholder={gt("Agent {number}", { number: index + 1 })}
                          value={task.label ?? ""}
                          onChange={(event) => setTask({ ...task, label: event.target.value })}
                        />
                        {current.tasks.length > 2 ? (
                          <TipButton
                            label={gt("Remove agent {number}", { number: index + 1 })}
                            onClick={() =>
                              updateNode({
                                ...current,
                                tasks: current.tasks.filter((item) => item.id !== task.id),
                              })
                            }
                          >
                            <Trash2Icon />
                          </TipButton>
                        ) : null}
                      </div>
                      <CanvasTargetFields
                        label={gt("Runs in")}
                        target={task}
                        choices={targets}
                        environmentId={environmentId}
                        onChange={(target) => setTask(withCanvasTarget(task, target))}
                      />
                      <label className="block space-y-2 text-sm">
                        <span>
                          <T>Task</T>
                        </span>
                        <Textarea
                          rows={3}
                          value={task.brief}
                          onChange={(event) => setTask({ ...task, brief: event.target.value })}
                        />
                      </label>
                    </div>
                  );
                })}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={current.tasks.length >= 8}
                  onClick={() =>
                    updateNode({
                      ...current,
                      tasks: [...current.tasks, { ...defaultTarget, id: randomUUID(), brief: "" }],
                    })
                  }
                >
                  <PlusIcon />
                  <T>Add agent</T>
                </Button>
                <Button
                  variant="ghost-destructive"
                  size="sm"
                  disabled={!removeCanvasNode(graph, current.id)}
                  onClick={remove}
                >
                  <Trash2Icon />
                  <T>Remove step</T>
                </Button>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
