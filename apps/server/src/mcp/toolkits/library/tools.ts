import {
  LibraryAccess,
  LibraryItemKind,
  LibraryVisibility,
  OrchestratorMcpFailure,
} from "@hyakki/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as LibraryService from "../../../library/LibraryService.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Settings from "../../../serverSettings.ts";
import * as WorkflowRuntime from "../../../workflows/WorkflowRuntime.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const Item = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: LibraryItemKind,
  visibility: LibraryVisibility,
  description: Schema.String,
  mimeType: Schema.String,
});

export const LibraryTool = Tool.make("hyakki_library", {
  description:
    "The user's library of uploaded documents, rules and images. list: every item you may read, with its description. read: item `id` as numbered lines from `offset` (default 1), or an image. search: lines matching `query` words across items. Cite what you use as name:line.",
  parameters: Schema.Struct({
    action: Schema.Literals(["list", "read", "search"]),
    id: Schema.optional(Schema.String),
    query: Schema.optional(Schema.String.check(Schema.isMaxLength(500))),
    offset: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
  }),
  success: Schema.Struct({
    access: LibraryAccess,
    items: Schema.optional(Schema.Array(Item)),
    item: Schema.optional(Item),
    text: Schema.optional(Schema.String),
    totalLines: Schema.optional(Schema.Number),
    nextOffset: Schema.optional(Schema.Number),
    hits: Schema.optional(
      Schema.Array(
        Schema.Struct({ id: Schema.String, citation: Schema.String, snippet: Schema.String }),
      ),
    ),
    screenshot: Schema.optional(
      Schema.Struct({
        mimeType: Schema.String,
        data: Schema.String,
        width: Schema.Number,
        height: Schema.Number,
      }),
    ),
  }),
  failure: OrchestratorMcpFailure,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    LibraryService.LibraryService,
    ThreadManagementService.ThreadManagementService,
    Settings.ServerSettingsService,
    WorkflowRuntime.WorkflowDefinitions,
  ],
})
  .annotate(Tool.Title, "Library")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const LibraryToolkit = Toolkit.make(LibraryTool);
