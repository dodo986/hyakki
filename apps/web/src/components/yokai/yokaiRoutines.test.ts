import { ProjectId, ThreadId } from "@hyakki/contracts";
import { describe, expect, it } from "vite-plus/test";
import { routinesForYokai } from "./yokaiRoutines";

describe("Yokai routines", () => {
  it("shows only schedules for the selected conversation and project", () => {
    const projectId = ProjectId.make("project");
    const threadId = ThreadId.make("yokai-thread");
    const tasks = [
      { id: "mine", projectId, threadId },
      { id: "other-yokai", projectId, threadId: ThreadId.make("other") },
      { id: "other-project", projectId: ProjectId.make("other"), threadId },
      { id: "unbound", projectId, threadId: null },
    ];
    expect(routinesForYokai(tasks, threadId, projectId).map((task) => task.id)).toEqual(["mine"]);
  });
});
