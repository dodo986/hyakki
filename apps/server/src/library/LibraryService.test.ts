import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { createPendingAttachmentId } from "../attachmentStore.ts";
import * as ServerConfig from "../config.ts";
import * as DocumentText from "../provider/DocumentText.ts";
import * as LibraryService from "./LibraryService.ts";

const layerDependencies = Layer.mergeAll(
  ServerConfig.layerTest(process.cwd(), { prefix: "hyakki-library-" }),
  Layer.mock(DocumentText.DocumentText)({ ensure: () => Effect.undefined }),
).pipe(Layer.provideMerge(NodeServices.layer));

const upload = Effect.fn(function* (extension: string, content: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { attachmentsDir } = yield* ServerConfig.ServerConfig;
  const attachmentId = createPendingAttachmentId(extension);
  yield* fs.makeDirectory(attachmentsDir, { recursive: true });
  yield* fs.writeFileString(path.join(attachmentsDir, `${attachmentId}${extension}`), content);
  return attachmentId;
});

it.effect("adds, edits, scopes, searches and removes library items", () =>
  Effect.gen(function* () {
    const library = yield* LibraryService.LibraryService;
    const fs = yield* FileSystem.FileSystem;

    const rules = yield* library.add({
      attachmentId: yield* upload(".md", "# Rules\nAlways write tests.\nNever push to main."),
      name: "rules.md",
      mimeType: "text/markdown",
      visibility: "public",
    });
    expect(rules).toMatchObject({ kind: "document", visibility: "public", description: "" });
    expect(rules.id.startsWith("library-")).toBe(true);
    const secret = yield* library.add({
      attachmentId: yield* upload(".txt", "the deploy key lives in the vault"),
      name: "notes.txt",
      mimeType: "text/plain",
      kind: "rule",
      visibility: "private",
      description: "Deploy notes",
    });
    expect(secret.kind).toBe("rule");
    expect((yield* library.list).map((item) => item.id)).toEqual([secret.id, rules.id]);

    // The pending upload is moved, so the pending sweep never removes a library file.
    const { path } = yield* library.resolve(rules.id, "all");
    expect(yield* fs.readFileString(path)).toContain("Always write tests.");

    expect(yield* library.resolve(secret.id, "public").pipe(Effect.flip)).toMatchObject({
      _tag: "LibraryError",
    });
    expect((yield* library.resolve(secret.id, "private")).item.id).toBe(secret.id);
    expect(yield* library.text(rules.id, "none").pipe(Effect.flip)).toMatchObject({
      _tag: "LibraryError",
    });

    expect(yield* library.search("push main", "all", 10)).toEqual([
      { itemId: rules.id, name: "rules.md", line: 3, snippet: "Never push to main." },
    ]);
    expect(yield* library.search("deploy", "public", 10)).toEqual([]);
    expect(yield* library.search("deploy", "private", 10)).toEqual([
      {
        itemId: secret.id,
        name: "notes.txt",
        line: 1,
        snippet: "the deploy key lives in the vault",
      },
    ]);

    const edited = yield* library.update({
      id: secret.id,
      visibility: "public",
      name: "deploy.txt",
    });
    expect(edited).toMatchObject({ visibility: "public", name: "deploy.txt" });
    expect((yield* library.resolve(secret.id, "public")).item.name).toBe("deploy.txt");

    yield* library.remove(rules.id);
    expect(yield* fs.exists(path)).toBe(false);
    expect((yield* library.list).map((item) => item.id)).toEqual([secret.id]);
    expect(yield* library.remove(rules.id).pipe(Effect.flip)).toMatchObject({
      _tag: "LibraryError",
    });

    // A new service over the same home reads what was saved.
    const reloaded = yield* LibraryService.make;
    expect((yield* reloaded.list).map((item) => item.name)).toEqual(["deploy.txt"]);
  }).pipe(Effect.provide(LibraryService.layer.pipe(Layer.provideMerge(layerDependencies)))),
);

it("infers a kind from the type and name", () => {
  expect(LibraryService.inferLibraryKind("image/png", "a.png")).toBe("image");
  expect(LibraryService.inferLibraryKind("application/pdf", "a.pdf")).toBe("document");
  expect(LibraryService.inferLibraryKind("application/octet-stream", "a.docx")).toBe("document");
  expect(LibraryService.inferLibraryKind("application/zip", "a.zip")).toBe("file");
});

it.effect("refuses an upload that is not pending", () =>
  Effect.gen(function* () {
    const library = yield* LibraryService.LibraryService;
    const error = yield* library
      .add({
        attachmentId: "pending-nope",
        name: "x",
        mimeType: "text/plain",
        visibility: "public",
      })
      .pipe(Effect.flip);
    expect(error.message).toContain("invalid attachment id");
  }).pipe(Effect.provide(LibraryService.layer.pipe(Layer.provideMerge(layerDependencies)))),
);
