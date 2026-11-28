import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

const Attribution = Schema.fromJsonString(
  Schema.Struct({ evaluationSources: Schema.Record(Schema.String, Schema.String) }),
);
const decodeAttribution = Schema.decodeUnknownEffect(Attribution);

export const readEvaluationSources = Effect.fn("readEvaluationSources")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const notice = yield* fs.readFileString(
    yield* path.fromFileUrl(new URL("../../NOTICE.md", import.meta.url)),
  );
  const record = notice.match(/<!-- upstream-provenance -->\s*```json\s*([\s\S]*?)```/);
  const attribution = yield* decodeAttribution(record?.[1] ?? "{}");
  return attribution.evaluationSources;
});
