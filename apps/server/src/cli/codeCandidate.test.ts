/* oxlint-disable hyakki/no-global-process-runtime -- These integration tests exercise actual host-specific filesystem and subprocess behavior. */
/* oxlint-disable hyakki/no-manual-effect-runtime-in-tests -- These tests exercise real FIFO and filesystem boundaries alongside promise-based Node fixtures. */
// @effect-diagnostics nodeBuiltinImport:off -- Exercises real regular files and FIFOs.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeChildProcess from "node:child_process";
import * as Effect from "effect/Effect";
import { expect, it } from "vite-plus/test";

import { readKnowledgeCandidate, readReviewReport } from "./code.ts";

it("bounds knowledge candidate reads on the opened file", async () => {
  const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-candidate-"));
  try {
    const file = NodePath.join(dir, "candidate.md");
    await NodeFSP.writeFile(file, "x".repeat(48 * 1024));
    expect((await Effect.runPromise(readKnowledgeCandidate(file))).length).toBe(48 * 1024);
    await NodeFSP.appendFile(file, "x");
    await expect(Effect.runPromise(readKnowledgeCandidate(file))).rejects.toThrow(
      "no larger than 48 KiB",
    );
    await expect(Effect.runPromise(readKnowledgeCandidate(dir))).rejects.toThrow("regular file");
    if (NodeOS.platform() !== "win32") {
      const fifo = NodePath.join(dir, "pipe");
      NodeChildProcess.execFileSync("mkfifo", [fifo]);
      await expect(Effect.runPromise(readKnowledgeCandidate(fifo))).rejects.toThrow("regular file");
    }
  } finally {
    await NodeFSP.rm(dir, { recursive: true, force: true });
  }
});

it("bounds review report reads and rejects FIFOs", async () => {
  const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-report-"));
  try {
    const file = NodePath.join(dir, "report.json");
    await NodeFSP.writeFile(file, "x".repeat(16 * 1024 * 1024));
    expect((await Effect.runPromise(readReviewReport(file))).length).toBe(16 * 1024 * 1024);
    await NodeFSP.appendFile(file, "x");
    await expect(Effect.runPromise(readReviewReport(file))).rejects.toThrow(
      "no larger than 16 MiB",
    );
    await expect(Effect.runPromise(readReviewReport(dir))).rejects.toThrow("regular file");
    if (NodeOS.platform() !== "win32") {
      const fifo = NodePath.join(dir, "pipe");
      NodeChildProcess.execFileSync("mkfifo", [fifo]);
      await expect(Effect.runPromise(readReviewReport(fifo))).rejects.toThrow("regular file");
    }
  } finally {
    await NodeFSP.rm(dir, { recursive: true, force: true });
  }
});
