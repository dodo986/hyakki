import { EnvironmentId, ProjectId, ThreadId, DEFAULT_SERVER_SETTINGS } from "@hyakki/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  yokaiHistoryFilters,
  yokaiThreadKey,
  yokaiThreadProfiles,
  yokaisNeedingSetup,
} from "./yokai-thread-profiles.logic";

const profile = {
  id: "one",
  name: "Kappa",
  role: "Researcher",
  description: "",
  instructions: "",
  projectId: ProjectId.make("project"),
  threadId: ThreadId.make("thread"),
  modelSelection: null,
};

describe("mobile Yokai conversation identity", () => {
  it("exposes unstarted and conflicting Yokais for setup without mixing environments", () => {
    const other = { ...profile, id: "two" };
    const unstarted = { ...profile, id: "three", threadId: null };
    expect(yokaisNeedingSetup([profile, other, unstarted])).toEqual([profile, other, unstarted]);
    expect(yokaisNeedingSetup([profile, unstarted])).toEqual([unstarted]);
    expect(yokaisNeedingSetup([profile, unstarted], new Set())).toEqual([profile, unstarted]);
    expect(yokaisNeedingSetup([profile, unstarted], new Set([profile.threadId]))).toEqual([
      unstarted,
    ]);
  });
  it("scopes filtered history to supported environments and identifies older servers", () => {
    const first = EnvironmentId.make("first");
    const second = EnvironmentId.make("second");
    const configs = new Map([
      [
        first,
        {
          settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
          environment: { capabilities: { shellOlderSettledThreadFilter: true } },
        },
      ],
      [
        second,
        {
          settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
          environment: { capabilities: {} },
        },
      ],
    ]);
    const result = yokaiHistoryFilters(configs, "include");
    expect(result.filters.get(first)).toEqual({ mode: "include", threadIds: [profile.threadId] });
    expect(result.filters.has(second)).toBe(false);
    expect(result.unsupported.has(second)).toBe(true);
    expect(yokaiHistoryFilters(configs, "exclude").filters.get(first)?.mode).toBe("exclude");
  });
  it("carries the selected color only for its own unambiguous environment", () => {
    const first = EnvironmentId.make("first");
    const second = EnvironmentId.make("second");
    const result = yokaiThreadProfiles(
      new Map([
        [
          first,
          {
            settings: {
              ...DEFAULT_SERVER_SETTINGS,
              yokais: [{ ...profile, chatColor: "#4699fe" }],
            },
          },
        ],
        [
          second,
          {
            settings: {
              ...DEFAULT_SERVER_SETTINGS,
              yokais: [
                { ...profile, chatColor: "#f75d59" },
                { ...profile, id: "other" },
              ],
            },
          },
        ],
      ]),
    );
    expect(result.get(yokaiThreadKey(first, ThreadId.make("thread")))?.chatColor).toBe("#4699fe");
    expect(result.get(yokaiThreadKey(second, ThreadId.make("thread")))?.chatColor).toBeUndefined();
  });
  it("scopes names to their environment and avoids choosing an ambiguous owner", () => {
    const first = EnvironmentId.make("first");
    const second = EnvironmentId.make("second");
    const result = yokaiThreadProfiles(
      new Map([
        [first, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
        [
          second,
          {
            settings: {
              ...DEFAULT_SERVER_SETTINGS,
              yokais: [profile, { ...profile, id: "two", name: "Tengu" }],
            },
          },
        ],
      ]),
    );
    expect(result.get(yokaiThreadKey(first, ThreadId.make("thread")))).toEqual({
      id: profile.id,
      name: "Kappa",
      role: "Researcher",
    });
    expect(result.get(yokaiThreadKey(second, ThreadId.make("thread")))).toEqual({
      name: "",
      role: "",
    });
    expect(result.has(yokaiThreadKey(first, ThreadId.make("ordinary")))).toBe(false);
    expect(yokaiThreadKey(EnvironmentId.make("a:b"), ThreadId.make("c"))).not.toBe(
      yokaiThreadKey(EnvironmentId.make("a"), ThreadId.make("b:c")),
    );
  });
});
