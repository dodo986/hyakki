import { describe, expect, it } from "vite-plus/test";

import { expandOccurrences, workflowScheduleTimes } from "./scheduleOccurrences";

const base = { enabled: true, createdAt: "2020-01-01T00:00:00.000Z" } as const;
const day = (d: number, h = 0, m = 0) => new Date(2026, 5, d, h, m).getTime();
const local = new Intl.DateTimeFormat().resolvedOptions().timeZone;

describe("expandOccurrences", () => {
  it("lists hourly intervals inside the range", () => {
    const out = expandOccurrences(
      { ...base, schedule: { type: "interval", everyMs: 3_600_000 } },
      day(1),
      day(2),
      local,
    );
    expect(out).toHaveLength(24);
  });

  it("collapses short intervals to one chip a day", () => {
    const out = expandOccurrences(
      { ...base, schedule: { type: "interval", everyMs: 300_000 } },
      day(1),
      day(4),
      local,
    );
    expect(out.map((o) => o.everyMs)).toEqual([300_000, 300_000, 300_000]);
  });

  it("honors fixed_time weekdays", () => {
    // June 1 2026 is a Monday.
    const out = expandOccurrences(
      { ...base, schedule: { type: "fixed_time", timeOfDay: "08:30", weekdays: [1, 3] } },
      day(1),
      day(8),
      local,
    );
    expect(out.map((o) => o.at)).toEqual([day(1, 8, 30), day(3, 8, 30)]);
  });

  it("clips once to the range and skips paused tasks", () => {
    const once = {
      ...base,
      schedule: { type: "once", runAt: new Date(day(5, 9)).toISOString() },
    } as const;
    expect(expandOccurrences(once, day(1), day(5), local)).toEqual([]);
    expect(expandOccurrences(once, day(5), day(6), local)).toEqual([{ at: day(5, 9) }]);
    expect(expandOccurrences({ ...once, enabled: false }, day(5), day(6), local)).toEqual([]);
  });

  it("places fixed times on the server's clock, not the browser's", () => {
    const start = Date.UTC(2026, 0, 5);
    const utc = expandOccurrences(
      { ...base, schedule: { type: "fixed_time", timeOfDay: "08:00" } },
      start,
      start + 2 * 86_400_000,
      "UTC",
    );
    expect(utc.map((o) => o.at)).toEqual([Date.UTC(2026, 0, 5, 8), Date.UTC(2026, 0, 6, 8)]);
    const tokyo = expandOccurrences(
      { ...base, schedule: { type: "fixed_time", timeOfDay: "08:00" } },
      start,
      start + 86_400_000,
      "Asia/Tokyo",
    );
    // 08:00 in Tokyo is 23:00 UTC the day before.
    expect(tokyo.map((o) => o.at)).toEqual([Date.UTC(2026, 0, 5, 23)]);
  });

  it("draws a workflow's daily schedule from now on, on the server's clock", () => {
    const start = Date.UTC(2026, 0, 5);
    const now = Date.UTC(2026, 0, 6, 12);
    const times = workflowScheduleTimes(
      { schedule: { type: "fixed_time", timeOfDay: "08:00" }, nextAt: "2026-01-06T23:00:00.000Z" },
      now,
    );
    // 08:00 in Tokyo is 23:00 UTC the day before; runs before now never show.
    expect(
      expandOccurrences(times, start, start + 4 * 86_400_000, "Asia/Tokyo").map((o) => o.at),
    ).toEqual([Date.UTC(2026, 0, 6, 23), Date.UTC(2026, 0, 7, 23), Date.UTC(2026, 0, 8, 23)]);
  });

  it("counts a workflow's interval from its next time, even one already past", () => {
    const now = day(2, 10);
    const every = { type: "interval", everyMs: 6 * 3_600_000 } as const;
    const ahead = workflowScheduleTimes(
      { schedule: every, nextAt: new Date(day(2, 13)).toISOString() },
      now,
    );
    expect(expandOccurrences(ahead, day(1), day(3), local).map((o) => o.at)).toEqual([
      day(2, 13),
      day(2, 19),
    ]);
    const stale = workflowScheduleTimes(
      { schedule: every, nextAt: new Date(day(1, 7)).toISOString() },
      now,
    );
    expect(expandOccurrences(stale, day(1), day(3), local).map((o) => o.at)).toEqual([
      day(2, 13),
      day(2, 19),
    ]);
    const unseen = workflowScheduleTimes({ schedule: every }, now);
    expect(expandOccurrences(unseen, day(1), day(3), local).map((o) => o.at)).toEqual([
      day(2, 10),
      day(2, 16),
      day(2, 22),
    ]);
  });
});
