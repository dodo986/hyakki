import {
  type LibraryAccess,
  type LibraryAddInput,
  LibraryError,
  LibraryItem,
  type LibraryItemKind,
  type LibraryUpdateInput,
  libraryAccessAllows,
} from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { planAttachmentClaim, resolveAttachmentPathById } from "../attachmentStore.ts";
import * as ServerConfig from "../config.ts";
import * as DocumentText from "../provider/DocumentText.ts";

/** Library files are attachments with this segment, so asset URLs and uploads work unchanged. */
const LIBRARY_ATTACHMENT_SEGMENT = "library";
const MAX_ITEMS = 1_000;
// ponytail: search reads whole files; past this size an item is skipped, index it if that bites.
const MAX_SEARCH_BYTES = 8 * 1024 * 1024;

const TEXT_MIME =
  /^(text\/|application\/(json|xml|yaml|x-yaml|toml|javascript|typescript|x-sh|sql))/u;
const TEXT_EXTENSIONS = new Set(
  "md markdown txt text csv tsv json jsonl yaml yml toml xml html htm css js mjs cjs ts tsx jsx py rb go rs java kt swift c h cpp hpp cs php sh bash zsh sql ini cfg conf env log rst adoc tex graphql proto".split(
    " ",
  ),
);
const DOCUMENT_MIME = /^(text\/(markdown|plain)|application\/pdf)$/u;
const OFFICE_EXTENSIONS = new Set(["docx", "xlsx", "pptx", "odt", "ods", "odp", "rtf", "epub"]);

const extensionOf = (name: string) => name.split(".").at(-1)?.toLowerCase() ?? "";

export const inferLibraryKind = (mimeType: string, name: string): LibraryItemKind => {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (DOCUMENT_MIME.test(mime) || OFFICE_EXTENSIONS.has(extensionOf(name))) return "document";
  return "file";
};

/** How an agent can read an item: as text, as an image, or not at all. */
export const libraryReadMode = (item: Pick<LibraryItem, "mimeType" | "name">) => {
  const mime = item.mimeType.toLowerCase();
  const extension = extensionOf(item.name);
  if (mime.startsWith("image/")) return "image" as const;
  if (TEXT_MIME.test(mime) || TEXT_EXTENSIONS.has(extension)) return "text" as const;
  if (OFFICE_EXTENSIONS.has(extension) || extension === "ipynb") return "document" as const;
  if (mime === "application/pdf" || extension === "pdf") return "pdf" as const;
  return "binary" as const;
};

export interface LibrarySearchHit {
  readonly itemId: string;
  readonly name: string;
  readonly line: number;
  readonly snippet: string;
}

export class LibraryService extends Context.Service<
  LibraryService,
  {
    readonly list: Effect.Effect<ReadonlyArray<LibraryItem>>;
    /** The whole list now and after every change. */
    readonly changes: Stream.Stream<ReadonlyArray<LibraryItem>>;
    readonly add: (input: LibraryAddInput) => Effect.Effect<LibraryItem, LibraryError>;
    readonly update: (input: LibraryUpdateInput) => Effect.Effect<LibraryItem, LibraryError>;
    readonly remove: (id: string) => Effect.Effect<void, LibraryError>;
    /** The item and its file, when `access` allows it. */
    readonly resolve: (
      id: string,
      access: LibraryAccess,
    ) => Effect.Effect<{ readonly item: LibraryItem; readonly path: string }, LibraryError>;
    readonly bytes: (id: string, access: LibraryAccess) => Effect.Effect<Uint8Array, LibraryError>;
    /** Its text, for items `libraryReadMode` calls "text" or "document". */
    readonly text: (id: string, access: LibraryAccess) => Effect.Effect<string, LibraryError>;
    readonly search: (
      query: string,
      access: LibraryAccess,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<LibrarySearchHit>>;
  }
>()("hyakki/library/LibraryService") {}

const LibraryIndex = Schema.fromJsonString(Schema.Struct({ items: Schema.Array(LibraryItem) }));
const decodeIndex = Schema.decodeUnknownEffect(LibraryIndex);
const encodeIndex = Schema.encodeEffect(LibraryIndex);

const failure = (message: string) => (cause: unknown) => new LibraryError({ message, cause });

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const documents = yield* DocumentText.DocumentText;
  const indexPath = path.join(config.stateDir, "library.json");
  const initial = yield* fs.readFileString(indexPath).pipe(
    Effect.flatMap(decodeIndex),
    Effect.map((index) => index.items),
    Effect.catch((cause) =>
      fs.exists(indexPath).pipe(
        Effect.orElseSucceed(() => false),
        Effect.flatMap((exists) =>
          exists
            ? Effect.logWarning("Could not read the library index; starting empty.", { cause })
            : Effect.void,
        ),
        Effect.as([] as ReadonlyArray<LibraryItem>),
      ),
    ),
  );
  const items = yield* SubscriptionRef.make(initial);
  const lock = yield* Semaphore.make(1);

  const save = Effect.fn("LibraryService.save")(
    function* (next: ReadonlyArray<LibraryItem>) {
      const pending = `${indexPath}.part`;
      yield* fs.writeFileString(pending, yield* encodeIndex({ items: next }));
      yield* fs.rename(pending, indexPath);
      yield* SubscriptionRef.set(items, next);
    },
    Effect.mapError(failure("Could not save the library.")),
    Effect.uninterruptible,
  );

  const filePath = (id: string) =>
    resolveAttachmentPathById({ attachmentsDir: config.attachmentsDir, attachmentId: id });

  const notFound = () => new LibraryError({ message: "That library item does not exist." });

  const resolve = Effect.fn("LibraryService.resolve")(function* (
    id: string,
    access: LibraryAccess,
  ) {
    const item = (yield* SubscriptionRef.get(items)).find((entry) => entry.id === id);
    if (item === undefined || !libraryAccessAllows(access, item.visibility)) {
      return yield* notFound();
    }
    const file = filePath(item.id);
    if (file === null) return yield* notFound();
    return { item, path: file };
  });

  const text = Effect.fn("LibraryService.text")(function* (id: string, access: LibraryAccess) {
    const { item, path: file } = yield* resolve(id, access);
    const mode = libraryReadMode(item);
    if (mode === "text") {
      return yield* fs.readFileString(file).pipe(Effect.mapError(failure("Could not read it.")));
    }
    if (mode === "document") {
      const extracted = yield* documents.ensure(file);
      if (extracted !== undefined) {
        return yield* fs
          .readFileString(extracted)
          .pipe(Effect.mapError(failure("Could not read it.")));
      }
    }
    return yield* new LibraryError({
      message:
        mode === "pdf"
          ? "PDF text cannot be read here yet. Ask the user for a text or Markdown copy."
          : `"${item.name}" has no text to read.`,
    });
  });

  return LibraryService.of({
    list: SubscriptionRef.get(items),
    changes: SubscriptionRef.changes(items),
    add: Effect.fn("LibraryService.add")(function* (input) {
      return yield* lock.withPermits(1)(
        Effect.gen(function* () {
          const current = yield* SubscriptionRef.get(items);
          if (current.length >= MAX_ITEMS) {
            return yield* new LibraryError({ message: "The library is full." });
          }
          const claim = planAttachmentClaim({
            attachmentsDir: config.attachmentsDir,
            threadId: LIBRARY_ATTACHMENT_SEGMENT,
            attachmentId: input.attachmentId,
          });
          if (!claim.ok) {
            return yield* new LibraryError({ message: `Could not add the file: ${claim.reason}.` });
          }
          const info = yield* fs
            .stat(claim.currentPath)
            .pipe(Effect.mapError(failure("The uploaded file is gone.")));
          yield* fs
            .rename(claim.currentPath, claim.finalPath)
            .pipe(Effect.mapError(failure("Could not store the file.")));
          const now = DateTime.formatIso(yield* DateTime.now);
          const item: LibraryItem = {
            id: claim.finalId,
            name: input.name,
            kind: input.kind ?? inferLibraryKind(input.mimeType, input.name),
            visibility: input.visibility,
            description: input.description ?? "",
            mimeType: input.mimeType.toLowerCase(),
            sizeBytes: Number(info.size),
            createdAt: now,
            updatedAt: now,
          };
          yield* save([item, ...current]).pipe(
            Effect.tapError(() => fs.remove(claim.finalPath).pipe(Effect.ignore)),
          );
          return item;
        }),
      );
    }),
    update: Effect.fn("LibraryService.update")(function* ({ id, ...changes }) {
      return yield* lock.withPermits(1)(
        Effect.gen(function* () {
          const current = yield* SubscriptionRef.get(items);
          const existing = current.find((entry) => entry.id === id);
          if (existing === undefined) return yield* notFound();
          const item: LibraryItem = {
            ...existing,
            ...changes,
            updatedAt: DateTime.formatIso(yield* DateTime.now),
          };
          yield* save(current.map((entry) => (entry.id === id ? item : entry)));
          return item;
        }),
      );
    }),
    remove: Effect.fn("LibraryService.remove")(function* (id) {
      yield* lock.withPermits(1)(
        Effect.gen(function* () {
          const current = yield* SubscriptionRef.get(items);
          if (!current.some((entry) => entry.id === id)) return yield* notFound();
          yield* save(current.filter((entry) => entry.id !== id));
          const file = filePath(id);
          if (file !== null) {
            yield* fs.remove(file).pipe(Effect.ignore);
            yield* fs.remove(`${file}.txt`, { force: true }).pipe(Effect.ignore);
          }
        }),
      );
    }),
    resolve,
    bytes: Effect.fn("LibraryService.bytes")(function* (id, access) {
      const { path: file } = yield* resolve(id, access);
      return yield* fs.readFile(file).pipe(Effect.mapError(failure("Could not read it.")));
    }),
    text,
    search: Effect.fn("LibraryService.search")(function* (query, access, limit) {
      const terms = [...new Set(query.toLowerCase().split(/\s+/u).filter(Boolean))];
      if (terms.length === 0) return [];
      const hits: Array<LibrarySearchHit & { readonly score: number }> = [];
      for (const item of yield* SubscriptionRef.get(items)) {
        const mode = libraryReadMode(item);
        if (
          !libraryAccessAllows(access, item.visibility) ||
          (mode !== "text" && mode !== "document") ||
          item.sizeBytes > MAX_SEARCH_BYTES
        ) {
          continue;
        }
        const content = yield* text(item.id, access).pipe(Effect.orElseSucceed(() => ""));
        content.split("\n").forEach((line, index) => {
          const lower = line.toLowerCase();
          const score = terms.filter((term) => lower.includes(term)).length;
          if (score === 0) return;
          hits.push({
            itemId: item.id,
            name: item.name,
            line: index + 1,
            snippet: line.trim().slice(0, 300),
            score,
          });
        });
      }
      return hits
        .sort((left, right) => right.score - left.score)
        .slice(0, limit)
        .map(({ score: _score, ...hit }) => hit);
    }),
  });
});

export const layer = Layer.effect(LibraryService, make);
