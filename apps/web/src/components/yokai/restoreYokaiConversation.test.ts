import { ThreadId } from "@hyakki/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { restoreYokaiConversation } from "./restoreYokaiConversation";

describe("opening an archived Yokai conversation", () => {
  const threadId = ThreadId.make("kappa");
  it("restores the linked conversation and reports restoration failure", async () => {
    const unarchive = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const input = {
      threadId,
      loadArchived: async () => [{ id: threadId }],
      currentThreadId: () => threadId,
      unarchive,
    };
    expect(await restoreYokaiConversation(input)).toBe("ready");
    expect(await restoreYokaiConversation(input)).toBe("failed");
    expect(unarchive).toHaveBeenCalledTimes(2);
  });
  it("does not restore a stale link or an unrelated archived conversation", async () => {
    const unarchive = vi.fn().mockResolvedValue(true);
    expect(
      await restoreYokaiConversation({
        threadId,
        loadArchived: async () => [{ id: threadId }],
        currentThreadId: () => null,
        unarchive,
      }),
    ).toBe("changed");
    expect(
      await restoreYokaiConversation({
        threadId,
        loadArchived: async () => [{ id: ThreadId.make("other") }],
        currentThreadId: () => threadId,
        unarchive,
      }),
    ).toBe("ready");
    expect(unarchive).not.toHaveBeenCalled();
  });
  it("does not open a conversation whose Yokai changed while restoration was pending", async () => {
    let linked: typeof threadId | null = threadId;
    const outcome = await restoreYokaiConversation({
      threadId,
      loadArchived: async () => [{ id: threadId }],
      currentThreadId: () => linked,
      unarchive: async () => {
        linked = null;
        return true;
      },
    });
    expect(outcome).toBe("changed");
  });
});
