import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ScheduledTask, YokaiProfile } from "@hyakki/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { AsyncResult } from "effect/reactivity";
import { T, useGT, Var, useLocale, useMessages } from "gt-react";
import {
  CalendarClockIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  WorkflowIcon,
} from "lucide-react";
import { useState } from "react";

import { isElectron } from "~/env";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { useConnectedEnvironmentIds } from "../../state/environments";
import { useServerConfigs } from "../../state/entities";
import { environmentAtomList, environmentIdsKey } from "../../state/environmentAtomList";
import { serverEnvironment } from "../../state/server";
import { formatTimeOfDay, formatUpcomingTimestamp } from "../../timestampFormat";
import { scheduleLabel } from "../settings/scheduledTasksSettings.logic";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { ToggleGroup, Toggle } from "../ui/toggle-group";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { readCanvas } from "../workflows/workflowCanvas.logic";
import { YokaiAvatar } from "../yokai/YokaiAvatar";
import { expandOccurrences, startOfLocalDay, workflowScheduleTimes } from "./scheduleOccurrences";

type View = "day" | "week" | "month";

interface Run {
  readonly key: string;
  /** The same for every run of one schedule. */
  readonly series: string;
  readonly at: number;
  readonly everyMs: number | undefined;
  readonly environmentId: EnvironmentId;
  readonly title: string;
  readonly schedule: ScheduledTask["schedule"];
  readonly yokai: YokaiProfile | undefined;
  /** The scheduled task that runs, or the name of the workflow it starts. */
  readonly source: { readonly taskId: ScheduledTask["id"] } | { readonly workflow: string };
}

const tasksAtom = environmentAtomList("web-schedule-page-tasks", (environmentId) =>
  serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);
const workflowsAtom = environmentAtomList("web-schedule-page-workflows", (environmentId) =>
  serverEnvironment.workflowsLive({ environmentId, input: {} }),
);
const workflowFilesAtom = environmentAtomList("web-schedule-page-workflow-files", (environmentId) =>
  serverEnvironment.workflowDefinition({ environmentId, input: {} }),
);

const localTimeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY_MS = 86_400_000;
const addDays = (dayStart: number, days: number) => {
  const date = new Date(dayStart);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
};
const mondayOf = (dayStart: number) => addDays(dayStart, -((new Date(dayStart).getDay() + 6) % 7));

function rangeFor(view: View, anchor: number) {
  if (view === "day") return { start: anchor, end: addDays(anchor, 1) };
  if (view === "week") {
    const start = mondayOf(anchor);
    return { start, end: addDays(start, 7) };
  }
  const date = new Date(anchor);
  const start = mondayOf(new Date(date.getFullYear(), date.getMonth(), 1).getTime());
  return { start, end: addDays(start, 42) };
}

function step(view: View, anchor: number, dir: 1 | -1) {
  const date = new Date(anchor);
  if (view === "month") return new Date(date.getFullYear(), date.getMonth() + dir, 1).getTime();
  return addDays(anchor, (view === "week" ? 7 : 1) * dir);
}

export function SchedulePage() {
  const gt = useGT();
  const messages = useMessages();
  const locale = useLocale();
  const navigate = useNavigate();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const connectedIds = useConnectedEnvironmentIds();
  const configs = useServerConfigs();
  const queries = useAtomValue(tasksAtom(environmentIdsKey(connectedIds)));
  const workflowQueries = useAtomValue(workflowsAtom(environmentIdsKey(connectedIds)));
  const workflowFiles = useAtomValue(workflowFilesAtom(environmentIdsKey(connectedIds)));
  const [view, setView] = useState<View>("month");
  const [anchor, setAnchor] = useState(() => startOfLocalDay(Date.now()));
  const now = Date.parse(useNowMinute());
  const today = startOfLocalDay(now);

  const entries = connectedIds.flatMap((environmentId, index) => {
    const data = AsyncResult.getOrElse(queries[index]!, () => null);
    const timeZone = data?.timeZone ?? localTimeZone;
    const profiles = configs.get(environmentId)?.settings.yokais ?? [];
    const tasks = (data?.tasks ?? []).map((task) => ({
      environmentId,
      series: `task:${task.id}`,
      title: task.title,
      times: task,
      timeZone,
      yokai:
        task.threadId === null
          ? undefined
          : profiles.find((profile) => profile.threadId === task.threadId),
      source: { taskId: task.id },
    }));
    const workflows = AsyncResult.getOrElse(workflowQueries[index]!, () => undefined);
    const scheduled = (workflows?.workflows ?? []).flatMap((workflow) =>
      (workflow.schedules ?? []).map((schedule, order) => ({
        environmentId,
        series: `workflow:${order}:${workflow.name}`,
        title: workflow.name,
        times: workflowScheduleTimes(schedule, now),
        timeZone,
        yokai: undefined,
        source: { workflow: workflow.name },
      })),
    );
    return [...tasks, ...scheduled];
  });
  const runsIn = (start: number, end: number) =>
    entries
      .flatMap(({ times, timeZone, ...entry }) =>
        expandOccurrences(times, start, end, timeZone).map(({ at, everyMs }): Run => ({
          ...entry,
          key: `${entry.environmentId}:${entry.series}:${at}`,
          at,
          everyMs,
          schedule: times.schedule,
        })),
      )
      .toSorted((a, b) => a.at - b.at);

  const range = rangeFor(view, anchor);
  const byDay = new Map<number, Run[]>();
  for (const run of runsIn(range.start, range.end)) {
    const day = startOfLocalDay(run.at);
    byDay.set(day, [...(byDay.get(day) ?? []), run]);
  }
  const seenCollapsed = new Set<string>();
  const upcoming = runsIn(now, now + 14 * DAY_MS)
    .filter((run) => {
      if (run.everyMs === undefined) return true;
      const series = `${run.environmentId}:${run.series}`;
      if (seenCollapsed.has(series)) return false;
      seenCollapsed.add(series);
      return true;
    })
    .slice(0, 8);
  const webhookCount = entries.filter(
    ({ times }) => times.enabled && times.schedule.type === "webhook",
  ).length;

  const timeOf = (run: Run) => {
    if (run.everyMs !== undefined)
      return scheduleLabel(run.schedule, timestampFormat, undefined, null, messages, locale);
    const date = new Date(run.at);
    return formatTimeOfDay(
      `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`,
      timestampFormat,
    );
  };
  const openRun = (run: Run) => {
    if ("taskId" in run.source) {
      void navigate({
        to: "/settings/scheduled-tasks",
        search: { environmentId: run.environmentId, taskId: run.source.taskId },
      });
      return;
    }
    const name = run.source.workflow;
    const loaded = workflowFiles[connectedIds.indexOf(run.environmentId)];
    const files = loaded ? AsyncResult.getOrElse(loaded, () => undefined)?.files : undefined;
    const file = files?.find((item) => item.workflows.some((id) => id.startsWith(`${name}@`)));
    void navigate({
      to: "/workflows",
      search: {
        env: run.environmentId,
        ...(file === undefined
          ? {}
          : readCanvas(file.source)
            ? { builder: true, file: file.name }
            : { definitions: true, file: file.name }),
      },
    });
  };
  const dayFormat = (options: Intl.DateTimeFormatOptions, ms: number) =>
    new Intl.DateTimeFormat(locale, options).format(ms);
  const label =
    view === "month"
      ? dayFormat({ month: "long", year: "numeric" }, anchor)
      : view === "day"
        ? dayFormat({ weekday: "long", month: "long", day: "numeric", year: "numeric" }, anchor)
        : `${dayFormat({ month: "short", day: "numeric" }, range.start)} – ${dayFormat({ month: "short", day: "numeric", year: "numeric" }, addDays(range.end, -1))}`;
  const weekdayNames = Array.from({ length: 7 }, (_, i) =>
    dayFormat({ weekday: "short" }, new Date(2024, 0, 1 + i).getTime()),
  );
  const empty = entries.length === 0;

  const runLine = (run: Run, compact: boolean) => (
    <button
      key={run.key}
      type="button"
      onClick={() => openRun(run)}
      className={cn(
        "flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        compact ? "px-1 py-0.5 text-xs" : "rounded-lg border px-3 py-2 text-sm",
      )}
    >
      {!compact && run.yokai ? (
        <YokaiAvatar color={run.yokai.chatColor ?? null} size="list" />
      ) : null}
      {"workflow" in run.source ? (
        <WorkflowIcon aria-label={gt("Workflow")} className="size-3 shrink-0 text-info" />
      ) : (
        <span
          className="size-1.5 shrink-0 rounded-full bg-primary"
          style={run.yokai?.chatColor ? { backgroundColor: run.yokai.chatColor } : undefined}
        />
      )}
      <span className="shrink-0 text-muted-foreground tabular-nums">{timeOf(run)}</span>
      <span className="min-w-0 flex-1 truncate">{run.title}</span>
      {!compact ? (
        <span className="shrink-0 text-xs text-muted-foreground">
          {run.yokai?.name ??
            scheduleLabel(run.schedule, timestampFormat, undefined, null, messages, locale)}
        </span>
      ) : null}
    </button>
  );

  const dayList = (days: number[]) => (
    <div className="flex flex-col gap-4">
      {days.map((day) => (
        <section key={day} className="flex flex-col gap-1.5">
          {view !== "day" ? (
            <h3 className="text-xs font-medium text-muted-foreground">
              {dayFormat({ weekday: "long", month: "short", day: "numeric" }, day)}
            </h3>
          ) : null}
          {(byDay.get(day) ?? []).map((run) => runLine(run, false))}
          {(byDay.get(day) ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <T>No runs</T>
            </p>
          ) : null}
        </section>
      ))}
    </div>
  );

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(range.start, i));
  const monthDays = Array.from({ length: 42 }, (_, i) => addDays(range.start, i));

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <h1 className="flex-1 truncate text-sm font-medium">
          <T>Schedule</T>
        </h1>
        <span className="truncate text-xs text-muted-foreground">
          <T>
            Times in <Var>{localTimeZone}</Var>
          </T>
        </span>
      </WorkspacePageHeader>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="compact" onClick={() => setAnchor(today)}>
              <T>Today</T>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={gt("Previous")}
              onClick={() => setAnchor(step(view, anchor, -1))}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={gt("Next")}
              onClick={() => setAnchor(step(view, anchor, 1))}
            >
              <ChevronRightIcon />
            </Button>
            <h2 className="flex-1 text-sm font-medium">{label}</h2>
            <ToggleGroup
              value={[view]}
              onValueChange={(next) => next[0] && setView(next[0] as View)}
              aria-label={gt("View")}
            >
              <Toggle value="day">
                <T>Day</T>
              </Toggle>
              <Toggle value="week">
                <T>Week</T>
              </Toggle>
              <Toggle value="month">
                <T>Month</T>
              </Toggle>
            </ToggleGroup>
            <Button size="compact" render={<Link to="/settings/scheduled-tasks" />}>
              <PlusIcon />
              <T>New scheduled task</T>
            </Button>
          </div>
          {empty ? (
            <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
              <T>No scheduled tasks yet. Create one to see its runs here.</T>
            </p>
          ) : null}
          {view === "day" ? (
            dayList([anchor])
          ) : (
            <>
              <div className="md:hidden">{dayList([anchor])}</div>
              <div
                className="hidden min-h-0 flex-1 grid-cols-7 gap-1.5 md:grid"
                style={{
                  gridTemplateRows:
                    view === "month" ? "auto repeat(6, minmax(5.5rem, 1fr))" : "auto 1fr",
                }}
              >
                {weekdayNames.map((name) => (
                  <div key={name} className="px-1 text-xs font-medium text-muted-foreground">
                    {name}
                  </div>
                ))}
                {(view === "week" ? weekDays : monthDays).map((day) => {
                  const runs = byDay.get(day) ?? [];
                  const shown = view === "month" ? runs.slice(0, 3) : runs;
                  const inMonth = new Date(day).getMonth() === new Date(anchor).getMonth();
                  return (
                    <div
                      key={day}
                      className={cn(
                        "flex min-w-0 flex-col gap-0.5 rounded-lg border p-1",
                        view === "week" && "min-h-40",
                        view === "month" && !inMonth && "opacity-50",
                        day === today && "border-primary bg-primary/5",
                      )}
                    >
                      <span
                        className={cn(
                          "px-1 text-xs",
                          day === today ? "font-semibold text-primary" : "text-muted-foreground",
                        )}
                      >
                        {new Date(day).getDate()}
                      </span>
                      {shown.map((run) => runLine(run, true))}
                      {runs.length > shown.length ? (
                        <button
                          type="button"
                          className="cursor-pointer px-1 text-left text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            setAnchor(day);
                            setView("day");
                          }}
                        >
                          {gt("+{count} more", { count: runs.length - shown.length })}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <aside className="hidden w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l p-4 lg:flex">
          <h2 className="text-sm font-medium">
            <T>Upcoming runs</T>
          </h2>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <T>Nothing scheduled in the next two weeks.</T>
            </p>
          ) : (
            upcoming.map((run) => (
              <button
                key={run.key}
                type="button"
                onClick={() => openRun(run)}
                className="flex cursor-pointer items-center gap-2 rounded-lg p-1 text-left hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {run.yokai ? (
                  <YokaiAvatar color={run.yokai.chatColor ?? null} />
                ) : "workflow" in run.source ? (
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-info/12 text-info"
                  >
                    <WorkflowIcon className="size-4" />
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                  >
                    <CalendarClockIcon className="size-4" />
                  </span>
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm">{run.title}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {formatUpcomingTimestamp(
                      new Date(run.at).toISOString(),
                      timestampFormat,
                      now,
                      undefined,
                      messages,
                    )}{" "}
                    ·{" "}
                    {scheduleLabel(
                      run.schedule,
                      timestampFormat,
                      undefined,
                      null,
                      messages,
                      locale,
                    )}
                  </span>
                </span>
              </button>
            ))
          )}
          {webhookCount > 0 ? (
            <p className="text-xs text-muted-foreground">
              {gt("{count, plural, one {{count} webhook task} other {{count} webhook tasks}}", {
                count: webhookCount,
              })}
            </p>
          ) : null}
        </aside>
      </div>
    </SidebarInset>
  );
}
