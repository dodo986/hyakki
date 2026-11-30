// @effect-diagnostics nodeBuiltinImport:off -- This fixture exercises Node stream framing.
import * as NodeStream from "node:stream";
import { expect, it, vi } from "vite-plus/test";
import { OniWire } from "./OniWire.ts";

class TestStream extends NodeStream.Duplex {
  readonly writes: string[] = [];
  override _read() {}
  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    this.writes.push(chunk.toString("utf8"));
    callback();
  }
}

it("matches split and out-of-order replies while ignoring daemon events", async () => {
  const stream = new TestStream();
  const wire = new OniWire(stream);
  const first = wire.call("hello", { client: "cli", version: 1 });
  const second = wire.call("teams.list", {});
  const [a, b] = stream.writes.map((line) => JSON.parse(line));
  stream.push(
    `${JSON.stringify({ event: "team", data: {} })}\n${JSON.stringify({ id: b.id, result: { teams: [] } })}\n`,
  );
  const reply = `${JSON.stringify({ id: a.id, result: { daemon: "oni" } })}\n`;
  stream.push(reply.slice(0, 8));
  stream.push(reply.slice(8));
  await expect(first).resolves.toEqual({ daemon: "oni" });
  await expect(second).resolves.toEqual({ teams: [] });
  wire.close();
});

it("does not include a malformed frame in an error", async () => {
  const stream = new TestStream();
  const wire = new OniWire(stream);
  const result = wire.call("yokai.message_read", { token: "sensitive-test-code" });
  stream.push("not-json sensitive-test-code\n");
  await expect(result).rejects.toThrow("Invalid Oni response");
  await expect(result).rejects.not.toThrow("sensitive-test-code");
  wire.close();
});

it("closes the connection when a request times out", async () => {
  vi.useFakeTimers();
  try {
    const stream = new TestStream();
    const wire = new OniWire(stream);
    const result = wire.call("teams.list", {});
    const rejected = expect(result).rejects.toThrow("Oni request timed out");
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
    expect(stream.destroyed).toBe(true);
    await expect(wire.call("teams.list", {})).rejects.toThrow("Oni connection closed");
  } finally {
    vi.useRealTimers();
  }
});

it("rejects a frame larger than the protocol limit", async () => {
  const stream = new TestStream();
  const wire = new OniWire(stream);
  const result = wire.call("teams.list", {});
  const rejected = expect(result).rejects.toThrow("Invalid Oni response");
  stream.push(Buffer.alloc(16 * 1024 * 1024 + 1, 120));
  await rejected;
  expect(stream.destroyed).toBe(true);
});
