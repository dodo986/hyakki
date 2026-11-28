import { describe, expect, it } from "vite-plus/test";

import {
  HYAKKI_MCP_TOOL_NAMES,
  resolveHyakkiMcpSummaryAction,
  resolveHyakkiMcpToolDefinition,
  resolveHyakkiMcpToolPresentation,
} from "./hyakkiMcpToolPresentation.ts";

describe("resolveHyakkiMcpToolPresentation", () => {
  it("recognizes every Hyakki tool across provider prefixes and completion suffixes", () => {
    for (const tool of HYAKKI_MCP_TOOL_NAMES) {
      const presentation = resolveHyakkiMcpToolPresentation(tool);
      for (const prefix of [
        "mcp__hyakki__",
        "mcp__hyakki__",
        "mcp__hyakki__",
        "Hyakki-code.",
        "hyakki.",
        "hyakki-direct.",
        "mcp__hyakki_direct__",
        "hyakki/",
        "hyakki:",
        "mcp_hyakki_",
        "Hyakki ",
        "hyakki · ",
      ]) {
        expect(resolveHyakkiMcpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolveHyakkiMcpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });

  it("matches OpenCode 2's per-thread server names, whose thread ids hold underscores", () => {
    expect(
      resolveHyakkiMcpToolPresentation("hyakki-thread_opencode2-adapter_delegate_task")
        ?.displayName,
    ).toBe("Delegate a child task");
    expect(
      resolveHyakkiMcpToolPresentation("hyakki-thread_opencode2-adapter_not_a_tool"),
    ).toBeNull();
  });
});

describe("resolveHyakkiMcpToolDefinition", () => {
  it("labels an action tool call as the action it ran", () => {
    expect(
      resolveHyakkiMcpToolDefinition("mcp__hyakki__preview_act", { action: "type" })?.labels,
    ).toEqual(resolveHyakkiMcpToolDefinition("preview_type")?.labels);
    expect(
      resolveHyakkiMcpToolDefinition("hyakki_thread_transfer", { action: "fork" })?.displayName,
    ).toBe(resolveHyakkiMcpToolDefinition("hyakki_thread_fork")?.displayName);
    expect(resolveHyakkiMcpToolDefinition("preview_act", { action: "unknown" })?.labels[2]).toBe(
      "Used",
    );
  });
});

describe("resolveHyakkiMcpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(resolveHyakkiMcpSummaryAction("mcp__hyakki__hyakki_queue", { action: "list" })).toBe(
      "queue-list",
    );
    expect(resolveHyakkiMcpSummaryAction("hyakki_queue", { action: "edit" })).toBe("queue-edit");
    expect(resolveHyakkiMcpSummaryAction("hyakki_thread_transfer", { action: "status" })).toBe(
      "thread-transfers",
    );
    expect(resolveHyakkiMcpSummaryAction("hyakki_thread_configure", {})).toBe(
      "thread-configuration",
    );
    expect(resolveHyakkiMcpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolveHyakkiMcpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});
