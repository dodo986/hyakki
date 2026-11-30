import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, YokaiTableInfo } from "@hyakki/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

type Target = { environmentId: EnvironmentId; yokaiId: string };

function keyed<T>(values: ReadonlyArray<T>) {
  const seen = new Map<string, number>();
  return values.map((value) => {
    const text = JSON.stringify(value);
    const count = seen.get(text) ?? 0;
    seen.set(text, count + 1);
    return { value, key: `${text}:${count}` };
  });
}

export function YokaiTables({ target, canDelete }: { target: Target; canDelete: boolean }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="min-h-11 justify-center"
      >
        <Text className="text-base font-hyakki-medium text-foreground">{gt("Tables")}</Text>
      </Pressable>
      {open ? <TableList target={target} canDelete={canDelete} /> : null}
    </View>
  );
}

function TableList({ target, canDelete }: { target: Target; canDelete: boolean }) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiTables({
      environmentId: target.environmentId,
      input: { yokaiId: target.yokaiId },
    }),
  );
  const permitted = useAtomValue(
    serverEnvironment.removeYokaiTable.permissionAtom(target.environmentId),
  );
  const remove = useAtomCommand(serverEnvironment.removeYokaiTable, { reportFailure: false });
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deleteTable = async (table: YokaiTableInfo) => {
    setBusy(true);
    const result = await remove({
      environmentId: target.environmentId,
      input: { yokaiId: target.yokaiId, table },
    });
    setBusy(false);
    if (result._tag === "Success") {
      setSelected(null);
      query.refresh();
    } else Dialog.alert(gt("Could not delete the table. Refresh and try again."));
  };
  return (
    <View className="gap-3">
      <Text className="text-xs text-foreground-muted">
        {gt("Tables are shared between Yokais in this environment.")}
      </Text>
      {query.isPending && !query.data ? (
        <Text className="text-sm text-foreground-muted">{gt("Loading tables…")}</Text>
      ) : null}
      {query.error ? <Text className="text-sm text-foreground-muted">{query.error}</Text> : null}
      {query.isSuccess && query.data?.length === 0 ? (
        <Text className="text-sm text-foreground-muted">{gt("No tables yet.")}</Text>
      ) : null}
      {query.data?.map((table) => (
        <View key={table.name} className="gap-2 rounded-xl bg-card p-3">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: selected === table.name }}
            onPress={() => setSelected(selected === table.name ? null : table.name)}
          >
            <Text className="font-hyakki-medium text-foreground">{table.name}</Text>
          </Pressable>
          {selected === table.name ? (
            <>
              <TablePreview target={target} name={table.name} />
              {canDelete && permitted ? (
                <Button
                  label={gt("Delete table")}
                  tone="secondary"
                  disabled={busy}
                  onPress={() =>
                    Dialog.alert(
                      gt("Delete table {name}?", { name: table.name }),
                      gt("This removes its rows for every Yokai."),
                      [
                        { text: gt("Cancel"), style: "cancel" },
                        {
                          text: gt("Delete"),
                          style: "destructive",
                          onPress: () => void deleteTable(table),
                        },
                      ],
                    )
                  }
                />
              ) : null}
            </>
          ) : null}
        </View>
      ))}
      <Button
        label={gt("Refresh")}
        tone="secondary"
        disabled={busy || query.isPending}
        onPress={query.refresh}
      />
    </View>
  );
}

function TablePreview({ target, name }: { target: Target; name: string }) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiTablePreview({
      environmentId: target.environmentId,
      input: { yokaiId: target.yokaiId, name },
    }),
  );
  return (
    <View className="gap-2">
      {query.isPending && !query.data ? (
        <Text className="text-xs text-foreground-muted">{gt("Loading rows…")}</Text>
      ) : null}
      {query.error ? <Text className="text-xs text-foreground-muted">{query.error}</Text> : null}
      {query.data?.rows.length === 0 ? (
        <Text className="text-xs text-foreground-muted">{gt("No rows yet.")}</Text>
      ) : null}
      {keyed(query.data?.rows.slice(0, 20) ?? []).map(({ value: row, key }) => (
        <View key={key} className="gap-1 border-t border-border pt-2">
          {keyed(row).map(({ value, key: cellKey }, index) => (
            <Text key={cellKey} className="text-xs text-foreground">
              {query.data?.columns[index]}: {value === null ? "NULL" : String(value)}
            </Text>
          ))}
        </View>
      ))}
      {query.data && (query.data.truncated || query.data.rows.length > 20) ? (
        <Text className="text-xs text-foreground-muted">{gt("Showing a limited preview.")}</Text>
      ) : null}
    </View>
  );
}
