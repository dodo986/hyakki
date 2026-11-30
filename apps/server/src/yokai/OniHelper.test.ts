// @effect-diagnostics nodeBuiltinImport:off -- Exercises the helper subprocess boundary.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import { openOniHelper } from "./OniHelper.ts";

it("talks to the helper over private stdio and closes it", async () => {
  const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-oni-helper-"));
  const executable = NodePath.join(dir, "helper");
  try {
    await NodeFSP.writeFile(
      executable,
      `#!/usr/bin/env node
const readline = require('node:readline');
readline.createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  const result = method === 'hello' ? { daemon: 'oni', protocol: 1 } : { messages: [] };
  if (method === 'yokai.message_read' && params.team !== 'team') process.exit(2);
  process.stdout.write(JSON.stringify({ id, result }) + '\\n');
});
`,
      { mode: 0o700 },
    );
    const helper = await openOniHelper(executable);
    await expect(helper.authorize("team", "code")).resolves.toEqual({ messages: [] });
    await expect(helper.messages({ limit: 5 })).resolves.toEqual({ messages: [] });
    helper.close();
  } finally {
    await NodeFSP.rm(dir, { recursive: true, force: true });
  }
});

it("reports an unavailable helper without exposing its path", async () => {
  await expect(openOniHelper("/no-such-hyakki-helper-private-path")).rejects.toThrow(
    "Unable to start Oni message helper",
  );
});
