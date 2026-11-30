import { OrchestratorMcpFailure, YokaiComputerAction } from "@hyakki/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as YokaiComputerService from "../../../yokai/YokaiComputerService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  YokaiComputerService.YokaiComputerService,
];
const available = McpInvocationContext.hiddenWithoutComputer;

const ComputerOpen = Tool.make("yokai_computer_open", {
  description:
    "Start this Yokai's separate computer display on the host. It is not a sandbox. Use yokai_computer_screenshot to inspect it, yokai_computer_action to operate it, and yokai_computer_close when done.",
  parameters: Schema.Struct({}),
  success: Schema.Struct({ ready: Schema.Boolean }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Open Yokai computer")
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, available);
const ComputerAction = Tool.make("yokai_computer_action", {
  description:
    "Act on this Yokai's computer display. Choose click, type, key, or scroll; coordinates use the 1280 by 800 display. Use yokai_computer_screenshot to see the screen.",
  parameters: Schema.Struct({ action: YokaiComputerAction }),
  success: Schema.Json,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Use Yokai computer")
  .annotate(Tool.Destructive, true)
  .annotate(McpSchema.EnabledWhen, available);
const ComputerClose = Tool.make("yokai_computer_close", {
  description: "Close this Yokai's computer display and its running applications.",
  parameters: Schema.Struct({}),
  success: Schema.Struct({ closed: Schema.Boolean }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Close Yokai computer")
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, available);

const ComputerBrowser = Tool.make("yokai_computer_open_browser", {
  description:
    "Open this Yokai's browser with its own profile on its computer display. Use the screenshot and computer action tools to navigate it.",
  parameters: Schema.Struct({}),
  success: Schema.Struct({ ready: Schema.Boolean }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Open Yokai computer browser")
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, available);

export const ComputerScreenshot = Tool.make("yokai_computer_screenshot", {
  description: "See a screenshot of this Yokai's computer display.",
  parameters: Schema.Struct({}),
  success: Schema.Struct({
    screenshot: Schema.Struct({
      mimeType: Schema.Literal("image/png"),
      data: Schema.String,
      width: Schema.Number,
      height: Schema.Number,
    }),
  }),
  failure: OrchestratorMcpFailure,
  dependencies,
})
  .annotate(Tool.Title, "See Yokai computer")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, available);

export const YokaiComputerToolkit = Toolkit.make(
  ComputerOpen,
  ComputerAction,
  ComputerBrowser,
  ComputerClose,
);
export const YokaiComputerScreenshotToolkit = Toolkit.make(ComputerScreenshot);
