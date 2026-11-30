import { EnvironmentId, ThreadId } from "@hyakki/contracts";
import { expect, it } from "vite-plus/test";
import { excludeYokaisFromHistory, yokaiThreadKey } from "./yokaiHistory";

it("keeps thread identities separate when environment or thread ids contain colons", () => {
  expect(yokaiThreadKey(EnvironmentId.make("one:two"), ThreadId.make("three"))).not.toBe(
    yokaiThreadKey(EnvironmentId.make("one"), ThreadId.make("two:three")),
  );
});

it("filters only supported environments and deduplicates their own Yokai threads", () => {
  const first = EnvironmentId.make("first");
  const second = EnvironmentId.make("second");
  const third = EnvironmentId.make("third");
  const thread = ThreadId.make("thread");
  const scopes = [first, second, third].map((environmentId) => ({
    environmentId,
    projectIds: null,
  }));
  const config = (supported: boolean, ids: Array<typeof thread | null>) => ({
    environment: { capabilities: { shellOlderSettledThreadFilter: supported } },
    settings: { yokais: ids.map((threadId) => ({ threadId })) },
  });
  const result = excludeYokaisFromHistory(
    scopes,
    new Map([
      [first, config(true, [thread, thread, null])],
      [second, config(false, [thread])],
      [third, config(true, [])],
    ]),
  );
  expect(result).toEqual([
    {
      environmentId: first,
      projectIds: null,
      threadFilter: { mode: "exclude", threadIds: [thread] },
    },
    scopes[1],
    scopes[2],
  ]);
});
