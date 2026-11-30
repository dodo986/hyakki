// @effect-diagnostics nodeBuiltinImport:off -- Exercises the server service with an isolated helper.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { expect, it } from "@effect/vitest";
import * as OniMessages from "./OniMessages.ts";

it.effect("lists only team names and reads messages through a granted scoped session", () =>
  Effect.gen(function* () {
    const dir = yield* Effect.acquireRelease(
      Effect.promise(() => NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-oni-service-"))),
      (path) => Effect.promise(() => NodeFSP.rm(path, { recursive: true, force: true })),
    );
    const executable = NodePath.join(dir, "helper");
    yield* Effect.promise(() =>
      NodeFSP.writeFile(
        executable,
        `#!/usr/bin/env node
const readline = require('node:readline');
let granted = false;
readline.createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  let result;
  if (method === 'hello') result = { daemon: 'oni', protocol: 1 };
  else if (method === 'teams.list') result = { teams: [{ id: 'team', name: 'Design', purpose: '', folder: '', created: '', updated: '', members: [{ id: 'agent', name: 'Kappa', title: 'Researcher', instructions: 'private instructions' }] }] };
  else if (method === 'yokai.message_read' && params.team === 'team') {
    if (!granted) { if (params.token !== 'one-use') process.exit(2); granted = true; }
    else if (params.token) process.exit(3);
    result = { messages: [{ id: 'message', team: 'team', task: 'task', kind: 'note', title: 'Report', body: 'Hello', created: '' }] };
  } else process.exit(4);
  process.stdout.write(JSON.stringify({ id, result }) + '\\n');
});
`,
        { mode: 0o700 },
      ),
    );
    const program = Effect.scoped(
      Effect.gen(function* () {
        const service = yield* OniMessages.make();
        const teams = yield* service.teams();
        expect(teams).toEqual({ teams: [{ id: "team", name: "Design" }] });
        yield* service.connect({ team: "team", token: Redacted.make("one-use") });
        const messages = yield* service.messages({ limit: 20 });
        expect(messages.messages?.[0]).toMatchObject({ team: "team", body: "Hello" });
        yield* service.disconnect();
        const result = yield* Effect.flip(service.messages({}));
        expect(result.operation).toBe("messages");
      }),
    ).pipe(
      Effect.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnvRecord({ HYAKKI_ONI_MESSAGE_BRIDGE: executable }),
        ),
      ),
    );
    yield* program;
  }).pipe(Effect.scoped),
);
