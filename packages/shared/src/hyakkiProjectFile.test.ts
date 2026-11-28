import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { parseHyakkiProjectFile, HyakkiProjectFileFromJson } from "./hyakkiProjectFile.ts";

const decodeJson = Schema.decodeUnknownSync(HyakkiProjectFileFromJson);

describe("HyakkiProjectFileFromJson", () => {
  it("decodes lenient JSONC with comments and trailing commas", () => {
    const decoded = decodeJson(`{
      // team scripts
      "iconPath": "assets/logo.svg",
      "scripts": [
        { "name": "Dev", "command": "pnpm dev", "stopOnSettle": true, },
      ],
    }`);

    expect(decoded.iconPath).toBe("assets/logo.svg");
    expect(decoded.scripts?.[0]).toEqual({ name: "Dev", command: "pnpm dev", stopOnSettle: true });
  });
});

describe("parseHyakkiProjectFile", () => {
  it("reads project defaults from JSONC with a URL in a block comment", () => {
    expect(
      parseHyakkiProjectFile(`{
        /* See https://raw.githubusercontent.com/Ryoku-dev/hyakki/main/schemas/hyakki.json */
        "defaultThreadEnvMode": "worktree"
      }`),
    ).toEqual({ defaultThreadEnvMode: "worktree" });
  });
});
