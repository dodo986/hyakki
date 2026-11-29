import { describe, expect, it } from "vite-plus/test";
import { reviewResultIsComplete } from "./code.ts";

describe("review check exit status", () => {
  it("accepts only complete review checks while leaving other operations unchanged", () => {
    expect(reviewResultIsComplete("review-check", { status: "complete" })).toBe(true);
    for (const result of [
      null,
      [],
      {},
      { status: "incomplete" },
      { status: "error" },
      "complete",
    ]) {
      expect(reviewResultIsComplete("review-check", result)).toBe(false);
    }
    expect(reviewResultIsComplete("find", null)).toBe(true);
  });
});
