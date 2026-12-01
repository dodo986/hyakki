import {
  resolveThreadWorkingStartedAt,
  threadRuntimeIsActive,
  type EnvironmentThreadShell,
} from "@hyakki/client-runtime/state/shell";
import {
  isListedThreadLineage,
  type EnvironmentId,
  type ScheduledTask,
  type ThreadId,
  type UsageProviderKind,
  type UsageProwlSavingsBucket,
  type WorkflowRun,
  type WorkflowRunsSnapshot,
  type YokaiProfile,
  type YokaiTeam,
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
  readonly byProvider: ReadonlyArray<{
    readonly provider: UsageProviderKind;
    readonly tokens: number;
  }>;
}

/** One entry per day of the window, zero where nothing was recorded. */
export function dailyTokenSeries(
  days: ReadonlyArray<string>,
  daily: ReadonlyArray<DailyTotals>,
  savings: ReadonlyArray<UsageProwlSavingsBucket>,
): DayTokens[] {
  const totals = new Map(daily.map((entry) => [entry.day, entry]));
  const saved = new Map<string, number>();
  for (const bucket of savings) {
    saved.set(bucket.day, (saved.get(bucket.day) ?? 0) + bucket.estimatedTokens);
  }
  return days.map((day) => {
    const entry = totals.get(day);
    return {
      day,
      tokens: entry?.totalTokens ?? 0,
      saved: saved.get(day) ?? 0,
      byProvider: [...(entry?.byProvider ?? [])]
        .map(([provider, value]) => ({ provider, tokens: value.totalTokens }))
        .filter((part) => part.tokens > 0)
        .toSorted((a, b) => b.tokens - a.tokens),
    };
  });
}

export type YokaiStatus = "needs-you" | "working" | "idle" | "new";

export interface RosterEntry {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly profile: YokaiProfile;
  readonly status: YokaiStatus;
  readonly teams: ReadonlyArray<string>;
  readonly lastActiveAt: string | null;
  readonly lineage: EnvironmentThreadShell["lineage"] | null;
}

const STATUS_RANK: Record<YokaiStatus, number> = { "needs-you": 0, working: 1, idle: 2, new: 3 };

/** Every Yokai with what it is doing now: waiting on you first, then working, then most recent. */
export function yokaiRoster(
  environments: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly yokais: ReadonlyArray<YokaiProfile>;
    readonly teams: ReadonlyArray<YokaiTeam>;
  }>,
  shellsByKey: ReadonlyMap<string, EnvironmentThreadShell>,
): RosterEntry[] {
  const rows: RosterEntry[] = [];
  for (const { environmentId, yokais, teams } of environments) {
    for (const profile of yokais) {
      const shell = profile.threadId
        ? shellsByKey.get(threadRowKey(environmentId, profile.threadId))
        : undefined;
      const status: YokaiStatus =
        shell === undefined
          ? "new"
          : shell.hasPendingApprovals || shell.hasPendingUserInput
            ? "needs-you"
            : threadRuntimeIsActive(shell.runtime)
              ? "working"
              : "idle";
      rows.push({
        key: `${environmentId}:${profile.id}`,
        environmentId,
        profile,
        status,
        teams: teams.filter((team) => team.memberIds.includes(profile.id)).map((team) => team.name),
        lastActiveAt: shell?.updatedAt ?? null,
        lineage: shell?.lineage ?? null,
      });
    }
  }
  return rows.toSorted(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""),
  );
}

export interface RecentThreadRow {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly projectTitle: string | null;
  readonly updatedAt: string;
  readonly lineage: EnvironmentThreadShell["lineage"];
}

/** Code threads you touched last, leaving out Yokai chats, workflow steps and side chats. */
export function recentThreadRows(
  shells: ReadonlyArray<EnvironmentThreadShell>,
  projectTitles: ReadonlyMap<string, string>,
  yokaiThreadKeys: ReadonlySet<string>,
  limit: number,
): RecentThreadRow[] {
  return shells
    .filter(
      (shell) =>
        shell.archivedAt === null &&
        shell.deletedAt === null &&
        shell.workflowRun === null &&
        isListedThreadLineage(shell.lineage) &&
        !yokaiThreadKeys.has(threadRowKey(shell.environmentId, shell.id)),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit)
    .map((shell) => ({
      key: threadRowKey(shell.environmentId, shell.id),
      environmentId: shell.environmentId,
      threadId: shell.id,
      title: shell.title,
      projectTitle: projectTitles.get(threadRowKey(shell.environmentId, shell.projectId)) ?? null,
      updatedAt: shell.updatedAt,
      lineage: shell.lineage,
    }));
}
