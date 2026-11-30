import { ProjectId, ThreadId } from "@hyakki/contracts";
import { describe, expect, it } from "vite-plus/test";
import { allowedFolderPathsForThread } from "./YokaiFolderPolicy.ts";

describe("Yokai folder policy", () => {
  it("fails closed when multiple profiles claim the same thread", () => {
    const threadId = ThreadId.make("thread:one");
    const profile = {
      id: "one",
      name: "One",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId,
      modelSelection: null,
      workspaceFolderPaths: ["/allowed"],
    };
    expect(
      allowedFolderPathsForThread({ yokais: [profile, { ...profile, id: "two" }] }, threadId),
    ).toEqual([]);
    expect(allowedFolderPathsForThread({ yokais: [profile] }, threadId)).toEqual(["/allowed"]);
    expect(allowedFolderPathsForThread({ yokais: [] }, threadId)).toBeUndefined();
  });
});
