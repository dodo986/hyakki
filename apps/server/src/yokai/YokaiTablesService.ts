import {
  YokaiTableInfo,
  YokaiTableQueryResult,
  YokaiTableRunResult,
  YokaiTablesError,
  type ThreadId,
} from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import { runYokaiTableWorker, type YokaiTableRequest } from "./YokaiTableWorker.ts";

const isYokaiTablesError = Schema.is(YokaiTablesError);
const decodeTables = Schema.decodeUnknownEffect(Schema.Array(YokaiTableInfo));
const decodePreview = Schema.decodeUnknownEffect(YokaiTableQueryResult);
const decodeRunResult = Schema.decodeUnknownEffect(YokaiTableRunResult);

export class YokaiTablesService extends Context.Service<
  YokaiTablesService,
  {
    readonly ownerForThread: (threadId: ThreadId) => Effect.Effect<string, YokaiTablesError>;
    readonly preview: (
      yokaiId: string,
      name: string,
    ) => Effect.Effect<YokaiTableQueryResult, YokaiTablesError>;
    readonly remove: (
      yokaiId: string,
      table: YokaiTableInfo,
    ) => Effect.Effect<void, YokaiTablesError>;
    readonly list: (
      yokaiId: string,
      threadId?: ThreadId,
    ) => Effect.Effect<ReadonlyArray<YokaiTableInfo>, YokaiTablesError>;
    readonly run: (
      input: Extract<YokaiTableRequest, { type: "run" }>["input"],
      threadId: ThreadId,
    ) => Effect.Effect<YokaiTableRunResult, YokaiTablesError>;
  }
>()("hyakki/yokai/YokaiTablesService") {}

export const layer = Layer.effect(
  YokaiTablesService,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const settings = yield* ServerSettings.ServerSettingsService;
    const path = yield* Path.Path;
    const filename = path.join(config.stateDir, "yokai-tables.sqlite");
    const failure = (reason: "not-found" | "ambiguous" | "storage", detail: string) =>
      new YokaiTablesError({ reason, detail });
    const perform = (yokaiId: string, request: YokaiTableRequest, threadId?: ThreadId) =>
      settings
        .withSettingsSnapshot((snapshot) => {
          const profile = snapshot.yokais.find((candidate) => candidate.id === yokaiId);
          if (!profile) return Effect.fail(failure("not-found", "Yokai not found."));
          if (threadId !== undefined) {
            const owners = snapshot.yokais.filter((candidate) => candidate.threadId === threadId);
            if (owners.length > 1)
              return Effect.fail(failure("ambiguous", "Conversation has multiple Yokai owners."));
            if (owners[0]?.id !== yokaiId)
              return Effect.fail(failure("not-found", "Yokai conversation not found."));
          }
          return Effect.tryPromise({
            try: () => runYokaiTableWorker(filename, request),
            catch: (cause) =>
              failure("storage", cause instanceof Error ? cause.message : "Table request failed."),
          });
        })
        .pipe(
          Effect.mapError((error) =>
            error._tag === "ServerSettingsError"
              ? failure("storage", "Settings unavailable.")
              : error,
          ),
        );
    return YokaiTablesService.of({
      ownerForThread: Effect.fn("YokaiTablesService.ownerForThread")(function* (threadId) {
        const snapshot = yield* settings.getSettings.pipe(
          Effect.mapError(() => failure("storage", "Settings unavailable.")),
        );
        const owners = snapshot.yokais.filter((profile) => profile.threadId === threadId);
        if (owners.length > 1)
          return yield* failure("ambiguous", "Conversation has multiple Yokai owners.");
        if (!owners[0]) return yield* failure("not-found", "Yokai conversation not found.");
        return owners[0].id;
      }),
      remove: Effect.fn("YokaiTablesService.remove")(function (yokaiId, table) {
        const sql = `DROP TABLE "${table.name.replaceAll('"', '""')}"`;
        return perform(yokaiId, {
          type: "run",
          input: {
            yokaiId: table.owner ?? yokaiId,
            mode: "write",
            sql,
            parameters: [],
            expectedTable: table,
          },
        }).pipe(Effect.asVoid);
      }),
      preview: Effect.fn("YokaiTablesService.preview")(function* (yokaiId, name) {
        const rawTables = yield* perform(yokaiId, { type: "catalog" });
        const tables = yield* decodeTables(rawTables).pipe(
          Effect.mapError(() => failure("storage", "Invalid table response.")),
        );
        if (!tables.some((table) => table.name === name))
          return yield* failure("not-found", "Table not found.");
        const sql = `SELECT * FROM "${name.replaceAll('"', '""')}"`;
        const result = yield* perform(yokaiId, {
          type: "run",
          input: { yokaiId, mode: "read", sql, parameters: [] },
        });
        return yield* decodePreview(result).pipe(
          Effect.mapError(() => failure("storage", "Invalid table response.")),
        );
      }),
      list: Effect.fn("YokaiTablesService.list")(function (yokaiId, threadId) {
        return perform(yokaiId, { type: "list" }, threadId).pipe(
          Effect.flatMap(decodeTables),
          Effect.mapError((error) =>
            isYokaiTablesError(error) ? error : failure("storage", "Invalid table response."),
          ),
        );
      }),
      run: Effect.fn("YokaiTablesService.run")(function (input, threadId) {
        return perform(input.yokaiId, { type: "run", input }, threadId).pipe(
          Effect.flatMap(decodeRunResult),
          Effect.mapError((error) =>
            isYokaiTablesError(error) ? error : failure("storage", "Invalid table response."),
          ),
        );
      }),
    });
  }),
);
