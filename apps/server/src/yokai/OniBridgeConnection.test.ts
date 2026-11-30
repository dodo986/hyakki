// @effect-diagnostics nodeBuiltinImport:off -- The fixture exercises the bridge stream.
import * as NodeStream from "node:stream";
import { expect, it } from "vite-plus/test";
import { OniBridgeConnection } from "./OniBridgeConnection.ts";

class BridgeStream extends NodeStream.Duplex {
  readonly requests: Array<{ id: number; method: string; params: Record<string, unknown> }> = [];
  private readonly respond: (method: string, params: Record<string, unknown>) => unknown;
  constructor(respond: (method: string, params: Record<string, unknown>) => unknown) {
    super();
    this.respond = respond;
  }
  override _read() {}
  override _write(chunk: Buffer, _encoding: BufferEncoding, done: (error?: Error | null) => void) {
    const request = JSON.parse(chunk.toString());
    this.requests.push(request);
    const result = this.respond(request.method, request.params);
    queueMicrotask(() => this.push(`${JSON.stringify({ id: request.id, result })}\n`));
    done();
  }
}

it("redeems a grant once and keeps subsequent reads scoped to its team", async () => {
  const stream = new BridgeStream((method) =>
    method === "hello" ? { daemon: "oni", protocol: 1 } : { messages: [] },
  );
  const bridge = await OniBridgeConnection.open(stream);
  await bridge.authorize("team-a", "sensitive-code");
  await bridge.messages({ before: "cursor", limit: 10 });
  expect(stream.requests.map(({ method, params }) => ({ method, params }))).toEqual([
    { method: "hello", params: { client: "cli", version: 1 } },
    { method: "yokai.message_read", params: { team: "team-a", token: "sensitive-code", limit: 1 } },
    { method: "yokai.message_read", params: { team: "team-a", before: "cursor", limit: 10 } },
  ]);
  await expect(bridge.authorize("team-b", "another-code")).rejects.toThrow();
  bridge.close();
});

it("rejects an unexpected daemon before sending a grant", async () => {
  const stream = new BridgeStream(() => ({ daemon: "other", protocol: 1 }));
  await expect(OniBridgeConnection.open(stream)).rejects.toThrow("Invalid Oni connection");
  expect(stream.requests).toHaveLength(1);
  expect(stream.destroyed).toBe(true);
});

it("rejects messages from another team without leaking content", async () => {
  const stream = new BridgeStream((method) =>
    method === "hello"
      ? { daemon: "oni", protocol: 1 }
      : {
          messages: [
            {
              id: "1",
              team: "other",
              task: "",
              kind: "message",
              title: "",
              body: "private-content",
              created: "",
            },
          ],
        },
  );
  const bridge = await OniBridgeConnection.open(stream);
  await expect(bridge.authorize("team-a", "code")).rejects.toThrow("Invalid Oni response");
  expect(stream.destroyed).toBe(true);
});
