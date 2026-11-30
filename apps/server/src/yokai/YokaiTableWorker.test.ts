// @effect-diagnostics nodeBuiltinImport:off -- the process test owns its temporary directory.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeChildProcess from "node:child_process";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { runYokaiTableWorker } from "./YokaiTableWorker.ts";

describe("Yokai table worker", () => {
  it("persists data, stops a runaway query, and opens the same database afterwards", async () => {
    const directory = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-yokai-tables-"));
    const filename = NodePath.join(directory, "tables.sqlite");
    const run = (mode: "read" | "write", sql: string, timeout?: number) =>
      runYokaiTableWorker(
        filename,
        { type: "run", input: { yokaiId: "kappa", mode, sql, parameters: [] } },
        timeout,
      );
    try {
      await run("write", "CREATE TABLE tasks (id INTEGER)");
      await run("write", "INSERT INTO tasks VALUES (42)");
      await expect(
        run(
          "read",
          "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n) SELECT sum(x) FROM n",
          200,
        ),
      ).rejects.toThrow("timed out");
      await expect(
        run(
          "write",
          "INSERT INTO tasks WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n) SELECT x FROM n",
          200,
        ),
      ).rejects.toThrow("timed out");
      await expect(run("read", "SELECT id FROM tasks")).resolves.toEqual({
        columns: ["id"],
        rows: [[42]],
        truncated: false,
      });
      await expect(runYokaiTableWorker(filename, { type: "list" })).resolves.toMatchObject([
        { name: "tasks", owner: "kappa" },
      ]);
      const child = NodeChildProcess.spawn(
        process.execPath,
        [NodeURL.fileURLToPath(new URL("../bin.ts", import.meta.url)), "__yokai-table-worker"],
        {
          stdio: ["ignore", "ignore", "ignore", "ipc"],
          serialization: "advanced",
        },
      );
      const reply = new Promise((resolve) => child.once("message", resolve));
      const closed = new Promise((resolve) => child.once("close", resolve));
      child.send({ filename, request: { type: "list" } });
      expect(await reply).toMatchObject({
        ok: true,
        value: [{ name: "tasks", owner: "kappa" }],
      });
      await closed;
    } finally {
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
  });
});
