import * as Schema from "effect/Schema";

export const YokaiComputerAction = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("screen") }),
  Schema.Struct({ kind: Schema.Literal("click"), x: Schema.Int, y: Schema.Int }),
  Schema.Struct({
    kind: Schema.Literal("type"),
    text: Schema.String.check(Schema.isMaxLength(4096)),
  }),
  Schema.Struct({ kind: Schema.Literal("key"), key: Schema.String.check(Schema.isMaxLength(64)) }),
  Schema.Struct({
    kind: Schema.Literal("scroll"),
    direction: Schema.Literals(["up", "down", "left", "right"]),
    amount: Schema.Int,
  }),
]);
export type YokaiComputerAction = typeof YokaiComputerAction.Type;

export const YokaiComputerControl = Schema.Union([
  YokaiComputerAction,
  Schema.Struct({ kind: Schema.Literal("open") }),
  Schema.Struct({ kind: Schema.Literal("open-browser") }),
  Schema.Struct({ kind: Schema.Literal("close") }),
]);
export type YokaiComputerControl = typeof YokaiComputerControl.Type;

export class YokaiComputerRpcError extends Schema.TaggedError<YokaiComputerRpcError>()(
  "YokaiComputerRpcError",
  {
    reason: Schema.Literals([
      "not-found",
      "disabled",
      "unavailable",
      "unsupported",
      "missing-display",
      "missing-driver",
      "missing-browser",
    ]),
  },
) {}
