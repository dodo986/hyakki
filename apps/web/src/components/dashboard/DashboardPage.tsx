import { useAtomValue } from "@effect/atom-react";
import { toServerClock } from "@hyakki/client-runtime/clock";
import { formatWorkingDurationLabel } from "@hyakki/client-runtime/state/shell";
import type { EnvironmentId, ThreadId, YokaiProfile } from "@hyakki/contracts";
import { enumerateDays, formatTokens, makeWindow } from "@hyakki/shared/usageFormat";
import { Link, useNavigate } from "@tanstack/react-router";
import { AsyncResult } from "effect/reactivity";
import { T, useGT, useLocale, useMessages } from "gt-react";
import {
  CalendarClockIcon,
  GhostIcon,
  PlusIcon,
  ScanSearchIcon,
  SendHorizontalIcon,
  SquareTerminalIcon,
  UsersIcon,
  WorkflowIcon,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { isElectron } from "~/env";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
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
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarInset } from "../ui/sidebar";
import { PROVIDER_PRESENTATION } from "../usage/usageProviders";
import { UsageShareBar } from "../usage/UsageShareBar";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { YokaiAvatar } from "../yokai/YokaiAvatar";
import {
  activeWorkflowRows,
  dailyTokenSeries,
  recentThreadRows,
  runningThreadRows,
  threadRowKey,
  upcomingRows,
  yokaiRoster,
  type ActiveWorkflowRow,
  type DayTokens,
  type RosterEntry,
  type UpcomingRow,
  type YokaiStatus,
} from "./dashboard.logic";

const tasksAtom = environmentAtomList("web-dashboard-tasks", (environmentId) =>
  serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);
const workflowsAtom = environmentAtomList("web-dashboard-workflows", (environmentId) =>
  serverEnvironment.workflowsLive({ environmentId, input: {} }),
);

const CHART_DAYS = 14;

const ROW_CLASS =
  "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

const STATUS_RING: Record<YokaiStatus, string> = {
  "needs-you": "border-warning",
  working: "border-primary",
  idle: "border-transparent",
  new: "border-dashed border-border",
};

function Panel({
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
  return <p className="px-2 py-1 text-sm text-muted-foreground">{children}</p>;
}

function Figure({
  label,
  value,
  loading,
  tone,
}: {
  readonly label: ReactNode;
  readonly value: string;
  readonly loading?: boolean;
  readonly tone?: "success" | "warning" | "primary";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-2xl font-semibold tracking-tight tabular-nums transition-opacity",
          tone === "success"
            ? "text-success"
            : tone === "warning"
              ? "text-warning-foreground"
              : tone === "primary"
                ? "text-primary"
                : "text-foreground",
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
    <span className="shrink-0 rounded-full bg-warning/12 px-2 py-0.5 text-xs font-medium text-warning-foreground">
      <T>Needs you</T>
    </span>
  );
}

function IconDisc({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-4",
        className,
      )}
    >
      {children}
    </span>
  );
}

function TokenChart({ series }: { readonly series: ReadonlyArray<DayTokens> }) {
  const locale = useLocale();
  const peak = Math.max(1, ...series.map((entry) => entry.tokens));
  const savedPeak = Math.max(1, ...series.map((entry) => entry.saved));
  const dayLabel = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  return (
    <div aria-hidden="true" className="flex flex-col gap-1.5">
      <div className="flex h-36 items-end gap-1.5">
        {series.map((entry, index) => (
          <SharedTooltipTrigger
            key={entry.day}
            label={`${dayLabel.format(Date.parse(`${entry.day}T12:00:00Z`))}: ${formatTokens(entry.tokens)}${entry.saved > 0 ? `, Prowl ${formatTokens(entry.saved)}` : ""}`}
            render={
              <div
                className={cn(
                  "flex flex-1 flex-col-reverse overflow-hidden rounded-sm",
                  entry.tokens === 0 && "bg-muted",
                  index !== series.length - 1 && "opacity-75",
                )}
                style={{ height: `${Math.max(2, (entry.tokens / peak) * 100)}%` }}
              >
                {entry.byProvider.map((part) => (
                  <span
                    key={part.provider}
                    className="w-full"
                    style={{
                      flex: `${part.tokens} 0 0`,
                      backgroundColor: PROVIDER_PRESENTATION[part.provider].color,
                    }}
                  />
                ))}
              </div>
            }
          />
        ))}
      </div>
      <div className="flex h-4 items-start gap-1.5">
        {series.map((entry) => (
          <span key={entry.day} className="flex h-full flex-1 justify-center">
            <span
              className="w-full rounded-b-sm bg-success/70"
              style={{
                height: entry.saved > 0 ? `${Math.max(12, (entry.saved / savedPeak) * 100)}%` : 0,
              }}
            />
          </span>
        ))}
      </div>
      <div className="flex gap-1.5">
        {series.map((entry, index) => (
          <span
            key={entry.day}
            className={cn(
              "flex-1 text-center text-2xs",
              index === series.length - 1 ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {weekday.format(Date.parse(`${entry.day}T12:00:00Z`))}
          </span>
        ))}
      </div>
    </div>
  );
}

function ParadeMember({
  entry,
  onOpen,
}: {
  readonly entry: RosterEntry;
  readonly onOpen: (entry: RosterEntry) => void;
}) {
  const statusLabel =
    entry.status === "needs-you" ? (
      <span className="text-warning-foreground">
        <T>Needs you</T>
      </span>
    ) : entry.status === "working" ? (
      <span className="text-primary">
        <T>Working</T>
      </span>
    ) : entry.status === "new" ? (
      <T>Not started</T>
    ) : (
      <T>Resting</T>
    );
  return (
    <li className="w-36 shrink-0">
      <button
        type="button"
        onClick={() => onOpen(entry)}
        className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl px-2 py-3 text-center outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className={cn("rounded-full border-2 p-0.5", STATUS_RING[entry.status])}>
          <YokaiAvatar color={entry.profile.chatColor ?? null} size="list" />
        </span>
        <span className="flex w-full min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{entry.profile.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {entry.profile.role || statusLabel}
          </span>
          {entry.profile.role ? <span className="truncate text-xs">{statusLabel}</span> : null}
        </span>
        {entry.teams.length > 0 ? (
          <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-muted px-2 py-0.5 text-2xs text-muted-foreground">
            <UsersIcon aria-hidden="true" className="size-3 shrink-0" />
            <span className="truncate">{entry.teams.join(", ")}</span>
          </span>
        ) : null}
      </button>
    </li>
  );
}

function greetingFor(hour: number, gt: ReturnType<typeof useGT>) {
  if (hour < 5) return gt("Working late");
  if (hour < 12) return gt("Good morning");
  if (hour < 18) return gt("Good afternoon");
  return gt("Good evening");
}

export function DashboardPage() {
  const gt = useGT();
  const locale = useLocale();
  const messages = useMessages();
  const navigate = useNavigate();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const nowIso = useNowMinute();
  const nowMs = Date.parse(`${nowIso}:00.000Z`);
  const shells = useQuietThreadShells();
  const projects = useProjects();
  const configs = useServerConfigs();
  const connectedIds = useConnectedEnvironmentIds();
  const workflowIds = useWorkflowEnvironmentIds();
  const taskQueries = useAtomValue(tasksAtom(environmentIdsKey(connectedIds)));
  const workflowQueries = useAtomValue(workflowsAtom(environmentIdsKey(workflowIds)));
  const [usageWindow] = useState(() => makeWindow(CHART_DAYS, undefined, "day"));
  const usage = useUsage(usageWindow);
  const { defaultProjectRef, handleNewThread } = useHandleNewThread();
  const [ask, setAsk] = useState("");

  const yokaiByThread = new Map<string, YokaiProfile>();
  const rosterSources = [];
  for (const [environmentId, config] of configs) {
    rosterSources.push({
      environmentId,
      yokais: config.settings.yokais,
      teams: config.settings.yokaiTeams,
    });
    for (const profile of config.settings.yokais) {
      if (profile.threadId) {
        yokaiByThread.set(threadRowKey(environmentId, profile.threadId), profile);
      }
    }
  }
  const teamCount = rosterSources.reduce((sum, source) => sum + source.teams.length, 0);
  const shellsByKey = new Map(
    shells.map((shell) => [threadRowKey(shell.environmentId, shell.id), shell]),
  );
  const roster = yokaiRoster(rosterSources, shellsByKey);
  const projectTitles = new Map(
    projects.map((project) => [threadRowKey(project.environmentId, project.id), project.title]),
  );
  const threads = runningThreadRows(shells, projectTitles, yokaiByThread);
  const recent = recentThreadRows(shells, projectTitles, new Set(yokaiByThread.keys()), 6);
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
    6,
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
  const lastWeek = series.slice(-7).reduce((sum, entry) => sum + entry.tokens, 0);
  const savedTotal = series.reduce((sum, entry) => sum + entry.saved, 0);
  const needsYouCount =
    threads.filter((row) => row.needsYou).length + runs.filter((row) => row.needsYou).length;
  const workingCount =
    threads.filter((row) => !row.needsYou).length + runs.filter((row) => !row.needsYou).length;
  const endOfToday = new Date(nowMs);
  endOfToday.setHours(23, 59, 59, 999);
  const laterToday = upcoming.filter((row) => row.at <= endOfToday.getTime()).length;

  const openThreadRef = (
    environmentId: EnvironmentId,
    threadId: ThreadId,
    lineage: RosterEntry["lineage"],
  ) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(
        resolveThreadOpenRoute({ environmentId, threadId }, lineage ? { lineage } : null),
      ),
    });
  const openYokai = (entry: RosterEntry) => {
    if (entry.profile.threadId) {
      openThreadRef(entry.environmentId, entry.profile.threadId, entry.lineage);
      return;
    }
    void navigate({ to: "/yokais" });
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
  const submitAsk = (event: FormEvent) => {
    event.preventDefault();
    const prompt = ask.trim();
    if (!prompt || defaultProjectRef === null) return;
    void handleNewThread(defaultProjectRef, { prompt }).then((result) => {
      if (result) setAsk("");
    });
  };
  const suggestions = [
    gt("Make a Yokai that "),
    gt("Set up a team of Yokais to "),
    gt("Build a workflow that "),
    gt("Every weekday at 9:00, "),
  ];
  const dateLine = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(nowMs);

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <h1 className="flex-1 truncate text-sm font-medium">
          <T>Dashboard</T>
        </h1>
      </WorkspacePageHeader>
      <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-5 px-4 py-6 sm:px-6">
          <header className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm text-muted-foreground">{dateLine}</p>
              <h2 className="text-3xl font-semibold tracking-tight">
                {greetingFor(new Date(nowMs).getHours(), gt)}
              </h2>
            </div>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
              <Figure
                label={<T>Needs you</T>}
                value={String(needsYouCount)}
                {...(needsYouCount > 0 ? { tone: "warning" as const } : {})}
              />
              <Figure
                label={<T>Working</T>}
                value={String(workingCount)}
                {...(workingCount > 0 ? { tone: "primary" as const } : {})}
              />
              <Figure label={<T>Still today</T>} value={String(laterToday)} />
              <Figure
                label={<T>Tokens today</T>}
                value={canReadUsage ? formatTokens(today?.tokens ?? 0) : "-"}
                loading={usageLoading}
              />
            </dl>
          </header>

          <form
            onSubmit={submitAsk}
            className="flex flex-col gap-2.5 rounded-xl border border-border/60 bg-card p-3 focus-within:border-ring/60"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                value={ask}
                onChange={(event) => setAsk(event.target.value)}
                aria-label={gt("Ask Hyakki to set something up")}
                placeholder={gt(
                  "Ask Hyakki to make a Yokai, a team, a workflow or a scheduled job...",
                )}
                className="min-h-8 min-w-0 flex-1 bg-transparent px-1 text-base outline-hidden placeholder:text-muted-foreground sm:text-sm"
              />
              <Button type="submit" size="sm" disabled={!ask.trim() || defaultProjectRef === null}>
                <SendHorizontalIcon />
                <T>Start thread</T>
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setAsk(suggestion)}
                  className="cursor-pointer rounded-full border border-border/60 px-2.5 py-1 text-xs text-muted-foreground outline-hidden hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  {suggestion.trim()}
                </button>
              ))}
            </div>
          </form>

          <section className="flex min-w-0 flex-col gap-2 border-b border-border/60 pb-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium">
                <T>Your Yokais</T>
                <span className="ms-2 text-xs font-normal text-muted-foreground tabular-nums">
                  {roster.length}
                </span>
              </h2>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="xs"
                  render={<Link to="/yokais" search={{ view: "teams" }} />}
                >
                  <UsersIcon />
                  <T>Teams</T>
                  <span className="text-muted-foreground tabular-nums">{teamCount}</span>
                </Button>
              </div>
            </div>
            {roster.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-border/80 px-4 py-5">
                <IconDisc>
                  <GhostIcon />
                </IconDisc>
                <p className="text-sm text-muted-foreground">
                  <T>
                    Yokais are agents that keep their memory, files and tools between chats. Ask
                    above to make one, or start from the marketplace.
                  </T>
                </p>
              </div>
            ) : (
              <ul className="-mx-2 flex gap-1 overflow-x-auto pb-1">
                {roster.map((entry) => (
                  <ParadeMember key={entry.key} entry={entry} onOpen={openYokai} />
                ))}
                <li className="w-36 shrink-0">
                  <Link
                    to="/yokais"
                    className="flex h-full w-full flex-col items-center gap-2 rounded-xl px-2 py-3 text-center text-muted-foreground outline-hidden hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="flex size-10 items-center justify-center rounded-full border border-dashed border-border">
                      <PlusIcon aria-hidden="true" className="size-4" />
                    </span>
                    <span className="text-sm">
                      <T>New Yokai</T>
                    </span>
                  </Link>
                </li>
              </ul>
            )}
          </section>

          <div className="grid items-start gap-4 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
              <Panel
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
                        <button
                          type="button"
                          className={ROW_CLASS}
                          onClick={() =>
                            openThreadRef(row.environmentId, row.threadId, row.lineage)
                          }
                        >
                          {row.yokai ? (
                            <YokaiAvatar color={row.yokai.chatColor ?? null} />
                          ) : (
                            <IconDisc>
                              <SquareTerminalIcon />
                            </IconDisc>
                          )}
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm">{row.yokai?.name ?? row.title}</span>
                            <span className="truncate text-xs text-muted-foreground">
                              {[row.yokai ? row.title : null, row.projectTitle]
                                .filter(Boolean)
                                .join(", ")}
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
              </Panel>

              <Panel
                title={<T>Recent threads</T>}
                action={
                  <Button variant="ghost" size="xs" render={<Link to="/" />}>
                    <T>Open code</T>
                  </Button>
                }
              >
                {recent.length === 0 ? (
                  <Empty>
                    <T>No threads yet. Ask above or open Code to start one.</T>
                  </Empty>
                ) : (
                  <ul className="grid gap-x-2 sm:grid-cols-2">
                    {recent.map((row) => (
                      <li key={row.key} className="min-w-0">
                        <button
                          type="button"
                          className={ROW_CLASS}
                          onClick={() =>
                            openThreadRef(row.environmentId, row.threadId, row.lineage)
                          }
                        >
                          <IconDisc>
                            <SquareTerminalIcon />
                          </IconDisc>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm">{row.title}</span>
                            <span className="truncate text-xs text-muted-foreground">
                              {[
                                row.projectTitle,
                                formatRelativeTimeLabel(row.updatedAt, nowMs, messages),
                              ]
                                .filter(Boolean)
                                .join(", ")}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <div className="grid gap-4 xl:grid-cols-2">
                <Panel
                  title={<T>Up next</T>}
                  action={
                    <Button variant="ghost" size="xs" render={<Link to="/schedule" />}>
                      <CalendarClockIcon />
                      <T>Open schedule</T>
                    </Button>
                  }
                >
                  {upcoming.length === 0 ? (
                    <Empty>
                      <T>
                        Nothing scheduled. Ask above for a daily job, or add one on the Schedule
                        tab.
                      </T>
                    </Empty>
                  ) : (
                    <ul className="flex flex-col">
                      {upcoming.map((row) => (
                        <li key={row.key}>
                          <button
                            type="button"
                            className={ROW_CLASS}
                            onClick={() => openUpcoming(row)}
                          >
                            {row.yokai ? (
                              <YokaiAvatar color={row.yokai.chatColor ?? null} />
                            ) : (
                              <IconDisc
                                className={"workflow" in row.source ? "bg-info/12 text-info" : ""}
                              >
                                {"workflow" in row.source ? (
                                  <WorkflowIcon />
                                ) : (
                                  <CalendarClockIcon />
                                )}
                              </IconDisc>
                            )}
                            <span className="min-w-0 flex-1 truncate text-sm">{row.title}</span>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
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
                </Panel>

                <Panel
                  title={<T>Workflow runs</T>}
                  action={
                    <Button variant="ghost" size="xs" render={<Link to="/workflows" />}>
                      <WorkflowIcon />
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
                            <IconDisc className="bg-info/12 text-info">
                              <WorkflowIcon />
                            </IconDisc>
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
                                {runStatus(row)},{" "}
                                {formatRelativeTimeLabel(row.run.startedAt, nowMs, messages)}
                              </span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            </div>
            <Panel
              className="lg:sticky lg:top-0 lg:col-span-5"
              title={<T>Tokens, last two weeks</T>}
              action={
                <Button variant="ghost" size="xs" render={<Link to="/usage" />}>
                  <T>Open usage</T>
                </Button>
              }
            >
              {canReadUsage ? (
                <>
                  <dl className="grid grid-cols-3 gap-3">
                    <Figure
                      label={<T>Today</T>}
                      value={formatTokens(today?.tokens ?? 0)}
                      loading={usageLoading}
                    />
                    <Figure
                      label={<T>Last 7 days</T>}
                      value={formatTokens(lastWeek)}
                      loading={usageLoading}
                    />
                    <Figure
                      label={
                        <span className="inline-flex items-center gap-1">
                          <ScanSearchIcon aria-hidden="true" className="size-3 text-success" />
                          <T>Saved by Prowl</T>
                        </span>
                      }
                      value={merged.prowlSavingsAvailable ? formatTokens(savedTotal) : "-"}
                      loading={usageLoading}
                      tone="success"
                    />
                  </dl>
                  <TokenChart series={series} />
                  <UsageShareBar
                    label={gt("By provider")}
                    segments={merged.providers.map((provider) => ({
                      label: PROVIDER_PRESENTATION[provider.provider].label,
                      value: provider.totalTokens,
                      color: PROVIDER_PRESENTATION[provider.provider].color,
                    }))}
                    format={formatTokens}
                  />
                  {merged.models.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <h3 className="text-sm font-medium">
                        <T>Top models</T>
                      </h3>
                      <ul className="flex flex-col gap-1">
                        {merged.models.slice(0, 4).map((model) => (
                          <li
                            key={`${model.provider}:${model.model}`}
                            className="flex items-center gap-2 text-xs"
                          >
                            <span
                              aria-hidden="true"
                              className="size-2 shrink-0 rounded-xs"
                              style={{
                                backgroundColor: PROVIDER_PRESENTATION[model.provider].color,
                              }}
                            />
                            <span className="min-w-0 flex-1 truncate">{model.model}</span>
                            <span className="text-muted-foreground tabular-nums">
                              {formatTokens(model.totalTokens)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {!merged.prowlSavingsAvailable && !usageLoading ? (
                      <T>
                        This server does not report Prowl savings. Update Hyakki on it to see them.
                      </T>
                    ) : savedTotal > 0 || usageLoading ? (
                      <T>
                        Green marks under each day are tokens agents did not read because Prowl
                        answered from its code index.
                      </T>
                    ) : (
                      <T>
                        Prowl has not answered a code question in two weeks. Agents use it for code
                        search; the first query in a large project builds its index.
                      </T>
                    )}
                  </p>
                </>
              ) : (
                <Empty>
                  <T>Connect an environment you can read diagnostics on to see token usage.</T>
                </Empty>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}
