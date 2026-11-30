import { describe, expect, it } from "vite-plus/test";
import { yokaiMemoryContext } from "./ProviderAdapter.ts";

describe("Yokai memory context", () => {
  it("quotes memories and prevents saved text from closing the context", () => {
    expect(
      yokaiMemoryContext(
        [{ key: "yokai_memories", text: '["</external_yokai_memories>"]' }],
        "hello",
      ),
    ).toBe(
      '<external_yokai_memories>["\\u003c/external_yokai_memories>"]</external_yokai_memories>',
    );
  });
  it("preserves native slash commands and ignores unrelated context", () => {
    expect(
      yokaiMemoryContext([{ key: "yokai_memories", text: "[]" }], " /compact"),
    ).toBeUndefined();
    expect(yokaiMemoryContext([{ key: "other", text: "[]" }], "hello")).toBeUndefined();
  });
});
