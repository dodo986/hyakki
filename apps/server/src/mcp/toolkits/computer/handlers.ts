import { OrchestratorMcpFailure } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as YokaiComputerService from "../../../yokai/YokaiComputerService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { YokaiComputerScreenshotToolkit, YokaiComputerToolkit } from "./tools.ts";

const caller = Effect.gen(function* () {
  const scope = yield* McpInvocationContext.McpInvocationContext;
  const thread = yield* McpInvocationContext.requireThreadScope(scope, "Yokai computer");
  if (!thread.capabilities.has("computer"))
    return yield* new OrchestratorMcpFailure({
      code: "capability_denied",
      message: "Computer access is off for this Yokai.",
    });
  return thread.thread.threadId;
});
const failure = (error: { readonly message: string }) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: error.message });
const handlers = {
  yokai_computer_open_browser: McpToolAccess.actsAsCaller(() =>
    Effect.gen(function* () {
      const threadId = yield* caller;
      const service = yield* YokaiComputerService.YokaiComputerService;
      yield* service.openBrowser(threadId).pipe(Effect.mapError(failure));
      return { ready: true };
    }),
  ),
  yokai_computer_open: McpToolAccess.actsAsCaller(() =>
    Effect.gen(function* () {
      const threadId = yield* caller;
      const service = yield* YokaiComputerService.YokaiComputerService;
      yield* service.open(threadId).pipe(Effect.mapError(failure));
      return { ready: true };
    }),
  ),
  yokai_computer_action: McpToolAccess.actsAsCaller(({ action }) =>
    Effect.gen(function* () {
      const threadId = yield* caller;
      const service = yield* YokaiComputerService.YokaiComputerService;
      return yield* service.perform(threadId, action).pipe(Effect.mapError(failure));
    }),
  ),
  yokai_computer_close: McpToolAccess.actsAsCaller(() =>
    Effect.gen(function* () {
      const threadId = yield* caller;
      const service = yield* YokaiComputerService.YokaiComputerService;
      yield* service.close(threadId).pipe(Effect.mapError(failure));
      return { closed: true };
    }),
  ),
} satisfies McpToolAccess.Handlers<typeof YokaiComputerToolkit.tools>;
export const layer = McpToolAccess.toLayer(YokaiComputerToolkit, handlers);

export const layerScreenshot = McpToolAccess.toLayer(YokaiComputerScreenshotToolkit, {
  yokai_computer_screenshot: McpToolAccess.actsAsCaller(() =>
    Effect.gen(function* () {
      const threadId = yield* caller;
      const service = yield* YokaiComputerService.YokaiComputerService;
      const result = yield* service
        .perform(threadId, { kind: "screen" })
        .pipe(Effect.mapError(failure));
      const content =
        typeof result === "object" && result !== null && "content" in result
          ? result.content
          : undefined;
      const image = Array.isArray(content)
        ? content.find(
            (item) =>
              typeof item === "object" &&
              item !== null &&
              item.type === "image" &&
              item.mimeType === "image/png" &&
              typeof item.data === "string",
          )
        : undefined;
      if (!image || typeof image.data !== "string")
        return yield* new OrchestratorMcpFailure({
          code: "invalid_request",
          message: "The Yokai computer did not return a screenshot.",
        });
      return {
        screenshot: { mimeType: "image/png" as const, data: image.data, width: 1280, height: 800 },
      };
    }),
  ),
});
