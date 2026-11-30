import {
  type ChatAttachment,
  type ChatFileAttachment,
  type EnvironmentId,
  type ThreadId,
  type YokaiFileCursor,
} from "@hyakki/contracts";
import { resolveAssetUrl } from "@hyakki/client-runtime/state/assets";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, DownloadIcon, FileIcon, FolderIcon } from "lucide-react";
import { useState } from "react";

import { formatBytes } from "../../lib/formatBytes";
import { assetEnvironment } from "../../state/assets";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { readPreparedConnection } from "../../state/session";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { isFileAttachment, isImageAttachment } from "../../types";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { toastManager } from "../ui/toast";
import { uniqueYokaiFiles } from "./yokaiFileList";

const noSeenFiles: ReadonlySet<string> = new Set();

export function YokaiFiles({
  environmentId,
  yokaiId,
  threadId,
  onOpenWorkspace,
  onPreview,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  threadId: ThreadId | null;
  onOpenWorkspace?: (() => void) | undefined;
  onPreview?: ((attachment: ChatFileAttachment) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="group border-b border-border text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
        <T>Files</T>
        <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-2 border-t border-border p-3">
        {onOpenWorkspace ? (
          <Button size="sm" variant="outline" className="w-full" onClick={onOpenWorkspace}>
            <T>Open project files</T>
          </Button>
        ) : null}
        {threadId && open ? (
          <FilePage
            key={`${yokaiId}:${threadId}`}
            environmentId={environmentId}
            yokaiId={yokaiId}
            threadId={threadId}
            onPreview={onPreview}
          />
        ) : !threadId ? (
          <p className="text-muted-foreground">
            <T>Start a conversation to see its files.</T>
          </p>
        ) : null}
      </div>
    </details>
  );
}

function FilePage({
  environmentId,
  yokaiId,
  threadId,
  before,
  onPreview,
  seenAttachmentIds = noSeenFiles,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  threadId: ThreadId;
  before?: YokaiFileCursor;
  onPreview?: ((attachment: ChatFileAttachment) => void) | undefined;
  seenAttachmentIds?: ReadonlySet<string>;
}) {
  const gt = useGT();
  const [showMore, setShowMore] = useState(false);
  const [imagePreview, setImagePreview] = useState<{ src: string; name: string } | null>(null);
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiFiles({
      environmentId,
      input: { yokaiId, threadId, ...(before ? { before } : {}) },
    }),
  );
  const createUrl = useAtomQueryRunner(assetEnvironment.createUrl, {
    reportFailure: false,
    refresh: true,
  });
  const { files, seen } = uniqueYokaiFiles(query.data?.messages ?? [], seenAttachmentIds);
  const assetUrl = async (attachment: ChatAttachment, preview = false) => {
    const connection = readPreparedConnection(environmentId);
    if (!connection) {
      toastManager.add({ type: "error", title: gt("The environment is not connected.") });
      return null;
    }
    const result = await createUrl({
      environmentId,
      input: {
        resource: {
          _tag: "attachment",
          attachmentId: attachment.id,
          fileName: attachment.name,
          mimeType: attachment.mimeType,
        },
      },
    });
    const url =
      result._tag === "Success"
        ? resolveAssetUrl(connection.httpBaseUrl, result.value.relativeUrl)
        : null;
    if (!url) {
      toastManager.add({
        type: "error",
        title: preview
          ? gt("Could not preview this file.")
          : gt("Could not download {name}", { name: attachment.name }),
      });
      return null;
    }
    return url;
  };
  const download = async (attachment: ChatAttachment) => {
    const url = await assetUrl(attachment);
    if (!url) return;
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = attachment.name;
    anchor.click();
  };
  return (
    <>
      {!before ? (
        <div className="flex items-center justify-between gap-2">
          {query.data?.summary ? (
            <span className="text-xs text-muted-foreground">
              {gt("Conversation files: {count} · {size}", {
                count: query.data.summary.count,
                size: formatBytes(query.data.summary.sizeBytes),
              })}
            </span>
          ) : (
            <span />
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={query.isPending}
            onClick={() => {
              setShowMore(false);
              query.refresh();
            }}
          >
            <T>Refresh</T>
          </Button>
        </div>
      ) : null}
      {query.isPending && !query.data ? (
        <p className="text-muted-foreground">
          <T>Loading files…</T>
        </p>
      ) : null}
      {query.error ? (
        <div role="alert" className="space-y-2 text-destructive">
          <p>{query.error}</p>
          <Button size="sm" variant="outline" onClick={query.refresh}>
            <T>Retry</T>
          </Button>
        </div>
      ) : null}
      {query.isSuccess && !before && query.data?.messages.length === 0 && !query.data.nextCursor ? (
        <p className="text-muted-foreground">
          <T>No conversation files yet.</T>
        </p>
      ) : null}
      {files.map(({ itemId, attachment }) => (
        <div key={`${itemId}:${attachment.id}`} className="flex items-center gap-2 rounded-md py-1">
          <FileIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            {isImageAttachment(attachment) ? (
              <button
                type="button"
                className="block max-w-full truncate text-left hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => {
                  void assetUrl(attachment, true).then((src) => {
                    if (src) setImagePreview({ src, name: attachment.name });
                  });
                }}
              >
                {attachment.name}
              </button>
            ) : isFileAttachment(attachment) && onPreview ? (
              <button
                type="button"
                className="block max-w-full truncate text-left hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => onPreview(attachment)}
              >
                {attachment.name}
              </button>
            ) : (
              <span className="block truncate">{attachment.name}</span>
            )}
            <span className="block text-xs text-muted-foreground">
              {formatBytes(attachment.sizeBytes)}
            </span>
          </span>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt("Download {name}", { name: attachment.name })}
            onClick={() => void download(attachment)}
          >
            <DownloadIcon />
          </Button>
        </div>
      ))}
      {query.data?.nextCursor ? (
        showMore ? (
          <FilePage
            environmentId={environmentId}
            yokaiId={yokaiId}
            threadId={threadId}
            before={query.data.nextCursor}
            onPreview={onPreview}
            seenAttachmentIds={seen}
          />
        ) : (
          <Button size="sm" variant="outline" onClick={() => setShowMore(true)}>
            <T>Load older files</T>
          </Button>
        )
      ) : null}
      <Dialog open={imagePreview !== null} onOpenChange={(open) => !open && setImagePreview(null)}>
        <DialogPopup className="max-w-4xl" aboveSidebar>
          {imagePreview ? (
            <div className="space-y-3 p-4">
              <div className="min-w-0 break-all pr-10">
                <DialogTitle>{imagePreview.name}</DialogTitle>
              </div>
              <img
                src={imagePreview.src}
                alt={imagePreview.name}
                className="mx-auto max-h-[70dvh] max-w-full rounded-md object-contain"
                onError={() => {
                  setImagePreview(null);
                  toastManager.add({ type: "error", title: gt("Could not preview this file.") });
                }}
              />
            </div>
          ) : null}
        </DialogPopup>
      </Dialog>
    </>
  );
}
