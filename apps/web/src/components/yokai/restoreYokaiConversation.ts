import type { ThreadId } from "@hyakki/contracts";

export async function restoreYokaiConversation(input: {
  threadId: ThreadId;
  loadArchived: () => Promise<ReadonlyArray<{ id: ThreadId }>>;
  currentThreadId: () => ThreadId | null | undefined;
  unarchive: () => Promise<boolean>;
}): Promise<"ready" | "changed" | "failed"> {
  const archived = await input.loadArchived();
  if (input.currentThreadId() !== input.threadId) return "changed";
  if (!archived.some((thread) => thread.id === input.threadId)) return "ready";
  const restored = await input.unarchive();
  if (input.currentThreadId() !== input.threadId) return "changed";
  return restored ? "ready" : "failed";
}
