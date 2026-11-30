// @effect-diagnostics globalTimers:off -- The connection has a bounded lifetime independent of RPC activity.
import type { OniBridgeConnection } from "./OniBridgeConnection.ts";

type Bridge = Pick<OniBridgeConnection, "authorize" | "messages" | "teams" | "close">;
type MakeBridge = () => Promise<Bridge>;

/** One RPC connection owns one short-lived team grant. */
export class OniMessageSession {
  private bridge: Bridge | undefined;
  private opening = false;
  private listing = false;
  private readonly temporaryBridges = new Set<Bridge>();
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly makeBridge: MakeBridge;

  constructor(makeBridge: MakeBridge) {
    this.makeBridge = makeBridge;
  }

  async teams() {
    if (this.listing) throw new Error("Oni team lookup already in progress");
    this.listing = true;
    const generation = this.generation;
    let bridge: Bridge | undefined;
    let registered = false;
    try {
      bridge = await this.makeBridge();
      if (generation !== this.generation) throw new Error();
      this.temporaryBridges.add(bridge);
      registered = true;
      const result = await bridge.teams();
      if (generation !== this.generation) throw new Error();
      return result;
    } catch {
      throw new Error("Unable to list Oni teams");
    } finally {
      this.listing = false;
      if (bridge && (!registered || this.temporaryBridges.delete(bridge))) bridge.close();
    }
  }

  async connect(team: string, token: string) {
    if (this.opening || this.bridge)
      throw new Error("Oni connection already connecting or connected");
    this.opening = true;
    const generation = this.generation;
    let bridge: Bridge | undefined;
    try {
      bridge = await this.makeBridge();
      if (generation !== this.generation) throw new Error("closed");
      this.bridge = bridge;
      const result = await bridge.authorize(team, token);
      if (generation !== this.generation) throw new Error("closed");
      this.timer = setTimeout(() => this.close(), 5 * 60_000);
      return result;
    } catch {
      if (this.bridge === bridge) this.bridge = undefined;
      bridge?.close();
      if (generation !== this.generation) throw new Error("Oni connection closed");
      throw new Error("Unable to connect to Oni");
    } finally {
      this.opening = false;
    }
  }

  async messages(options: { before?: string; limit?: number }) {
    if (!this.bridge || this.opening) throw new Error("Oni is not connected");
    try {
      return await this.bridge.messages(options);
    } catch {
      this.close();
      throw new Error("Unable to read Oni messages");
    }
  }

  close() {
    this.generation++;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.bridge?.close();
    this.bridge = undefined;
    for (const bridge of this.temporaryBridges) bridge.close();
    this.temporaryBridges.clear();
  }
}
