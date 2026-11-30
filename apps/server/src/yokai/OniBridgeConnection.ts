// @effect-diagnostics-next-line nodeBuiltinImport:off - The helper protocol accepts a Node socket stream.
import type * as NodeStream from "node:stream";
import * as Schema from "effect/Schema";
import { OniTeamMessagesResult, OniTeamsResult } from "@hyakki/contracts";
import { OniWire } from "./OniWire.ts";

const decodeTeams = Schema.decodeUnknownSync(OniTeamsResult);
const decodeMessages = Schema.decodeUnknownSync(OniTeamMessagesResult);

/** A single verified helper connection, bound to one granted team. */
export class OniBridgeConnection {
  private team: string | undefined;
  private authorizing = false;
  private readonly wire: OniWire;
  private constructor(wire: OniWire) {
    this.wire = wire;
  }

  static async open(stream: NodeStream.Duplex) {
    const wire = new OniWire(stream);
    try {
      const hello = await wire.call("hello", { client: "cli", version: 1 });
      if (
        !hello ||
        typeof hello !== "object" ||
        !("daemon" in hello) ||
        hello.daemon !== "oni" ||
        !("protocol" in hello) ||
        hello.protocol !== 1
      )
        throw new Error();
      return new OniBridgeConnection(wire);
    } catch {
      wire.close();
      throw new Error("Invalid Oni connection");
    }
  }

  async teams() {
    try {
      return decodeTeams(await this.wire.call("teams.list", {}));
    } catch {
      this.close();
      throw new Error("Invalid Oni response");
    }
  }

  async authorize(team: string, token: string) {
    if (this.team || this.authorizing || !team || !token)
      throw new Error("Oni connection already authorized");
    this.authorizing = true;
    try {
      const result = decodeMessages(
        await this.wire.call("yokai.message_read", { team, token, limit: 1 }),
      );
      if (result.messages?.some((message) => message.team !== team)) throw new Error();
      this.team = team;
      return result;
    } catch {
      this.close();
      throw new Error("Invalid Oni response");
    } finally {
      this.authorizing = false;
    }
  }

  async messages(options: { before?: string; limit?: number } = {}) {
    if (!this.team) throw new Error("Oni connection is not authorized");
    try {
      const result = decodeMessages(
        await this.wire.call("yokai.message_read", {
          team: this.team,
          before: options.before,
          limit: options.limit,
        }),
      );
      if (result.messages?.some((message) => message.team !== this.team)) throw new Error();
      return result;
    } catch {
      this.close();
      throw new Error("Invalid Oni response");
    }
  }

  close() {
    this.wire.close();
  }
}
