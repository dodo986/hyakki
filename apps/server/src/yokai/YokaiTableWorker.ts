// @effect-diagnostics nodeBuiltinImport:off globalTimers:off -- the worker isolates synchronous SQLite and bounds execution time.
import * as NodeChildProcess from "node:child_process";
import * as NodeSea from "node:sea";
import type * as NodeSqlite from "node:sqlite";
import { makeYokaiTableDatabase } from "./YokaiTableDatabase.ts";
import { makeYokaiTableAuthorizer, YOKAI_TABLE_OWNERS } from "./YokaiTablePolicy.ts";
import { serveYokaiTableProcess } from "./YokaiTableWorkerProcess.ts";

const source = `
const sqlite = require("node:sqlite");
const makeAuthorizer = (${makeYokaiTableAuthorizer.toString()});
const makeDatabase = (${makeYokaiTableDatabase.toString()});
const ownersTable = ${JSON.stringify(YOKAI_TABLE_OWNERS)};
const Database = makeDatabase(sqlite, makeAuthorizer(sqlite, ownersTable), ownersTable);
(${serveYokaiTableProcess.toString()})(Database, process);
`;

export type YokaiTableRequest =
  | { readonly type: "list" }
  | { readonly type: "catalog" }
  | {
      readonly type: "run";
      readonly input: {
        readonly yokaiId: string;
        readonly mode: "read" | "write";
        readonly sql: string;
        readonly parameters: ReadonlyArray<NodeSqlite.SQLInputValue>;
        readonly expectedTable?: {
          readonly name: string;
          readonly sql: string | null;
          readonly owner: string | null;
        };
      };
    };

export function runYokaiTableWorker(
  filename: string,
  request: YokaiTableRequest,
  timeoutMs = 5_000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const worker = NodeChildProcess.spawn(
      process.execPath,
      NodeSea.isSea() ? ["__yokai-table-worker"] : ["--max-old-space-size=64", "-e", source],
      {
        stdio: ["ignore", "ignore", "ignore", "ipc"],
        serialization: "advanced",
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      },
    );
    let done = false;
    const finish = (error: Error | null, value?: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) {
        worker.once("close", () => reject(error));
        worker.kill("SIGKILL");
      } else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error("Table request timed out.")), timeoutMs);
    worker.once("message", (message: { ok: boolean; value?: unknown; message?: string }) =>
      message.ok
        ? finish(null, message.value)
        : finish(new Error(message.message ?? "Table request failed.")),
    );
    worker.once("error", (error) => finish(error));
    worker.once("exit", () => finish(new Error("Table worker stopped.")));
    worker.send({ filename, request }, (error) => {
      if (error) finish(error);
    });
  });
}
