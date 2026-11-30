// @effect-diagnostics nodeBuiltinImport:off globalTimers:off -- This socket adapter owns Node stream callbacks and their deadlines.
import type * as NodeStream from "node:stream";

const MAX_FRAME_BYTES = 16 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export class OniWire {
  private readonly stream: NodeStream.Duplex;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private frameBuffer = Buffer.alloc(0);
  private frameBytes = 0;
  private closed = false;

  constructor(stream: NodeStream.Duplex) {
    this.stream = stream;
    stream.on("data", (chunk: Buffer) => this.receive(Buffer.from(chunk)));
    stream.on("error", () => this.fail("Oni connection failed"));
    stream.on("close", () => this.fail("Oni connection closed"));
    stream.on("end", () => this.fail("Oni connection closed"));
  }

  call(method: string, params: unknown): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error("Oni connection closed"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.fail("Oni request timed out");
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.stream.write(`${JSON.stringify({ id, method, params })}\n`, (error) => {
          if (error) this.fail("Oni connection failed");
        });
      } catch {
        this.fail("Oni connection failed");
      }
    });
  }

  close() {
    this.fail("Oni connection closed");
  }

  private fail(message: string) {
    if (this.closed) return;
    this.closed = true;
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.reject(new Error(message));
    }
    this.pending.clear();
    this.frameBuffer = Buffer.alloc(0);
    this.frameBytes = 0;
    this.stream.destroy();
  }

  private receive(chunk: Buffer) {
    let offset = 0;
    while (offset < chunk.length && !this.closed) {
      const newline = chunk.indexOf(10, offset);
      const end = newline < 0 ? chunk.length : newline;
      const part = chunk.subarray(offset, end);
      const nextLength = this.frameBytes + part.length;
      if (nextLength > MAX_FRAME_BYTES) return this.fail("Invalid Oni response");
      if (nextLength > this.frameBuffer.length) {
        const capacity = Math.min(
          MAX_FRAME_BYTES,
          Math.max(1024, this.frameBuffer.length * 2, nextLength),
        );
        const grown = Buffer.allocUnsafe(capacity);
        this.frameBuffer.copy(grown, 0, 0, this.frameBytes);
        this.frameBuffer = grown;
      }
      part.copy(this.frameBuffer, this.frameBytes);
      this.frameBytes = nextLength;
      if (newline < 0) return;
      const frame = this.frameBuffer.toString("utf8", 0, this.frameBytes);
      this.frameBuffer = Buffer.alloc(0);
      this.frameBytes = 0;
      this.deliver(frame);
      offset = newline + 1;
    }
  }

  private deliver(frame: string) {
    let value: unknown;
    try {
      value = JSON.parse(frame);
    } catch {
      return this.fail("Invalid Oni response");
    }
    if (!value || typeof value !== "object" || Array.isArray(value))
      return this.fail("Invalid Oni response");
    if ("event" in value && typeof value.event === "string") return;
    if (!("id" in value) || typeof value.id !== "number" || !Number.isSafeInteger(value.id))
      return this.fail("Invalid Oni response");
    const item = this.pending.get(value.id);
    if (!item) return;
    this.pending.delete(value.id);
    clearTimeout(item.timer);
    if ("error" in value && value.error) item.reject(new Error("Oni request failed"));
    else if ("result" in value) item.resolve(value.result);
    else item.reject(new Error("Invalid Oni response"));
  }
}
