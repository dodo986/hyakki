import { EnvironmentId, ThreadId } from "@hyakki/contracts";
import { expect, it } from "vite-plus/test";
import { yokaiSearchScope } from "./yokaiSearchScope";

it("searches only supported environments with Yokai conversations", () => {
  const supported = EnvironmentId.make("environment:supported");
  const old = EnvironmentId.make("environment:old");
  const empty = EnvironmentId.make("environment:empty");
  const thread = ThreadId.make("thread:yokai");
  expect(
    yokaiSearchScope([
      { id: supported, supportsThreadFilter: true, threads: [thread] },
      { id: old, supportsThreadFilter: false, threads: [thread] },
      { id: empty, supportsThreadFilter: true, threads: [] },
    ]),
  ).toEqual({
    environmentIds: [supported],
    threadIdsByEnvironment: { [supported]: [thread] },
    unavailable: true,
  });
  expect(
    yokaiSearchScope([{ id: old, supportsThreadFilter: false, threads: [] }]).unavailable,
  ).toBe(false);
});
