import * as NodeSqlite from "node:sqlite";
import { describe, expect, it } from "vite-plus/test";
import { YOKAI_TABLE_OWNERS, yokaiTableAuthorizer } from "./YokaiTablePolicy.ts";

describe("Yokai table SQL policy", () => {
  it("allows shared row access while reserving schema changes for each table's owner", () => {
    const db = new NodeSqlite.DatabaseSync(":memory:");
    try {
      db.exec(
        `CREATE TABLE ${YOKAI_TABLE_OWNERS} (name TEXT, owner TEXT); CREATE TABLE tasks (id TEXT)`,
      );
      db.setAuthorizer(
        yokaiTableAuthorizer({
          mode: "write",
          yokaiId: "kappa",
          owners: new Map([["tasks", "tengu"]]),
        }),
      );
      db.exec("INSERT INTO tasks VALUES ('one')");
      expect(db.prepare("SELECT * FROM tasks").all()).toHaveLength(1);
      expect(() => db.exec("DROP TABLE tasks")).toThrow();
      expect(() => db.exec("ALTER TABLE tasks ADD COLUMN name TEXT")).toThrow();
      expect(() => db.exec("CREATE INDEX task_idx ON tasks(id)")).toThrow();
      expect(() => db.prepare(`SELECT * FROM ${YOKAI_TABLE_OWNERS}`)).toThrow();
      expect(() => db.exec("ATTACH DATABASE ':memory:' AS other")).toThrow();
      expect(() => db.exec("PRAGMA writable_schema = ON")).toThrow();
      expect(() => db.exec("CREATE TRIGGER t AFTER INSERT ON tasks BEGIN SELECT 1; END")).toThrow();
      db.setAuthorizer(
        yokaiTableAuthorizer({
          mode: "write",
          yokaiId: "tengu",
          owners: new Map([["tasks", "tengu"]]),
        }),
      );
      db.exec("ALTER TABLE tasks ADD COLUMN name TEXT");
      db.exec("CREATE INDEX task_idx ON tasks(id)");
      db.exec("DROP TABLE tasks");
    } finally {
      db.close();
    }
  });
  it("does not allow changes from read-only calls", () => {
    const db = new NodeSqlite.DatabaseSync(":memory:");
    try {
      db.exec("CREATE TABLE tasks (id TEXT)");
      db.setAuthorizer(yokaiTableAuthorizer({ mode: "read", yokaiId: "kappa", owners: new Map() }));
      expect(db.prepare("SELECT * FROM tasks").all()).toEqual([]);
      expect(() => db.exec("INSERT INTO tasks VALUES ('one')")).toThrow();
      expect(() => db.exec("CREATE TABLE another (id TEXT)")).toThrow();
    } finally {
      db.close();
    }
  });
});
