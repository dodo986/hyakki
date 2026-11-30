import type { ScheduledTask, WorkflowSchedule } from "@hyakki/contracts";

export interface ScheduleOccurrence {
  readonly at: number;
  readonly everyMs?: number;
}

type ScheduleTaskTimes = Pick<ScheduledTask, "schedule" | "enabled" | "createdAt"> &
  Partial<Pick<ScheduledTask, "nextRunAt">>;

/**
 * A workflow schedule as a task's times. Its past runs are not known here, so nothing before
 * `now`, or before its next time, is drawn.
 */
export function workflowScheduleTimes(
  { schedule, nextAt }: WorkflowSchedule,
  now: number,
): ScheduleTaskTimes {
  const next = nextAt === undefined ? Number.NaN : Date.parse(nextAt);
  return {
    schedule,
    enabled: true,
    createdAt: new Date(Number.isNaN(next) ? now : Math.max(now, next)).toISOString(),
    ...(nextAt === undefined ? {} : { nextRunAt: nextAt }),
  };
}

// ponytail: an interval of at least an hour yields at most 24 rows a day, so the 42-day month grid
// needs at most 1008 per task; shorter intervals collapse to one chip per day.
const MAX_PER_TASK = 42 * 24;

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();
/** How far `timeZone`'s wall clock is ahead of UTC at `at`. */
function zoneOffset(at: number, timeZone: string): number {
  let format = zoneFormatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    zoneFormatters.set(timeZone, format);
  }
  const part = Object.fromEntries(format.formatToParts(at).map((item) => [item.type, item.value]));
  return (
    Date.UTC(+part.year!, +part.month! - 1, +part.day!, +part.hour!, +part.minute!) -
    Math.floor(at / 60_000) * 60_000
  );
}

/** The instant a wall-clock time happens in `timeZone`; the second pass settles DST edges. */
function zonedInstant(wallClockAsUtc: number, timeZone: string): number {
  const first = wallClockAsUtc - zoneOffset(wallClockAsUtc, timeZone);
  return wallClockAsUtc - zoneOffset(first, timeZone);
}
const COLLAPSE_BELOW_MS = 3_600_000;

export function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function nextLocalDay(dayStart: number): number {
  const date = new Date(dayStart);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

/** Runs of `task` in `[startMs, endMs)`; fixed times are on the server's `timeZone` clock. */
export function expandOccurrences(
  task: ScheduleTaskTimes,
  startMs: number,
  endMs: number,
  timeZone: string,
): ScheduleOccurrence[] {
  if (!task.enabled) return [];
  const { schedule } = task;
  // Runs before the task existed never happened, so they are not drawn.
  const from = Math.max(startMs, Date.parse(task.createdAt));
  if (!(from < endMs)) return [];
  if (schedule.type === "once") {
    const at = Date.parse(schedule.runAt);
    return at >= from && at < endMs ? [{ at }] : [];
  }
  if (schedule.type === "interval") {
    const { everyMs } = schedule;
    if (everyMs < COLLAPSE_BELOW_MS) {
      const out: ScheduleOccurrence[] = [];
      for (let day = startOfLocalDay(from); day < endMs && out.length < MAX_PER_TASK;) {
        out.push({ at: Math.max(day, from), everyMs });
        day = nextLocalDay(day);
      }
      return out;
    }
    const anchor = Date.parse(task.nextRunAt ?? task.createdAt);
    const out: ScheduleOccurrence[] = [];
    let at = anchor + Math.ceil((from - anchor) / everyMs) * everyMs;
    for (; at < endMs && out.length < MAX_PER_TASK; at += everyMs) out.push({ at });
    return out;
  }
  if (schedule.type === "fixed_time") {
    const [hour, minute] = schedule.timeOfDay.split(":").map(Number) as [number, number];
    const days = schedule.weekdays ?? [];
    const out: ScheduleOccurrence[] = [];
    // Walk the server's calendar days, starting a day early so a zone ahead of ours is covered.
    const first = from - 86_400_000;
    const firstWall = new Date(first + zoneOffset(first, timeZone));
    for (
      let day = Date.UTC(
        firstWall.getUTCFullYear(),
        firstWall.getUTCMonth(),
        firstWall.getUTCDate(),
      );
      out.length < MAX_PER_TASK;
      day += 86_400_000
    ) {
      const at = zonedInstant(day + (hour * 60 + minute) * 60_000, timeZone);
      if (at >= endMs) break;
      if ((days.length === 0 || days.includes(new Date(day).getUTCDay())) && at >= from)
        out.push({ at });
    }
    return out;
  }
  return [];
}
