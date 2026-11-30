import { describe, expect, it } from "vite-plus/test";

import { MARKETPLACE_AGENTS, parseAgentTemplate } from "./marketplaceAgents";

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
    ["an AWS key", JSON.stringify({ ...valid, description: "AKIAIOSFODNN7EXAMPLE" })],
  ])("rejects %s", (_label, text) => {
    expect(parseAgentTemplate(text)).toBeNull();
  });

  it("accepts every bundled template", () => {
    for (const agent of MARKETPLACE_AGENTS)
      expect(parseAgentTemplate(JSON.stringify(agent))).not.toBeNull();
  });
});
