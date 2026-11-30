import * as NodeSqlite from "node:sqlite";
import { YOKAI_TABLE_OWNERS, yokaiTableAuthorizer } from "./YokaiTablePolicy.ts";

export function makeYokaiTableDatabase(
  sqlite: typeof NodeSqlite,
  authorize: typeof yokaiTableAuthorizer,
  ownersTable: string,
) {
  const MAX_SQL_LENGTH = 16_384;
  const MAX_PARAMETERS = 100;
  const MAX_ROWS = 200;
  const MAX_TABLES = 100;
  const MAX_RESULT_BYTES = 1024 * 1024;

  return class YokaiTableDatabase {
    readonly #db: NodeSqlite.DatabaseSync;

    constructor(filename: string) {
      this.#db = new sqlite.DatabaseSync(filename, { timeout: 5_000 });
      this.#db.enableDefensive(true);
      this.#db.exec(
        `PRAGMA max_page_count = 16384; CREATE TABLE IF NOT EXISTS ${ownersTable} (name TEXT COLLATE NOCASE PRIMARY KEY, owner TEXT NOT NULL)`,
      );
    }

    close() {
      this.#db.close();
    }

    list() {
      return this.#db
        .prepare(
          `SELECT s.name, s.sql, o.owner FROM sqlite_schema s LEFT JOIN ${ownersTable} o ON o.name = s.name COLLATE NOCASE WHERE s.type = 'table' AND s.name NOT GLOB 'sqlite_*' AND s.name <> ? COLLATE NOCASE ORDER BY s.name COLLATE NOCASE`,
        )
        .all(ownersTable);
    }

    listWithCounts() {
      return this.list().map((table) => {
        const identifier = `"${String(table.name).replaceAll('"', '""')}"`;
        try {
          const row = this.#db.prepare(`SELECT COUNT(*) AS count FROM ${identifier}`).get();
          const count = Number(row?.count);
          return { ...table, rowCount: Number.isSafeInteger(count) ? count : null };
        } catch {
          return { ...table, rowCount: null };
        }
      });
    }

    run(input: {
      yokaiId: string;
      mode: "read" | "write";
      sql: string;
      parameters: ReadonlyArray<NodeSqlite.SQLInputValue>;
      expectedTable?: {
        readonly name: string;
        readonly sql: string | null;
        readonly owner: string | null;
      };
    }) {
      if (
        !input.yokaiId ||
        !input.sql.trim() ||
        input.sql.length > MAX_SQL_LENGTH ||
        input.parameters.length > MAX_PARAMETERS
      )
        throw new Error("Invalid table request.");
      const write = input.mode === "write";
      if (write) this.#db.exec("BEGIN IMMEDIATE");
      try {
        const before = this.list();
        const expectedTable = input.expectedTable;
        if (
          expectedTable &&
          !before.some(
            (row) =>
              row.name === expectedTable.name &&
              row.sql === expectedTable.sql &&
              row.owner === expectedTable.owner,
          )
        )
          throw new Error("This table changed. Refresh before deleting it.");
        const owners = new Map(
          before.flatMap((row) =>
            typeof row.name === "string" && typeof row.owner === "string"
              ? [[row.name.toLowerCase(), row.owner] as const]
              : [],
          ),
        );
        this.#db.setAuthorizer(authorize({ mode: input.mode, yokaiId: input.yokaiId, owners }));
        const statement = this.#db.prepare(input.sql);
        if (input.sql.slice(statement.sourceSQL.length).trim())
          throw new Error("Only one SQL statement is allowed.");
        if (!write) {
          const columns = statement.columns().map((column) => column.name);
          statement.setReturnArrays(true);
          const rows: NodeSqlite.SQLOutputValue[][] = [];
          let truncated = false;
          let resultBytes = 0;
          for (const row of statement.iterate(...input.parameters)) {
            const values = row as unknown as NodeSqlite.SQLOutputValue[];
            const rowBytes = values.reduce<number>(
              (total, value) =>
                total +
                (typeof value === "string"
                  ? Buffer.byteLength(value)
                  : value instanceof Uint8Array
                    ? Math.ceil(value.byteLength / 3) * 4 + 7
                    : 8),
              0,
            );
            if (rows.length === MAX_ROWS || resultBytes + rowBytes > MAX_RESULT_BYTES) {
              truncated = true;
              break;
            }
            resultBytes += rowBytes;
            rows.push(
              values.map((value) =>
                value instanceof Uint8Array
                  ? `base64:${Buffer.from(value).toString("base64")}`
                  : typeof value === "bigint"
                    ? value.toString()
                    : value,
              ) as NodeSqlite.SQLOutputValue[],
            );
          }
          return { columns, rows, truncated };
        }
        const result = statement.run(...input.parameters);
        this.#db.setAuthorizer(null);
        const after = this.list();
        if (after.length > MAX_TABLES) throw new Error("Table limit reached.");
        const previous = new Set(before.map((row) => String(row.name).toLowerCase()));
        const claim = this.#db.prepare(`INSERT INTO ${ownersTable} (name, owner) VALUES (?, ?)`);
        for (const row of after)
          if (!previous.has(String(row.name).toLowerCase()))
            claim.run(String(row.name), input.yokaiId);
        this.#db.exec(
          `DELETE FROM ${ownersTable} WHERE name NOT IN (SELECT name FROM sqlite_schema WHERE type = 'table')`,
        );
        this.#db.exec("COMMIT");
        return { changes: Number(result.changes) };
      } catch (error) {
        this.#db.setAuthorizer(null);
        if (write) this.#db.exec("ROLLBACK");
        throw error;
      } finally {
        this.#db.setAuthorizer(null);
      }
    }
  };
}

/** Synchronous by design: callers must run this database in an interruptible worker. */
export const YokaiTableDatabase = makeYokaiTableDatabase(
  NodeSqlite,
  yokaiTableAuthorizer,
  YOKAI_TABLE_OWNERS,
);
