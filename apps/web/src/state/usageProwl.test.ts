import {
  USAGE_CONTRACT_VERSION,
  type EnvironmentId,
  type UsageDay,
  type UsageSummary,
} from "@hyakki/contracts";
import { describe, expect, it } from "vite-plus/test";
import { mergeAnsweredUsage, type EnvironmentUsageStatus } from "./usage.ts";

const summary: UsageSummary = {
  contractVersion: USAGE_CONTRACT_VERSION,
  readAt: "2026-08-07T00:00:00Z",
  timeZone: "UTC",
  sinceDay: "2026-08-01" as UsageDay,
  untilDay: "2026-08-31" as UsageDay,
  buckets: [],
  sources: [],
  pricing: { status: "fresh", source: "litellm", fetchedAt: null, knownModels: 0 },
  scanDurationMs: 1,
  prowlSavings: [{ day: "2026-08-07" as UsageDay, estimatedTokens: 50 }],
};
const status = (id: string, value: UsageSummary | null): EnvironmentUsageStatus => ({
  environmentId: id as EnvironmentId,
  label: id,
  isPending: value === null,
  isConnected: true,
  canReadDiagnostics: true,
  error: null,
  summary: value,
});

describe("selected environment Prowl savings", () => {
  it("suppresses a partial total while a selected environment is missing", () => {
    expect(mergeAnsweredUsage([status("one", summary), status("two", null)]).prowlSavings).toEqual(
      [],
    );
  });
  it("distinguishes empty measured savings from unavailable savings", () => {
    expect(
      mergeAnsweredUsage([status("one", { ...summary, prowlSavings: [] })]).prowlSavingsAvailable,
    ).toBe(true);
    expect(mergeAnsweredUsage([status("one", null)]).prowlSavingsAvailable).toBe(false);
    expect(
      mergeAnsweredUsage([
        status("one", summary),
        status("two", { ...summary, prowlSavings: undefined }),
      ]).prowlSavingsAvailable,
    ).toBe(false);
  });
  it("marks savings unavailable when an arbitrary bucket filter is applied", () => {
    expect(mergeAnsweredUsage([status("one", summary)], () => true).prowlSavingsAvailable).toBe(
      false,
    );
  });
  it("keeps the total when the missing environment was not selected", () => {
    expect(mergeAnsweredUsage([status("one", summary)]).estimatedProwlTokens).toBe(50);
  });
});
