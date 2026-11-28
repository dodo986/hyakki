import { expect, it } from "vite-plus/test";

import { resolveFeedbackSubject } from "./FeedbackReport.ts";

it.each([
  "hyakki_feedback",
  "mcp__hyakki__hyakki_feedback",
  "mcp__hyakki-direct__hyakki_feedback",
  "hyakki.hyakki_feedback",
  "hyakki-direct.hyakki_feedback",
])("accepts the registered feedback tool as %s", (subject) => {
  expect(resolveFeedbackSubject(subject, ["hyakki_feedback"])).toBe("hyakki_feedback");
});

it.each(["mcp__other__hyakki_feedback", "hyakki.unregistered_tool"])(
  "rejects a different server or unregistered tool: %s",
  (subject) => {
    expect(resolveFeedbackSubject(subject, ["hyakki_feedback"])).toBeUndefined();
  },
);
