import {
  resolveThreadWorkingStartedAt,
  threadRuntimeIsActive,
  type EnvironmentThreadShell,
} from "@hyakki/client-runtime/state/shell";
import type {
  EnvironmentId,
  ScheduledTask,
  ThreadId,
  UsageProwlSavingsBucket,
  WorkflowRun,
  WorkflowRunsSnapshot,
  YokaiProfile,
} from "@hyakki/contracts";
import type { DailyTotals } from "@hyakki/shared/usageMerge";

export const threadRowKey = (environmentId: EnvironmentId, threadId: string) =>
  `${environmentId}:${threadId}`;

export interface RunningThreadRow {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly projectTitle: string | null;
  readonly yokai: YokaiProfile | undefined;
  readonly startedAt: string | null;
  readonly needsYou: boolean;
  readonly lineage: EnvironmentThreadShell["lineage"];
}

/** Threads with a turn in progress or a request waiting on the user, those waiting first. */
export function runningThreadRows(
  shells: ReadonlyArray<EnvironmentThreadShell>,
  projectTitles: ReadonlyMap<string, string>,
  yokaiByThread: ReadonlyMap<string, YokaiProfile>,
): RunningThreadRow[] {
  const rows: RunningThreadRow[] = [];
  for (const shell of shells) {
    if (shell.archivedAt !== null || shell.deletedAt !== null) continue;
    const needsYou = shell.hasPendingApprovals || shell.hasPendingUserInput;
    if (!needsYou && !threadRuntimeIsActive(shell.runtime)) continue;
    const key = threadRowKey(shell.environmentId, shell.id);
    rows.push({
      key,
      environmentId: shell.environmentId,
      threadId: shell.id,
      title: shell.title,
      projectTitle: projectTitles.get(threadRowKey(shell.environmentId, shell.projectId)) ?? null,
      yokai: yokaiByThread.get(key),
      startedAt: resolveThreadWorkingStartedAt(shell),
      needsYou,
      lineage: shell.lineage,
    });
  }
  return rows.toSorted(
    (a, b) =>
      Number(b.needsYou) - Number(a.needsYou) ||
      (a.startedAt ?? "").localeCompare(b.startedAt ?? ""),
  );
}

export interface ActiveWorkflowRow {
  readonly environmentId: EnvironmentId;
  readonly run: WorkflowRun;
  readonly needsYou: boolean;
}

/** Runs that have not ended, those waiting on a person first. */
export function activeWorkflowRows(
  snapshots: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly snapshot: WorkflowRunsSnapshot | undefined;
  }>,
): ActiveWorkflowRow[] {
  const rows: ActiveWorkflowRow[] = [];
  for (const { environmentId, snapshot } of snapshots) {
    if (snapshot === undefined) continue;
    const asking = new Set(snapshot.questions.map((question) => question.runId));
    for (const run of snapshot.runs) {
      if (run.status !== "running" && run.status !== "waiting" && run.status !== "paused") continue;
      rows.push({
        environmentId,
        run,
        needsYou: asking.has(run.runId) || (run.status === "paused" && run.resumesAt === null),
      });
    }
  }
  return rows.toSorted(
    (a, b) =>
      Number(b.needsYou) - Number(a.needsYou) || b.run.startedAt.localeCompare(a.run.startedAt),
  );
}

export interface UpcomingRow {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly title: string;
  readonly at: number;
  readonly source: { readonly taskId: ScheduledTask["id"] } | { readonly workflow: string };
  readonly yokai: YokaiProfile | undefined;
}

/** The next run of each enabled scheduled task and workflow schedule, soonest first. */
export function upcomingRows(
  sources: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly tasks: ReadonlyArray<ScheduledTask>;
    readonly workflows: WorkflowRunsSnapshot["workflows"];
  }>,
  yokaiByThread: ReadonlyMap<string, YokaiProfile>,
  limit: number,
): UpcomingRow[] {
  const rows: UpcomingRow[] = [];
  for (const { environmentId, tasks, workflows } of sources) {
    for (const task of tasks) {
      const at = task.enabled && task.nextRunAt !== null ? Date.parse(task.nextRunAt) : Number.NaN;
      if (Number.isNaN(at)) continue;
      rows.push({
        key: `${environmentId}:task:${task.id}`,
        environmentId,
        title: task.title,
        at,
        source: { taskId: task.id },
        yokai:
          task.threadId === null
            ? undefined
            : yokaiByThread.get(threadRowKey(environmentId, task.threadId)),
      });
    }
    for (const workflow of workflows) {
      const next = Math.min(
        ...(workflow.schedules ?? []).map((schedule) =>
          schedule.nextAt === undefined ? Number.POSITIVE_INFINITY : Date.parse(schedule.nextAt),
        ),
      );
      if (!Number.isFinite(next)) continue;
      rows.push({
        key: `${environmentId}:workflow:${workflow.name}`,
        environmentId,
        title: workflow.name,
        at: next,
        source: { workflow: workflow.name },
        yokai: undefined,
      });
    }
  }
  return rows.toSorted((a, b) => a.at - b.at).slice(0, limit);
}

export interface DayTokens {
  readonly day: string;
  readonly tokens: number;
  readonly saved: number;
}

/** One entry per day of the window, zero where nothing was recorded. */
export function dailyTokenSeries(
  days: ReadonlyArray<string>,
  daily: ReadonlyArray<DailyTotals>,
  savings: ReadonlyArray<UsageProwlSavingsBucket>,
): DayTokens[] {
  const tokens = new Map(daily.map((entry) => [entry.day, entry.totalTokens]));
  const saved = new Map<string, number>();
  for (const bucket of savings) {
    saved.set(bucket.day, (saved.get(bucket.day) ?? 0) + bucket.estimatedTokens);
  }
  return days.map((day) => ({
    day,
    tokens: tokens.get(day) ?? 0,
    saved: saved.get(day) ?? 0,
  }));
}
