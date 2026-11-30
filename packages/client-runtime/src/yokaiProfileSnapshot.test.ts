import { expect, it } from "vite-plus/test";
import { rememberYokaiSave, resolveYokaiProfile } from "./yokaiProfileSnapshot.ts";

it("uses the acknowledged profile only while the old snapshot is still current", () => {
  const before = { id: "kappa", memoryEnabled: false };
  const saved = { id: "kappa", memoryEnabled: true };
  rememberYokaiSave("env", before, saved);
  expect(resolveYokaiProfile("env", before)).toBe(saved);
  expect(resolveYokaiProfile("other", before)).toBe(before);
  const newer = { id: "kappa", memoryEnabled: false };
  expect(resolveYokaiProfile("env", newer)).toBe(newer);
});
