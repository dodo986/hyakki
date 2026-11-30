import * as NodeSqlite from "node:sqlite";

export const YOKAI_TABLE_OWNERS = "_hyakki_yokai_table_owners";

export function makeYokaiTableAuthorizer(sqlite: typeof NodeSqlite, ownersTable: string) {
  const { constants } = sqlite;
  return function yokaiTableAuthorizer(input: {
    readonly mode: "read" | "write";
    readonly yokaiId: string;
    readonly owners: ReadonlyMap<string, string>;
  }) {
    const permitted = (table: string | null) => {
      if (!table || table.toLowerCase() === ownersTable || /^sqlite_/i.test(table)) return false;
      const owner = input.owners.get(table.toLowerCase());
      return owner === undefined || owner === input.yokaiId;
    };
    return (
      action: number,
      first: string | null,
      second: string | null,
      database: string | null,
    ) => {
      if (database !== null && database !== "main") return constants.SQLITE_DENY;
      if (first?.toLowerCase() === ownersTable) return constants.SQLITE_DENY;
      switch (action) {
        case constants.SQLITE_SELECT:
        case constants.SQLITE_READ:
        case constants.SQLITE_RECURSIVE:
          return constants.SQLITE_OK;
        case constants.SQLITE_FUNCTION:
          return second?.toLowerCase() === "load_extension"
            ? constants.SQLITE_DENY
            : constants.SQLITE_OK;
        case constants.SQLITE_INSERT:
        case constants.SQLITE_UPDATE:
        case constants.SQLITE_DELETE:
          return input.mode === "write" ? constants.SQLITE_OK : constants.SQLITE_DENY;
        case constants.SQLITE_CREATE_TABLE:
        case constants.SQLITE_DROP_TABLE:
          return input.mode === "write" && permitted(first)
            ? constants.SQLITE_OK
            : constants.SQLITE_DENY;
        case constants.SQLITE_ALTER_TABLE:
        case constants.SQLITE_CREATE_INDEX:
        case constants.SQLITE_DROP_INDEX:
          return input.mode === "write" && permitted(second)
            ? constants.SQLITE_OK
            : constants.SQLITE_DENY;
        case constants.SQLITE_REINDEX:
          return input.mode === "write" ? constants.SQLITE_OK : constants.SQLITE_DENY;
        default:
          return constants.SQLITE_DENY;
      }
    };
  };
}

export const yokaiTableAuthorizer = makeYokaiTableAuthorizer(NodeSqlite, YOKAI_TABLE_OWNERS);
