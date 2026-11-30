// @effect-diagnostics nodeBuiltinImport:off -- The fixture exercises the private socket protocol.
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";

import { callDriver, driverRequest } from "./YokaiComputerProtocol.ts";

it("constrains driver calls to the Yokai display and rejects invalid input", () => {
  expect(driverRequest({ kind: "click", x: 12, y: 25, pid: 42 } as never)).toEqual({
    name: "click",
    args: { scope: "desktop", x: 12, y: 25 },
  });
  expect(driverRequest({ kind: "screen" })).toEqual({ name: "get_desktop_state", args: {} });
  expect(driverRequest({ kind: "type", text: "hello" })).toEqual({
    name: "type_text",
    args: { scope: "desktop", text: "hello" },
  });
  expect(driverRequest({ kind: "scroll", direction: "down", amount: 3 })).toEqual({
    name: "scroll",
    args: { scope: "desktop", x: 640, y: 400, direction: "down", amount: 3 },
  });
  expect(() => driverRequest({ kind: "click", x: 1280, y: 0 })).toThrow();
  expect(() => driverRequest({ kind: "kill_app" } as never)).toThrow();
});

it("rejects an action the driver reports as an error", async () => {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-computer-error-"));
  const path = NodePath.join(root, "driver.sock");
  const server = NodeNet.createServer((socket) => {
    socket.once("data", () =>
      socket.end(JSON.stringify({ ok: true, result: { isError: true } }) + "\n"),
    );
  });
  try {
    await new Promise<void>((resolve, reject) =>
      server.once("error", reject).listen(path, resolve),
    );
    await expect(
      callDriver(path, { kind: "screen" }, new AbortController().signal),
    ).rejects.toThrow("Computer action was refused");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});

it("sends a bounded call and returns the driver's response", async () => {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-computer-wire-"));
  const path = NodePath.join(root, "driver.sock");
  let request: unknown;
  const server = NodeNet.createServer((socket) => {
    socket.once("data", (chunk) => {
      request = JSON.parse(chunk.toString());
      socket.end(JSON.stringify({ ok: true, result: { accepted: true } }) + "\n");
    });
  });
  try {
    await new Promise<void>((resolve, reject) =>
      server.once("error", reject).listen(path, resolve),
    );
    const result = await callDriver(
      path,
      { kind: "click", x: 3, y: 9 },
      new AbortController().signal,
    );
    expect(result).toEqual({ accepted: true });
    expect(request).toMatchObject({
      method: "call",
      name: "click",
      args: { scope: "desktop", x: 3, y: 9 },
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});
