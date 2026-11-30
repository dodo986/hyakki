import { ProjectId } from "@hyakki/contracts";
import { describe, expect, it } from "vite-plus/test";
import { yokaiSettingsPatch } from "./yokai-settings.logic";

describe("mobile Yokai settings edits", () => {
  it("sends only changed fields so another device's edits are preserved", () => {
    const profile = {
      id: "kappa",
      name: "Kappa",
      role: "Research",
      description: "",
      instructions: "Cite sources",
      projectId: ProjectId.make("project"),
      threadId: null,
      modelSelection: null,
    };
    expect(
      yokaiSettingsPatch(profile, {
        ...profile,
        name: " Tengu ",
        systemPrompt: "",
        chatColor: null,
        browserAccess: true,
        deviceAccess: true,
        memoryEnabled: true,
        skills: [],
      }),
    ).toEqual({
      id: "kappa",
      name: "Tengu",
    });
  });

  it("can set and clear a chat color", () => {
    const profile = {
      id: "kappa",
      name: "Kappa",
      role: "Research",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: null,
      modelSelection: null,
      chatColor: "#4699fe",
    };
    const draft = {
      ...profile,
      systemPrompt: "",
      browserAccess: true,
      deviceAccess: true,
      memoryEnabled: true,
      skills: [],
    };
    expect(yokaiSettingsPatch(profile, { ...draft, chatColor: "#f75d59" })).toEqual({
      id: "kappa",
      chatColor: "#f75d59",
    });
    expect(yokaiSettingsPatch(profile, { ...draft, chatColor: null })).toEqual({
      id: "kappa",
      chatColor: null,
    });
  });
});
