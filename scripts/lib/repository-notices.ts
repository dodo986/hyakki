import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

export const stageRepositoryNotices = Effect.fn("stageRepositoryNotices")(function* (input: {
  readonly repoRoot: string;
  readonly directory: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.copyFile(
    path.join(input.repoRoot, "LICENSE.md"),
    path.join(input.directory, "LICENSE.md"),
  );
  yield* fs.copyFile(
    path.join(input.repoRoot, "NOTICE.md"),
    path.join(input.directory, "NOTICE.md"),
  );
});
