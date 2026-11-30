import { useAtomValue } from "@effect/atom-react";
import { toServerClock } from "@hyakki/client-runtime/clock";
import { formatWorkingDurationLabel } from "@hyakki/client-runtime/state/shell";
import type { EnvironmentId, YokaiProfile } from "@hyakki/contracts";
import { enumerateDays, formatTokens, makeWindow } from "@hyakki/shared/usageFormat";
import { Link, useNavigate } from "@tanstack/react-router";
import { AsyncResult } from "effect/reactivity";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { ScanSearchIcon, SquareTerminalIcon, WorkflowIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { isElectron } from "~/env";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useNowSecond } from "../../hooks/useNowSecond";
import { useClientSettings } from "../../hooks/useSettings";
import { resolveThreadOpenRoute } from "../../lib/sideChatPane";
import { cn } from "../../lib/utils";
import { useProjects, useQuietThreadShells, useServerConfigs } from "../../state/entities";
import { environmentAtomList, environmentIdsKey } from "../../state/environmentAtomList";
import { useConnectedEnvironmentIds } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useUsage } from "../../state/usage";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel, formatUpcomingTimestamp } from "../../timestampFormat";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { YokaiAvatar } from "../yokai/YokaiAvatar";
import {
  activeWorkflowRows,
  dailyTokenSeries,
  runningThreadRows,
  threadRowKey,
  upcomingRows,
  type ActiveWorkflowRow,
  type RunningThreadRow,
  type UpcomingRow,
} from "./dashboard.logic";

const tasksAtom = environmentAtomList("web-dashboard-tasks", (environmentId) =>
  serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);
const workflowsAtom = environmentAtomList("web-dashboard-workflows", (environmentId) =>
  serverEnvironment.workflowsLive({ environmentId, input: {} }),
);

const ROW_CLASS =
  "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function Card({
  title,
  action,
  children,
  className,
}: {
  readonly title: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-card p-4",
        className,
      )}
    >
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { readonly children: ReactNode }) {
  return <p className="px-2 text-sm text-muted-foreground">{children}</p>;
}

function Stat({
  label,
  value,
  loading,
  tone,
}: {
  readonly label: ReactNode;
  readonly value: string;
  readonly loading: boolean;
  readonly tone?: "success";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-2xl font-semibold tabular-nums transition-opacity",
          tone === "success" ? "text-success" : "text-foreground",
          loading && "opacity-40",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function Elapsed({
  environmentId,
  startedAt,
}: {
  readonly environmentId: EnvironmentId;
  readonly startedAt: string;
}) {
  const nowMs = useNowSecond();
  const messages = useMessages();
  return (
    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
      {formatWorkingDurationLabel(
        toServerClock(environmentId, nowMs) - Date.parse(startedAt),
        messages,
      )}
    </span>
  );
}

function NeedsYou() {
  return (
    <span className="shrink-0 text-xs font-medium text-warning-foreground">
      <T>Needs you</T>
    </span>
  );
}

function TokenBars({
  series,
}: {
  readonly series: ReadonlyArray<{ readonly day: string; readonly tokens: number }>;
}) {
  const locale = useLocale();
  const peak = Math.max(1, ...series.map((entry) => entry.tokens));
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  return (
    <div aria-hidden="true" className="flex flex-col gap-1">
      <div className="flex h-12 items-end gap-1">
        {series.map((entry, index) => (
          <span
            key={entry.day}
            className={cn(
              "flex-1 rounded-sm",
              index === series.length - 1 ? "bg-primary" : "bg-primary/40",
            )}
            style={{ height: `${Math.max(4, (entry.tokens / peak) * 100)}%` }}
          />
        ))}
      </div>
      <div className="flex gap-1">
        {series.map((entry) => (
          <span key={entry.day} className="flex-1 text-center text-2xs text-muted-foreground">
            {weekday.format(Date.parse(`${entry.day}T12:00:00Z`))}
          </span>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const gt = useGT();
  const messages = useMessages();
  const navigate = useNavigate();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const nowMs = Date.parse(useNowMinute());
  const shells = useQuietThreadShells();
  const projects = useProjects();
  const configs = useServerConfigs();
  const connectedIds = useConnectedEnvironmentIds();
  const workflowIds = useWorkflowEnvironmentIds();
  const taskQueries = useAtomValue(tasksAtom(environmentIdsKey(connectedIds)));
  const workflowQueries = useAtomValue(workflowsAtom(environmentIdsKey(workflowIds)));
  const [usageWindow] = useState(() => makeWindow(7, undefined, "day"));
  const usage = useUsage(usageWindow);

  const yokaiByThread = new Map<string, YokaiProfile>();
  for (const [environmentId, config] of configs) {
    for (const profile of config.settings.yokais) {
      if (profile.threadId) {
        yokaiByThread.set(threadRowKey(environmentId, profile.threadId), profile);
      }
    }
  }
  const projectTitles = new Map(
    projects.map((project) => [threadRowKey(project.environmentId, project.id), project.title]),
  );
  const threads = runningThreadRows(shells, projectTitles, yokaiByThread);
  const workflowSnapshots = workflowIds.map((environmentId, index) => ({
    environmentId,
    snapshot: AsyncResult.getOrElse(workflowQueries[index]!, () => undefined),
  }));
  const runs = activeWorkflowRows(workflowSnapshots);
  const upcoming = upcomingRows(
    connectedIds.map((environmentId, index) => ({
      environmentId,
      tasks: AsyncResult.getOrElse(taskQueries[index]!, () => null)?.tasks ?? [],
      workflows:
        workflowSnapshots.find((entry) => entry.environmentId === environmentId)?.snapshot
          ?.workflows ?? [],
    })),
    yokaiByThread,
    5,
  );

  const merged = usage.shown?.merged ?? usage.merged;
  const usageLoading = usage.isPending;
  const canReadUsage = usage.environments.some((environment) => environment.canReadDiagnostics);
  const series = dailyTokenSeries(
    enumerateDays(usageWindow.sinceDay, usageWindow.untilDay),
    merged.daily,
    merged.prowlSavings,
  );
  const today = series.at(-1);

  const openThread = (row: RunningThreadRow) => {
    const ref = { environmentId: row.environmentId, threadId: row.threadId };
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(resolveThreadOpenRoute(ref, row)),
    });
  };
  const openRun = (row: ActiveWorkflowRow) =>
    void navigate({ to: "/workflows", search: { env: row.environmentId, run: row.run.runId } });
  const openUpcoming = (row: UpcomingRow) => {
    if ("taskId" in row.source) {
      void navigate({
        to: "/settings/scheduled-tasks",
        search: { environmentId: row.environmentId, taskId: row.source.taskId },
      });
      return;
    }
    void navigate({ to: "/workflows", search: { env: row.environmentId } });
  };
  const runStatus = (row: ActiveWorkflowRow) =>
    row.run.status === "paused"
      ? gt("Paused", { $context: "workflow run status" })
      : row.run.status === "waiting"
        ? gt("Waiting", { $context: "workflow run status" })
        : gt("Running", { $context: "workflow run status" });

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <h1 className="flex-1 truncate text-sm font-medium">
          <T>Dashboard</T>
        </h1>
      </WorkspacePageHeader>
      <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-6xl gap-4 p-4 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
            <Card
              title={
                <span className="inline-flex items-center gap-2">
                  <T>Running now</T>
                  {threads.length > 0 ? (
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">
                      {threads.length}
                    </span>
                  ) : null}
                </span>
              }
            >
              {threads.length === 0 ? (
                <Empty>
                  <T>Nothing is running. Start a thread or message a Yokai to see it here.</T>
                </Empty>
              ) : (
                <ul className="flex flex-col">
                  {threads.map((row) => (
                    <li key={row.key}>
                      <button type="button" className={ROW_CLASS} onClick={() => openThread(row)}>
                        {row.yokai ? (
                          <YokaiAvatar color={row.yokai.chatColor ?? null} />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                          >
                            <SquareTerminalIcon className="size-4" />
                          </span>
                        )}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm">{row.yokai?.name ?? row.title}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {[row.yokai ? row.title : null, row.projectTitle]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        {row.needsYou ? (
                          <NeedsYou />
                        ) : row.startedAt !== null ? (
                          <Elapsed environmentId={row.environmentId} startedAt={row.startedAt} />
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {workflowIds.length > 0 ? (
              <Card
                title={<T>Workflow runs</T>}
                action={
                  <Button variant="ghost" size="xs" render={<Link to="/workflows" />}>
                    <T>Open workflows</T>
                  </Button>
                }
              >
                {runs.length === 0 ? (
                  <Empty>
                    <T>No workflow is running or waiting on you.</T>
                  </Empty>
                ) : (
                  <ul className="flex flex-col">
                    {runs.map((row) => (
                      <li key={`${row.environmentId}:${row.run.runId}`}>
                        <button type="button" className={ROW_CLASS} onClick={() => openRun(row)}>
                          <span
                            aria-hidden="true"
                            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-info/12 text-info"
                          >
                            <WorkflowIcon className="size-4" />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm">
                              {row.run.title || row.run.workflow}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {row.run.detail ?? row.run.workflow}
                            </span>
                          </span>
                          {row.needsYou ? (
                            <NeedsYou />
                          ) : (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {runStatus(row)} ·{" "}
                              {formatRelativeTimeLabel(row.run.startedAt, nowMs, messages)}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ) : null}

            <Card
              title={<T>Up next</T>}
              action={
                <Button variant="ghost" size="xs" render={<Link to="/schedule" />}>
                  <T>Open schedule</T>
                </Button>
              }
            >
              {upcoming.length === 0 ? (
                <Empty>
                  <T>Nothing scheduled. Scheduled tasks and workflow schedules show up here.</T>
                </Empty>
              ) : (
                <ul className="flex flex-col">
                  {upcoming.map((row) => (
                    <li key={row.key}>
                      <button type="button" className={ROW_CLASS} onClick={() => openUpcoming(row)}>
                        {row.yokai ? (
                          <YokaiAvatar color={row.yokai.chatColor ?? null} />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                          >
                            {"workflow" in row.source ? (
                              <WorkflowIcon className="size-4" />
                            ) : (
                              <SquareTerminalIcon className="size-4" />
                            )}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate text-sm">{row.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatUpcomingTimestamp(
                            new Date(row.at).toISOString(),
                            timestampFormat,
                            nowMs,
                            undefined,
                            messages,
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Card
              title={<T>Tokens</T>}
              action={
                <Button variant="ghost" size="xs" render={<Link to="/usage" />}>
                  <T>Open usage</T>
                </Button>
              }
            >
              {canReadUsage ? (
                <>
                  <dl className="grid grid-cols-2 gap-3">
                    <Stat
                      label={<T>Today</T>}
                      value={formatTokens(today?.tokens ?? 0)}
                      loading={usageLoading}
                    />
                    <Stat
                      label={<T>Last 7 days</T>}
                      value={formatTokens(merged.totalTokens)}
                      loading={usageLoading}
                    />
                  </dl>
                  <TokenBars series={series} />
                </>
              ) : (
                <Empty>
                  <T>Connect an environment you can read diagnostics on to see token usage.</T>
                </Empty>
              )}
            </Card>

            <Card
              title={
                <span className="inline-flex items-center gap-1.5">
                  <ScanSearchIcon aria-hidden="true" className="size-4 text-success" />
                  <T>Saved by Prowl</T>
                </span>
              }
            >
              {!canReadUsage ? (
                <Empty>
                  <T>Prowl savings appear once usage can be read.</T>
                </Empty>
              ) : merged.prowlSavingsAvailable || usageLoading ? (
                <>
                  <dl className="grid grid-cols-2 gap-3">
                    <Stat
                      label={<T>Today</T>}
                      value={formatTokens(today?.saved ?? 0)}
                      loading={usageLoading}
                      tone="success"
                    />
                    <Stat
                      label={<T>Last 7 days</T>}
                      value={formatTokens(merged.estimatedProwlTokens)}
                      loading={usageLoading}
                      tone="success"
                    />
                  </dl>
                  <p className="text-xs text-muted-foreground">
                    {merged.estimatedProwlTokens > 0 || usageLoading ? (
                      <T>
                        Estimated tokens agents did not read because Prowl answered from its code
                        index.
                      </T>
                    ) : (
                      <T>
                        No indexed code queries in the last 7 days. Agents use Prowl through hyakki
                        code; the first query in a large project builds its index.
                      </T>
                    )}
                  </p>
                </>
              ) : (
                <Empty>
                  <T>This server does not report Prowl savings. Update Hyakki on it to see them.</T>
                </Empty>
              )}
            </Card>
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}
