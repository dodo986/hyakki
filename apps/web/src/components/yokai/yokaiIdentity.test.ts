import { ThreadId } from "@hyakki/contracts";
import { expect, it } from "vite-plus/test";
import { uniqueYokaiForThread } from "./yokaiIdentity";

it("only attributes a conversation to an unambiguous Yokai", () => {
  const threadId = ThreadId.make("thread");
  const profile = { id: "kappa", threadId };
  expect(uniqueYokaiForThread([profile], threadId)).toBe(profile);
  expect(uniqueYokaiForThread([profile, { id: "tengu", threadId }], threadId)).toBeUndefined();
  expect(uniqueYokaiForThread([profile], ThreadId.make("other"))).toBeUndefined();
});
