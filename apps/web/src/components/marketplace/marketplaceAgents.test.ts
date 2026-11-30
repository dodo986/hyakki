import { describe, expect, it } from "vite-plus/test";

import { agentTemplateJson, MARKETPLACE_AGENTS, parseAgentTemplate } from "./marketplaceAgents";

const valid = { name: "Scribe", role: "Writes", description: "d", instructions: "Be brief." };

describe("parseAgentTemplate", () => {
  it("accepts a valid template", () => {
    expect(parseAgentTemplate(JSON.stringify({ ...valid, chatColor: "#4699fe" }))).toMatchObject({
      name: "Scribe",
    });
  });

  it.each([
    ["not json", "{nope"],
    ["missing name", JSON.stringify({ ...valid, name: "" })],
    ["a blank name", JSON.stringify({ ...valid, name: "   " })],
    ["bad color", JSON.stringify({ ...valid, chatColor: "blue" })],
    ["a GitHub token", JSON.stringify({ ...valid, instructions: "use ghp_abcdef123456" })],
    ["an oversized system prompt", JSON.stringify({ ...valid, systemPrompt: "x".repeat(8001) })],
    ["an empty model family", JSON.stringify({ ...valid, modelPreference: { family: "" } })],
    ["a non-boolean capability", JSON.stringify({ ...valid, memoryEnabled: "yes" })],
    ["a secret in the system prompt", JSON.stringify({ ...valid, systemPrompt: "key sk-abc123" })],
    ["an AWS key", JSON.stringify({ ...valid, description: "AKIAIOSFODNN7EXAMPLE" })],
  ])("rejects %s", (_label, text) => {
    expect(parseAgentTemplate(text)).toBeNull();
  });

  it("accepts every bundled template", () => {
    for (const agent of MARKETPLACE_AGENTS)
      expect(parseAgentTemplate(JSON.stringify(agent))).not.toBeNull();
  });

  it("ships every bundled template fully configured within schema limits", () => {
    for (const agent of MARKETPLACE_AGENTS) {
      expect(agent.instructions.length).toBeLessThanOrEqual(2000);
      expect(agent.systemPrompt.length).toBeGreaterThan(1500);
      expect(agent.systemPrompt.length).toBeLessThanOrEqual(8000);
      expect(agent.modelPreference.family).toBeTruthy();
    }
  });

  it("round-trips the new fields through the share format", () => {
    const json = agentTemplateJson({
      id: "a",
      name: "Scribe",
      role: "Writes",
      description: "d",
      instructions: "Be brief.",
      systemPrompt: "Long prompt",
      memoryEnabled: true,
      browserAccess: false,
      computerAccess: false,
      projectId: "p",
      threadId: null,
      modelSelection: { instanceId: "claude", model: "claude-opus-5-5" },
    } as never);
    expect(parseAgentTemplate(json)).toMatchObject({
      systemPrompt: "Long prompt",
      memoryEnabled: true,
      browserAccess: false,
      computerAccess: false,
      modelPreference: { family: "claude-opus-5-5" },
    });
  });
});
