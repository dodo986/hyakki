// @effect-diagnostics nodeBuiltinImport:off -- This adapter owns a restricted helper process and its pipes.
import * as NodeChildProcess from "node:child_process";
import * as NodeStream from "node:stream";
import { OniBridgeConnection } from "./OniBridgeConnection.ts";

export async function openOniHelper(executable: string) {
  const child = NodeChildProcess.spawn(executable, [], {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stream = NodeStream.Duplex.from({ writable: child.stdin, readable: child.stdout });
  child.stderr.resume();
  child.on("error", () => stream.destroy());
  try {
    const bridge = await OniBridgeConnection.open(stream);
    return {
      authorize: bridge.authorize.bind(bridge),
      messages: bridge.messages.bind(bridge),
      teams: bridge.teams.bind(bridge),
      close() {
        bridge.close();
        child.kill();
      },
    };
  } catch {
    stream.destroy();
    child.kill();
    throw new Error("Unable to start Oni message helper");
  }
}
