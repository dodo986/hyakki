import type { ThreadId } from "@hyakki/contracts";

export function uniqueYokaiForThread<T extends { readonly threadId: ThreadId | null }>(
  profiles: ReadonlyArray<T> | undefined,
  threadId: ThreadId,
): T | undefined {
  const matches = profiles?.filter((profile) => profile.threadId === threadId);
  return matches?.length === 1 ? matches[0] : undefined;
}
