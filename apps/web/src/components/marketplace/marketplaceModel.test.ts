import { describe, expect, it } from "vite-plus/test";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { pickPreferredModel } from "./marketplaceModel";

const entry = (
  instanceId: string,
  driverKind: string,
  slugs: string[],
  overrides: Partial<ProviderInstanceEntry> = {},
) =>
  ({
    instanceId,
    driverKind,
    enabled: true,
    isAvailable: true,
    status: "ready",
    models: slugs.map((slug) => ({ slug, name: slug, isCustom: false, capabilities: null })),
    ...overrides,
  }) as unknown as ProviderInstanceEntry;

describe("pickPreferredModel", () => {
  const entries = [
    entry("codex", "codex", ["gpt-5.5"]),
    entry("claude", "claudeAgent", ["claude-sonnet-5-5", "claude-opus-5-5"]),
  ];

  it("prefers the requested provider and family", () => {
    expect(pickPreferredModel(entries, { provider: "claudeAgent", family: "opus" })).toEqual({
      instanceId: "claude",
      model: "claude-opus-5-5",
    });
  });

  it("falls back to another provider with a matching family", () => {
    expect(pickPreferredModel(entries, { provider: "claudeAgent", family: "gpt-5" })).toEqual({
      instanceId: "codex",
      model: "gpt-5.5",
    });
  });

  it("returns null when nothing matches or the provider is unusable", () => {
    expect(pickPreferredModel(entries, { family: "haiku" })).toBeNull();
    expect(
      pickPreferredModel(
        [entry("claude", "claudeAgent", ["claude-opus-5-5"], { enabled: false })],
        {
          family: "opus",
        },
      ),
    ).toBeNull();
    expect(pickPreferredModel(entries, undefined)).toBeNull();
  });
});
