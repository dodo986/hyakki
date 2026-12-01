import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { IsoDateTime, NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const LibraryVisibility = Schema.Literals(["public", "private"]);
export type LibraryVisibility = typeof LibraryVisibility.Type;

export const LibraryItemKind = Schema.Literals(["document", "rule", "image", "file"]);
export type LibraryItemKind = typeof LibraryItemKind.Type;

/** Which parts of the library an agent may read. Yokais and workflows default to "public". */
export const LibraryAccess = Schema.Literals(["none", "public", "private", "all"]);
export type LibraryAccess = typeof LibraryAccess.Type;
export const DEFAULT_LIBRARY_ACCESS: LibraryAccess = "public";

export const libraryAccessAllows = (access: LibraryAccess, visibility: LibraryVisibility) =>
  access === "all" || access === visibility;

/** Also the item's attachment id: `{ _tag: "attachment", attachmentId: id }` mints its URL. */
export const LibraryItemId = TrimmedNonEmptyString.check(Schema.isMaxLength(256));

const LibraryItemName = TrimmedNonEmptyString.check(Schema.isMaxLength(200));
const LibraryItemDescription = Schema.String.check(Schema.isMaxLength(4000));

export const LibraryItem = Schema.Struct({
  id: LibraryItemId,
  name: LibraryItemName,
  kind: LibraryItemKind,
  visibility: LibraryVisibility,
  description: LibraryItemDescription.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
  mimeType: TrimmedNonEmptyString.check(Schema.isMaxLength(100)),
  sizeBytes: NonNegativeInt,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type LibraryItem = typeof LibraryItem.Type;

export const LibraryListInput = Schema.Struct({});
export const LibraryListResult = Schema.Struct({ items: Schema.Array(LibraryItem) });
export type LibraryListResult = typeof LibraryListResult.Type;

/** Adds a pending upload (`attachments.createUploadUrl` with `type: "file"`) to the library. */
export const LibraryAddInput = Schema.Struct({
  attachmentId: TrimmedNonEmptyString.check(Schema.isMaxLength(256)),
  name: LibraryItemName,
  mimeType: TrimmedNonEmptyString.check(Schema.isMaxLength(100)),
  /** Inferred from the type when absent: images are "image", text and PDFs "document". */
  kind: Schema.optionalKey(LibraryItemKind),
  visibility: LibraryVisibility,
  description: Schema.optionalKey(LibraryItemDescription),
});
export type LibraryAddInput = typeof LibraryAddInput.Type;

export const LibraryUpdateInput = Schema.Struct({
  id: LibraryItemId,
  name: Schema.optionalKey(LibraryItemName),
  kind: Schema.optionalKey(LibraryItemKind),
  visibility: Schema.optionalKey(LibraryVisibility),
  description: Schema.optionalKey(LibraryItemDescription),
});
export type LibraryUpdateInput = typeof LibraryUpdateInput.Type;

export const LibraryDeleteInput = Schema.Struct({ id: LibraryItemId });
export type LibraryDeleteInput = typeof LibraryDeleteInput.Type;

export class LibraryError extends Schema.TaggedError<LibraryError>()("LibraryError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}
