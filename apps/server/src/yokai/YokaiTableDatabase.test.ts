import { describe, expect, it } from "vite-plus/test";
import { YokaiTableDatabase } from "./YokaiTableDatabase.ts";

describe("Yokai table database", () => {
  it("claims created tables, shares rows, restricts schema changes, and forgets removed tables", () => {
    const db = new YokaiTableDatabase(":memory:");
    const run = (yokaiId: string, sql: string, mode: "read" | "write" = "write") =>
      db.run({ yokaiId, mode, sql, parameters: [] });
    try {
      run("kappa", "CREATE TABLE tasks (id INTEGER, title TEXT)");
      expect(db.list()).toMatchObject([{ name: "tasks", owner: "kappa" }]);
      run("tengu", "INSERT INTO tasks VALUES (1, 'hello')");
      expect(run("tengu", "SELECT id, title FROM tasks", "read")).toEqual({
        columns: ["id", "title"],
        rows: [[1, "hello"]],
        truncated: false,
      });
      expect(() => run("tengu", "DROP TABLE tasks")).toThrow();
      expect(() => run("kappa", "SELECT 1; DROP TABLE tasks", "read")).toThrow();
      expect(db.list()).toHaveLength(1);
      run("kappa", "DROP TABLE tasks");
      expect(db.list()).toEqual([]);
      run("tengu", "CREATE TABLE tasks (id INTEGER)");
      expect(db.list()).toMatchObject([{ name: "tasks", owner: "tengu" }]);
    } finally {
      db.close();
    }
  });
  it("bounds returned rows and blocks mutations in reads", () => {
    const db = new YokaiTableDatabase(":memory:");
    try {
      const result = db.run({
        yokaiId: "kappa",
        mode: "read",
        sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x + 1 FROM n WHERE x < 201) SELECT x FROM n",
        parameters: [],
      });
      expect(result).toMatchObject({ truncated: true });
      expect("rows" in result && result.rows).toHaveLength(200);
      const large = db.run({
        yokaiId: "kappa",
        mode: "read",
        sql: "SELECT hex(randomblob(600000))",
        parameters: [],
      });
      expect(large).toMatchObject({ rows: [], truncated: true });
      expect(() =>
        db.run({ yokaiId: "kappa", mode: "read", sql: "CREATE TABLE t (x)", parameters: [] }),
      ).toThrow();
    } finally {
      db.close();
    }
  });
});
