// @effect-diagnostics nodeBuiltinImport:off globalTimers:off -- This is the bounded socket protocol to the private computer driver.
import * as NodeNet from "node:net";
import type { YokaiComputerAction } from "@hyakki/contracts";

export type ComputerAction = YokaiComputerAction;

export function driverRequest(action: ComputerAction): {
  readonly name: string;
  readonly args: Record<string, unknown>;
} {
  switch (action.kind) {
    case "screen":
      return { name: "get_desktop_state", args: {} };
    case "click":
      if (
        !Number.isInteger(action.x) ||
        !Number.isInteger(action.y) ||
        action.x < 0 ||
        action.x >= 1280 ||
        action.y < 0 ||
        action.y >= 800
      )
        throw new Error("Coordinates are outside the computer display.");
      return { name: "click", args: { scope: "desktop", x: action.x, y: action.y } };
    case "type":
      if (typeof action.text !== "string" || action.text.length > 4096)
        throw new Error("Text is too long.");
      return { name: "type_text", args: { scope: "desktop", text: action.text } };
    case "key":
      if (typeof action.key !== "string" || action.key.length === 0 || action.key.length > 64)
        throw new Error("Invalid key.");
      return { name: "press_key", args: { scope: "desktop", key: action.key } };
    case "scroll":
      if (
        !(["up", "down", "left", "right"] as ReadonlyArray<string>).includes(action.direction) ||
        !Number.isInteger(action.amount) ||
        action.amount < 1 ||
        action.amount > 50
      )
        throw new Error("Invalid scroll.");
      return {
        name: "scroll",
        args: {
          scope: "desktop",
          x: 640,
          y: 400,
          direction: action.direction,
          amount: action.amount,
        },
      };
    default:
      throw new Error("Unsupported computer action.");
  }
}

export function callDriver(
  socketPath: string,
  action: ComputerAction,
  signal: AbortSignal,
): Promise<unknown> {
  const request = driverRequest(action);
  return new Promise((resolve, reject) => {
    const socket = NodeNet.createConnection(socketPath);
    const chunks: Buffer[] = [];
    let bytes = 0;
    let settled = false;
    const deadline = setTimeout(() => finish(new Error("Computer action timed out.")), 30_000);
    const cleanup = () => {
      clearTimeout(deadline);
      signal.removeEventListener("abort", onAbort);
      socket.destroy();
    };
    const finish = (error?: Error, value?: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(value);
    };
    const onAbort = () => finish(new Error("Computer action was interrupted."));
    signal.addEventListener("abort", onAbort, { once: true });
    socket.once("error", finish);
    socket.once("end", () => finish(new Error("Computer driver closed without a response.")));
    socket.once("connect", () =>
      socket.write(
        `${JSON.stringify({ method: "call", ...request, session_id: "hyakki-yokai", client_kind: "cli" })}\n`,
      ),
    );
    socket.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 8 * 1024 * 1024) return finish(new Error("Computer response is too large."));
      chunks.push(chunk);
      const newline = chunk.indexOf(10);
      if (newline < 0) return;
      try {
        const line = Buffer.concat(chunks).toString("utf8").split("\n", 1)[0]!;
        const response: unknown = JSON.parse(line);
        if (!response || typeof response !== "object" || !("ok" in response))
          return finish(new Error("Invalid computer response."));
        if (response.ok !== true) return finish(new Error("Computer action was refused."));
        const result = "result" in response ? response.result : null;
        if (result && typeof result === "object" && "isError" in result && result.isError === true)
          return finish(new Error("Computer action was refused."));
        finish(undefined, result);
      } catch {
        finish(new Error("Invalid computer response."));
      }
    });
    if (signal.aborted) onAbort();
  });
}
