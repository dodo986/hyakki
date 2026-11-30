import type { ProjectId, ScheduledTask, ThreadId } from "@hyakki/contracts";

export function routinesForYokai<T extends Pick<ScheduledTask, "threadId" | "projectId">>(
  tasks: ReadonlyArray<T>,
  threadId: ThreadId,
  projectId: ProjectId,
): ReadonlyArray<T> {
  return tasks.filter((task) => task.threadId === threadId && task.projectId === projectId);
}
