import {
  AuthOrchestrationReadScope,
  type EnvironmentId,
  type YokaiProfile,
  type YokaiTableInfo,
} from "@hyakki/contracts";
import { useAtomValue } from "@effect/atom-react";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, Table2Icon } from "lucide-react";
import { useState } from "react";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { requestConfirmDialog } from "../../confirmDialog";
import { Button } from "../ui/button";

function keyed<T>(values: ReadonlyArray<T>) {
  const seen = new Map<string, number>();
  return values.map((value) => {
    const text = JSON.stringify(value);
    const count = seen.get(text) ?? 0;
    seen.set(text, count + 1);
    return { value, key: `${text}:${count}` };
  });
}

export function YokaiTables({
  environmentId,
  yokaiId,
  profiles,
  canDeleteTables,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  profiles: ReadonlyArray<YokaiProfile>;
  canDeleteTables: boolean;
}) {
  const [open, setOpen] = useState(false);
  const canRead = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  if (!canRead) return null;
  return (
    <details
      className="group border-b border-border text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <Table2Icon className="size-4 shrink-0 text-muted-foreground" />
        <T>Tables</T>
        <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      {open ? (
        <TableList
          environmentId={environmentId}
          yokaiId={yokaiId}
          profiles={profiles}
          canDeleteTables={canDeleteTables}
        />
      ) : null}
    </details>
  );
}

function TableList({
  environmentId,
  yokaiId,
  profiles,
  canDeleteTables,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  profiles: ReadonlyArray<YokaiProfile>;
  canDeleteTables: boolean;
}) {
  const gt = useGT();
  const remove = useAtomCommand(serverEnvironment.removeYokaiTable);
  const permitted = useAtomValue(serverEnvironment.removeYokaiTable.permissionAtom(environmentId));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiTables({ environmentId, input: { yokaiId } }),
  );
  const deleteTable = async (table: YokaiTableInfo) => {
    const confirmed = await (requestConfirmDialog(
      gt("Delete table {name}? This removes its rows for every Yokai.", { name: table.name }),
      { variant: "destructive" },
    ) ?? Promise.resolve(false));
    if (!confirmed) return;
    setBusy(true);
    const result = await remove({ environmentId, input: { yokaiId, table } });
    setBusy(false);
    setFailed(result._tag !== "Success");
    query.refresh();
  };
  return (
    <div className="space-y-2 border-t border-border p-3">
      <p className="text-xs text-muted-foreground">
        <T>Tables are shared between Yokais in this environment.</T>
      </p>
      <div className="flex justify-end">
        <Button
          size="sm"
          variant="ghost"
          disabled={query.isPending || busy}
          onClick={query.refresh}
        >
          <T>Refresh</T>
        </Button>
      </div>
      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          <T>Could not delete the table. Refresh and try again.</T>
        </p>
      ) : null}
      {query.isPending && !query.data ? (
        <p className="text-xs text-muted-foreground">
          <T>Loading tables…</T>
        </p>
      ) : null}
      {query.error ? (
        <p role="alert" className="text-xs text-destructive">
          {query.error}
        </p>
      ) : null}
      {query.isSuccess && query.data?.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          <T>No tables yet.</T>
        </p>
      ) : null}
      {query.data?.map((table) => (
        <TableEntry
          key={table.name}
          table={table}
          owner={
            table.owner === null
              ? null
              : (profiles.find((profile) => profile.id === table.owner)?.name ??
                gt("Removed Yokai"))
          }
          environmentId={environmentId}
          yokaiId={yokaiId}
          onDelete={canDeleteTables && permitted ? () => void deleteTable(table) : undefined}
          busy={busy}
        />
      ))}
    </div>
  );
}

function TableEntry({
  table,
  owner,
  environmentId,
  yokaiId,
  onDelete,
  busy,
}: {
  table: YokaiTableInfo;
  owner: string | null;
  environmentId: EnvironmentId;
  yokaiId: string;
  onDelete: (() => void) | undefined;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const gt = useGT();
  return (
    <details
      className="group/table rounded-md border border-border"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-2 py-2 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{table.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {table.rowCount != null
              ? gt("{count, plural, one {{count} row} other {{count} rows}}", {
                  count: table.rowCount,
                })
              : gt("Row count unavailable")}
            {owner ? ` · ${owner}` : null}
          </span>
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground group-open/table:rotate-90" />
      </summary>
      {open ? (
        <>
          <TablePreview environmentId={environmentId} yokaiId={yokaiId} name={table.name} />
          {onDelete ? (
            <div className="flex justify-end p-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={onDelete}>
                <T>Delete table</T>
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </details>
  );
}

function TablePreview({
  environmentId,
  yokaiId,
  name,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  name: string;
}) {
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiTablePreview({ environmentId, input: { yokaiId, name } }),
  );
  return (
    <div className="space-y-2 border-t border-border p-2">
      {query.isPending && !query.data ? (
        <p className="text-xs text-muted-foreground">
          <T>Loading rows…</T>
        </p>
      ) : null}
      {query.error ? (
        <p role="alert" className="text-xs text-destructive">
          {query.error}
        </p>
      ) : null}
      {query.data ? (
        <>
          {query.data.rows.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              <T>No rows yet.</T>
            </p>
          ) : null}
          <div className="max-h-56 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr>
                  {keyed(query.data.columns).map(({ value: column, key }) => (
                    <th key={key} className="border-b border-border px-2 py-1 font-medium">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {keyed(query.data.rows).map(({ value: row, key }) => (
                  <tr key={key}>
                    {keyed(row).map(({ value, key }) => (
                      <td
                        key={key}
                        className="max-w-48 border-b border-border px-2 py-1 break-words"
                      >
                        {value === null ? "NULL" : String(value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {query.data.truncated ? (
            <p className="text-xs text-muted-foreground">
              <T>Showing a limited preview.</T>
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
