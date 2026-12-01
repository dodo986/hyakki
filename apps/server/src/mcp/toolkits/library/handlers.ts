import {
  DEFAULT_LIBRARY_ACCESS,
  type LibraryAccess,
  type LibraryItem,
  libraryAccessAllows,
  OrchestratorMcpFailure,
  type ThreadId,
} from "@hyakki/contracts";
import { readImageDimensions } from "@hyakki/shared/imageDimensions";
import * as Effect from "effect/Effect";

import * as LibraryService from "../../../library/LibraryService.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Settings from "../../../serverSettings.ts";
import * as WorkflowRuntime from "../../../workflows/WorkflowRuntime.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { unavailable } from "../../threadAccess.ts";
import { LibraryToolkit } from "./tools.ts";

const PAGE_LINES = 400;
const PAGE_CHARS = 60_000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const INLINE_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const narrower = (left: LibraryAccess, right: LibraryAccess): LibraryAccess => {
  const pub = libraryAccessAllows(left, "public") && libraryAccessAllows(right, "public");
  const priv = libraryAccessAllows(left, "private") && libraryAccessAllows(right, "private");
  return pub && priv ? "all" : pub ? "public" : priv ? "private" : "none";
};

/**
 * What a thread may read: its Yokai's setting and its workflow's, narrowed by those of the
 * threads it came from, so a subagent or delegated task never reads more than its starter.
 * ponytail: looks one level up (root, parent, delegator); a deeper chain inherits from those.
 */
const libraryAccessForThread = Effect.fn("LibraryTool.accessForThread")(function* (
  threadId: ThreadId,
) {
  const scope = yield* McpInvocationContext.McpInvocationContext;
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const settings = yield* Settings.ServerSettingsService;
  const shell = yield* threads.getThreadShell(threadId).pipe(Effect.mapError(unavailable));
  const root =
    shell === null || shell.lineage.rootThreadId === shell.id
      ? null
      : yield* threads
          .getThreadShell(shell.lineage.rootThreadId)
          .pipe(Effect.mapError(unavailable));
  const related = new Set<string>([threadId]);
  if (shell !== null) {
    related.add(shell.lineage.rootThreadId);
    if (shell.lineage.parentThreadId !== null) related.add(shell.lineage.parentThreadId);
    if (shell.delegatedFrom?.environmentId === scope.environmentId) {
      related.add(shell.delegatedFrom.threadId);
    }
  }
  const { yokais } = yield* settings.getSettings.pipe(Effect.mapError(unavailable));
  let access: LibraryAccess = "all";
  for (const yokai of yokais) {
    if (yokai.threadId !== null && related.has(yokai.threadId)) {
      access = narrower(access, yokai.libraryAccess ?? DEFAULT_LIBRARY_ACCESS);
    }
  }
  const workflows = [shell, root].flatMap((entry) =>
    entry?.workflowRun?.environmentId === scope.environmentId ? [entry.workflowRun.workflow] : [],
  );
  if (workflows.length > 0) {
    const { files } = yield* (yield* WorkflowRuntime.WorkflowDefinitions).read;
    for (const workflow of workflows) {
      const set = files.find((file) => file.libraryAccess?.[workflow] !== undefined);
      access = narrower(access, set?.libraryAccess?.[workflow] ?? DEFAULT_LIBRARY_ACCESS);
    }
  }
  return access;
});

const invalid = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

const summary = ({ id, name, kind, visibility, description, mimeType }: LibraryItem) => ({
  id,
  name,
  kind,
  visibility,
  description,
  mimeType,
});

const page = (content: string, offset: number) => {
  const lines = content.split("\n");
  const out: Array<string> = [];
  let chars = 0;
  let index = offset - 1;
  for (; index < lines.length && out.length < PAGE_LINES && chars < PAGE_CHARS; index++) {
    const line = `${index + 1}\t${lines[index]}`;
    out.push(line);
    chars += line.length + 1;
  }
  return {
    text: out.join("\n"),
    totalLines: lines.length,
    ...(index < lines.length ? { nextOffset: index + 1 } : {}),
  };
};

export const layer = McpToolAccess.toLayer(LibraryToolkit, {
  hyakki_library: McpToolAccess.readsAsCaller(({ action, id, query, offset }) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const caller = yield* McpInvocationContext.requireThreadScope(scope, "The library");
      const access = yield* libraryAccessForThread(caller.thread.threadId);
      const library = yield* LibraryService.LibraryService;
      const failed = (error: { readonly message: string }) => invalid(error.message);
      if (access === "none") {
        return yield* invalid("This agent has no library access. The user can grant it.");
      }
      if (action === "list") {
        const items = yield* library.list;
        return {
          access,
          items: items.filter((item) => libraryAccessAllows(access, item.visibility)).map(summary),
        };
      }
      if (action === "search") {
        if (!query?.trim()) return yield* invalid("search needs a `query`.");
        const hits = yield* library.search(query, access, 30);
        return {
          access,
          hits: hits.map((hit) => ({
            id: hit.itemId,
            citation: `${hit.name}:${hit.line}`,
            snippet: hit.snippet,
          })),
        };
      }
      if (id === undefined) return yield* invalid("read needs an item `id` from list.");
      const { item } = yield* library.resolve(id, access).pipe(Effect.mapError(failed));
      if (LibraryService.libraryReadMode(item) === "image") {
        if (!INLINE_IMAGE_TYPES.has(item.mimeType) || item.sizeBytes > MAX_IMAGE_BYTES) {
          return yield* invalid(`"${item.name}" is an image that cannot be shown here.`);
        }
        const bytes = yield* library.bytes(item.id, access).pipe(Effect.mapError(failed));
        const dimensions = readImageDimensions(bytes) ?? { width: 0, height: 0 };
        return {
          access,
          item: summary(item),
          screenshot: {
            mimeType: item.mimeType,
            data: Buffer.from(bytes).toString("base64"),
            ...dimensions,
          },
        };
      }
      const content = yield* library.text(item.id, access).pipe(Effect.mapError(failed));
      return { access, item: summary(item), ...page(content, offset ?? 1) };
    }),
  ),
});
