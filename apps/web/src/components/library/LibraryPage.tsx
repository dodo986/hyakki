import { useAtomValue } from "@effect/atom-react";
import { resolveAssetUrl } from "@hyakki/client-runtime/state/assets";
import {
  AuthFilesystemWriteScope,
  type EnvironmentId,
  type LibraryItem,
  type LibraryItemKind,
  type LibraryVisibility,
} from "@hyakki/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT, useMessages } from "gt-react";
import {
  BookOpenTextIcon,
  ExternalLinkIcon,
  FileIcon,
  GlobeIcon,
  ImageIcon,
  LibraryBigIcon,
  LockIcon,
  ScrollTextIcon,
  SearchIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useRef, useState, type DragEvent, type ReactNode } from "react";

import { isElectron } from "~/env";
import { formatBytes } from "../../lib/formatBytes";
import { uploadFileAttachment } from "../../lib/attachmentUploadQueue";
import { cn } from "../../lib/utils";
import { assetEnvironment } from "../../state/assets";
import { useEnvironmentHttpBaseUrl, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { readPreparedConnection, useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { useNowMinute } from "../../hooks/useNowMinute";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { SidebarInset } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import { WorkspacePageHeader } from "../WorkspacePageHeader";

type KindFilter = LibraryItemKind | "all";

const KIND_ICON: Record<LibraryItemKind, typeof FileIcon> = {
  document: BookOpenTextIcon,
  rule: ScrollTextIcon,
  image: ImageIcon,
  file: FileIcon,
};

const KIND_TONE: Record<LibraryItemKind, string> = {
  document: "bg-info/12 text-info",
  rule: "bg-warning/12 text-warning-foreground",
  image: "bg-success/12 text-success",
  file: "bg-muted text-muted-foreground",
};

interface Upload {
  readonly key: string;
  readonly name: string;
  readonly progress: number;
}

export function LibraryPage() {
  const environmentId = usePrimaryEnvironmentId();
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      {environmentId ? (
        <Library environmentId={environmentId} />
      ) : (
        <>
          <WorkspacePageHeader electron={isElectron} className="border-b">
            <h1 className="flex-1 truncate text-sm font-medium">
              <T>Library</T>
            </h1>
          </WorkspacePageHeader>
          <p className="p-6 text-sm text-muted-foreground">
            <T>Connect to a Hyakki server to use its library.</T>
          </p>
        </>
      )}
    </SidebarInset>
  );
}

function Library({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const messages = useMessages();
  const nowMs = Date.parse(`${useNowMinute()}:00.000Z`);
  const live = useAtomValue(serverEnvironment.libraryLive({ environmentId, input: {} }));
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const addItem = useAtomCommand(serverEnvironment.addLibraryItem);
  const [visibility, setVisibility] = useState<LibraryVisibility>("public");
  const [kind, setKind] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [uploads, setUploads] = useState<ReadonlyArray<Upload>>([]);
  const [dragging, setDragging] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const items = AsyncResult.getOrElse(live, () => null)?.items ?? [];
  const failed = AsyncResult.isFailure(live);
  const loading = AsyncResult.isInitial(live);
  const counts = {
    public: items.filter((item) => item.visibility === "public").length,
    private: items.filter((item) => item.visibility === "private").length,
  };
  const needle = query.trim().toLowerCase();
  const shown = items
    .filter(
      (item) =>
        item.visibility === visibility &&
        (kind === "all" || item.kind === kind) &&
        (!needle ||
          item.name.toLowerCase().includes(needle) ||
          item.description.toLowerCase().includes(needle)),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const opened = items.find((item) => item.id === openId) ?? null;

  const upload = async (files: ReadonlyArray<File>) => {
    if (!canWrite) return;
    await Promise.all(
      files.map(async (file) => {
        const key = `${file.name}:${file.size}:${file.lastModified}:${Math.random()}`;
        setUploads((current) => [...current, { key, name: file.name, progress: 0 }]);
        const setProgress = (progress: number) =>
          setUploads((current) =>
            current.map((entry) => (entry.key === key ? { ...entry, progress } : entry)),
          );
        await uploadFileAttachment({ environmentId, file, onProgress: setProgress })
          .then((attachmentId) =>
            addItem({
              environmentId,
              input: {
                attachmentId,
                name: file.name,
                mimeType: file.type || "application/octet-stream",
                visibility,
                ...(kind === "all" ? {} : { kind }),
              },
            }),
          )
          .catch((error: unknown) => {
            toastManager.add({
              type: "error",
              title: gt("Could not add {name}", { name: file.name }),
              description: error instanceof Error ? error.message : undefined,
            });
          })
          .finally(() => setUploads((current) => current.filter((entry) => entry.key !== key)));
      }),
    );
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void upload([...event.dataTransfer.files]);
  };

  const kindLabels: Record<KindFilter, string> = {
    all: gt("All", { $context: "library filter: every kind" }),
    document: gt("Documents"),
    rule: gt("Rules"),
    image: gt("Images"),
    file: gt("Other files"),
  };

  return (
    <>
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <h1 className="flex-1 truncate text-sm font-medium">
          <T>Library</T>
        </h1>
        <Button size="sm" disabled={!canWrite} onClick={() => fileInput.current?.click()}>
          <UploadIcon />
          <T>Add files</T>
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void upload([...(event.currentTarget.files ?? [])]);
            event.currentTarget.value = "";
          }}
        />
      </WorkspacePageHeader>
      <div
        className="scrollbar-gutter-both relative min-h-0 flex-1 overflow-y-auto"
        onDragOver={(event) => {
          if (!canWrite || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) setDragging(false);
        }}
        onDrop={onDrop}
      >
        <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-5 px-4 py-6 sm:px-6">
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex max-w-2xl flex-col gap-1">
              <h2 className="text-2xl font-semibold tracking-tight">
                {visibility === "public" ? <T>Public library</T> : <T>Private library</T>}
              </h2>
              <p className="text-sm text-muted-foreground">
                {visibility === "public" ? (
                  <T>
                    Docs, rules and images every agent can read. Yokais and workflows read it unless
                    you turn their library access off.
                  </T>
                ) : (
                  <T>
                    Only for agents you allow. Coding threads can read it; give a Yokai or a
                    workflow access in its settings.
                  </T>
                )}
              </p>
            </div>
            <ToggleGroup
              aria-label={gt("Library")}
              value={[visibility]}
              onValueChange={(next) => {
                const value = next[0];
                if (value === "public" || value === "private") setVisibility(value);
              }}
            >
              <ToggleGroupItem value="public">
                <span className="inline-flex items-center gap-1.5 px-1">
                  <GlobeIcon className="size-3.5" />
                  <T>Public</T>
                  <span className="text-muted-foreground tabular-nums">{counts.public}</span>
                </span>
              </ToggleGroupItem>
              <ToggleGroupItem value="private">
                <span className="inline-flex items-center gap-1.5 px-1">
                  <LockIcon className="size-3.5" />
                  <T>Private</T>
                  <span className="text-muted-foreground tabular-nums">{counts.private}</span>
                </span>
              </ToggleGroupItem>
            </ToggleGroup>
          </header>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(kindLabels) as KindFilter[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={kind === value}
                  onClick={() => setKind(value)}
                  className={cn(
                    "cursor-pointer rounded-full border px-3 py-1 text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    kind === value
                      ? "border-foreground/20 bg-accent text-foreground"
                      : "border-border/60 text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  {kindLabels[value]}
                </button>
              ))}
            </div>
            <InputGroup className="sm:ms-auto sm:w-72">
              <InputGroupAddon>
                <SearchIcon aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={gt("Search names and descriptions")}
                aria-label={gt("Search the library")}
              />
            </InputGroup>
          </div>

          {uploads.length > 0 ? (
            <ul className="flex flex-col gap-2" aria-label={gt("Uploads")}>
              {uploads.map((entry) => (
                <li
                  key={entry.key}
                  className="flex items-center gap-3 rounded-lg border border-border/60 px-3 py-2 text-sm"
                >
                  <UploadIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                  <span className="h-1.5 w-32 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${Math.round(entry.progress * 100)}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {failed ? (
            <p className="rounded-xl border border-border/60 p-6 text-sm text-muted-foreground">
              <T>This server has no library yet. Update Hyakki on it to add files.</T>
            </p>
          ) : loading ? null : shown.length === 0 ? (
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => fileInput.current?.click()}
              className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-16 text-center outline-hidden hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <LibraryBigIcon aria-hidden="true" className="size-6" />
              </span>
              <span className="text-base font-medium">
                {needle || kind !== "all" ? (
                  <T>Nothing matches</T>
                ) : (
                  <T>Drop files here, or choose some to add</T>
                )}
              </span>
              <span className="max-w-md text-sm text-muted-foreground">
                <T>
                  Style guides, specs, house rules, screenshots and references. Agents search them
                  and cite the line they used.
                </T>
              </span>
            </button>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {shown.map((item) => (
                <li key={item.id}>
                  <LibraryCard
                    environmentId={environmentId}
                    item={item}
                    updated={formatRelativeTimeLabel(item.updatedAt, nowMs, messages)}
                    kindLabel={kindLabels[item.kind]}
                    onOpen={() => setOpenId(item.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
        {dragging ? (
          <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/80 text-base font-medium">
            {visibility === "public" ? (
              <T>Drop to add to the public library</T>
            ) : (
              <T>Drop to add to the private library</T>
            )}
          </div>
        ) : null}
      </div>
      <LibraryItemSheet
        key={opened?.id ?? "closed"}
        environmentId={environmentId}
        item={opened}
        canWrite={canWrite}
        kindLabels={kindLabels}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}

function useItemUrl(environmentId: EnvironmentId) {
  const createUrl = useAtomQueryRunner(assetEnvironment.createUrl, {
    reportFailure: false,
    refresh: true,
  });
  return async (item: LibraryItem) => {
    const connection = readPreparedConnection(environmentId);
    if (!connection) return null;
    const result = await createUrl({
      environmentId,
      input: {
        resource: {
          _tag: "attachment",
          attachmentId: item.id,
          fileName: item.name,
          mimeType: item.mimeType,
          disposition: "inline",
        },
      },
    });
    return result._tag === "Success"
      ? resolveAssetUrl(connection.httpBaseUrl, result.value.relativeUrl)
      : null;
  };
}

function LibraryCard({
  environmentId,
  item,
  updated,
  kindLabel,
  onOpen,
}: {
  readonly environmentId: EnvironmentId;
  readonly item: LibraryItem;
  readonly updated: string;
  readonly kindLabel: string;
  readonly onOpen: () => void;
}) {
  const Icon = KIND_ICON[item.kind];
  const extension = item.name.includes(".") ? item.name.split(".").at(-1)!.toUpperCase() : "";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl border border-border/60 bg-card text-left outline-hidden hover:border-border focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className="relative flex h-32 items-center justify-center border-b border-border/60 bg-muted/40">
        {item.kind === "image" ? (
          <ImageThumb environmentId={environmentId} item={item} />
        ) : (
          <span
            className={cn(
              "flex size-14 items-center justify-center rounded-2xl",
              KIND_TONE[item.kind],
            )}
          >
            <Icon aria-hidden="true" className="size-7" />
          </span>
        )}
        {extension && item.kind !== "image" ? (
          <span className="absolute right-2 bottom-2 rounded-sm bg-background/80 px-1.5 py-0.5 text-2xs font-medium text-muted-foreground">
            {extension}
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <span className="truncate text-sm font-medium">{item.name}</span>
        <span className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
          {item.description || <T>No description yet. Add one so agents know when to use it.</T>}
        </span>
        <span className="mt-1 flex items-center gap-2 text-2xs text-muted-foreground">
          <span className={cn("rounded-full px-2 py-0.5", KIND_TONE[item.kind])}>{kindLabel}</span>
          <span className="tabular-nums">{formatBytes(item.sizeBytes)}</span>
          <span className="ms-auto">{updated}</span>
        </span>
      </span>
    </button>
  );
}

function ImageThumb({
  environmentId,
  item,
}: {
  readonly environmentId: EnvironmentId;
  readonly item: LibraryItem;
}) {
  const httpBaseUrl = useEnvironmentHttpBaseUrl(environmentId);
  const asset = useEnvironmentQuery(
    assetEnvironment.createUrl({
      environmentId,
      input: {
        resource: {
          _tag: "attachment",
          attachmentId: item.id,
          fileName: item.name,
          mimeType: item.mimeType,
          disposition: "inline",
        },
      },
    }),
  );
  const src =
    httpBaseUrl && asset.data ? resolveAssetUrl(httpBaseUrl, asset.data.relativeUrl) : null;
  return src ? (
    <img src={src} alt="" loading="lazy" className="size-full object-cover" />
  ) : (
    <ImageIcon aria-hidden="true" className="size-7 text-muted-foreground" />
  );
}

function Field({ label, children }: { readonly label: ReactNode; readonly children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function LibraryItemSheet({
  environmentId,
  item,
  canWrite,
  kindLabels,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly item: LibraryItem | null;
  readonly canWrite: boolean;
  readonly kindLabels: Record<KindFilter, string>;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const itemUrl = useItemUrl(environmentId);
  const updateItem = useAtomCommand(serverEnvironment.updateLibraryItem);
  const deleteItem = useAtomCommand(serverEnvironment.deleteLibraryItem);
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [kind, setKind] = useState<LibraryItemKind>(item?.kind ?? "document");
  const [visibility, setVisibility] = useState<LibraryVisibility>(item?.visibility ?? "public");
  const [saving, setSaving] = useState(false);
  if (!item) return <Sheet open={false} />;
  const dirty =
    name.trim() !== item.name ||
    description !== item.description ||
    kind !== item.kind ||
    visibility !== item.visibility;

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const result = await updateItem({
      environmentId,
      input: { id: item.id, name: name.trim(), description, kind, visibility },
    });
    setSaving(false);
    if (result._tag === "Success") onClose();
  };
  const open = async () => {
    const url = await itemUrl(item);
    if (url) window.open(url, "_blank", "noopener");
    else
      toastManager.add({ type: "error", title: gt("Could not open {name}", { name: item.name }) });
  };
  const remove = async () => {
    const result = await deleteItem({ environmentId, input: { id: item.id } });
    if (result._tag === "Success") onClose();
  };

  return (
    <Sheet open onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetPopup side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>
            <span className="block truncate pe-8">{item.name}</span>
          </SheetTitle>
          <SheetDescription>
            {formatBytes(item.sizeBytes)}, {item.mimeType}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6">
          <Button variant="outline" onClick={() => void open()}>
            <ExternalLinkIcon />
            <T>Open</T>
          </Button>
          <Field label={<T>Name</T>}>
            <Input
              value={name}
              disabled={!canWrite}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label={<T>What agents should know</T>}>
            <Textarea
              value={description}
              disabled={!canWrite}
              rows={5}
              maxLength={4000}
              placeholder={gt("What this is and when to use it. Agents read this before the file.")}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={<T>Kind</T>}>
              <Select
                value={kind}
                disabled={!canWrite}
                onValueChange={(next) => {
                  if (next === "document" || next === "rule" || next === "image" || next === "file")
                    setKind(next);
                }}
              >
                <SelectTrigger size="sm">
                  <SelectValue>{kindLabels[kind]}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {(["document", "rule", "image", "file"] as const).map((value) => (
                    <SelectItem key={value} value={value}>
                      {kindLabels[value]}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </Field>
            <Field label={<T>Library</T>}>
              <ToggleGroup
                aria-label={gt("Library")}
                className="w-full *:flex-1"
                value={[visibility]}
                disabled={!canWrite}
                onValueChange={(next) => {
                  const value = next[0];
                  if (value === "public" || value === "private") setVisibility(value);
                }}
              >
                <ToggleGroupItem value="public">
                  <T>Public</T>
                </ToggleGroupItem>
                <ToggleGroupItem value="private">
                  <T>Private</T>
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>
          </div>
          <div className="mt-auto flex items-center gap-2 pt-2">
            <Button variant="ghost-destructive" disabled={!canWrite} onClick={() => void remove()}>
              <Trash2Icon />
              <T>Delete</T>
            </Button>
            <Button
              className="ms-auto"
              disabled={!canWrite || !dirty || !name.trim() || saving}
              onClick={() => void save()}
            >
              <T>Save</T>
            </Button>
          </div>
        </div>
      </SheetPopup>
    </Sheet>
  );
}
