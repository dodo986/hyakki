import * as Schema from "effect/Schema";

export const YokaiTableValue = Schema.NullOr(Schema.Union([Schema.String, Schema.Number]));
export const YokaiTableInfo = Schema.Struct({
  name: Schema.String,
  sql: Schema.NullOr(Schema.String),
  owner: Schema.NullOr(Schema.String),
  rowCount: Schema.optionalKey(Schema.NullOr(Schema.Number)),
});
export const YokaiTableQueryResult = Schema.Struct({
  columns: Schema.Array(Schema.String),
  rows: Schema.Array(Schema.Array(YokaiTableValue)),
  truncated: Schema.Boolean,
});
export const YokaiTableWriteResult = Schema.Struct({ changes: Schema.Number });
export const YokaiTableRunResult = Schema.Union([YokaiTableQueryResult, YokaiTableWriteResult]);
export type YokaiTableInfo = typeof YokaiTableInfo.Type;
export type YokaiTableQueryResult = typeof YokaiTableQueryResult.Type;
export type YokaiTableRunResult = typeof YokaiTableRunResult.Type;
export class YokaiTablesError extends Schema.TaggedError<YokaiTablesError>()("YokaiTablesError", {
  reason: Schema.Literals(["not-found", "ambiguous", "storage"]),
  detail: Schema.String,
}) {}
