import type { ProviderInstanceEnvironment } from "@hyakki/contracts";
import { stripAppImageRuntimeEnv } from "@hyakki/shared/appImageRuntimeEnv";
import * as HostProcess from "@hyakki/shared/HostProcess";
import * as Effect from "effect/Effect";

import { expandHomeVariable } from "./pathExpansion.ts";

const TELEMETRY_OPT_OUT_ENV: Readonly<Record<string, string>> = {
  DO_NOT_TRACK: "1",
  DISABLE_TELEMETRY: "1",
  DISABLE_ERROR_REPORTING: "1",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  OPENCODE_DISABLE_TELEMETRY: "1",
};

const PROWL_SESSION_ENV = new Set([
  "HYAKKI_PROWL_RUN_CAPABILITY_FILE",
  "HYAKKI_PROWL_SANDBOX_REQUIRED",
  "HYAKKI_PROWL_SANDBOX_WORKER",
  "HYAKKI_PROWL_SANDBOX_WORKSPACE",
  "HYAKKI_PROWL_SANDBOX_WORKSPACE_FILE",
]);

export const isProwlSessionEnvironment = (name: string) =>
  PROWL_SESSION_ENV.has(name.toUpperCase());

export const mergeProviderInstanceEnvironment = Effect.fn(function* (
  environment: ProviderInstanceEnvironment | undefined,
  baseEnv?: NodeJS.ProcessEnv,
) {
  // Provider CLIs read these to switch off their own telemetry; a value the user set still wins.
  const effectiveBase: NodeJS.ProcessEnv =
    baseEnv === undefined ? { ...TELEMETRY_OPT_OUT_ENV, ...process.env } : baseEnv;
  // Commands the agent runs inherit this env; the AppImage mount's libraries would shadow the system's.
  const hostEnv = Object.fromEntries(
    Object.entries(stripAppImageRuntimeEnv(effectiveBase)).filter(
      ([name]) => !isProwlSessionEnvironment(name),
    ),
  );
  if (!environment || environment.length === 0) {
    return hostEnv;
  }

  const home = yield* HostProcess.HomeDirectory;
  const windows = (yield* HostProcess.Platform) === "win32";
  const next: NodeJS.ProcessEnv = { ...hostEnv };
  for (const variable of environment) {
    if (isProwlSessionEnvironment(variable.name)) continue;
    // An unresolved secret reference carries no value; the registry resolves it for the provider.
    if (typeof variable.value !== "string") continue;
    // Windows reads names without regard to case, and a child gets the first spelling in sort
    // order. Upper case sorts first, so the configured value wins even where a spawn merges the
    // parent environment back in.
    const name = windows ? variable.name.toUpperCase() : variable.name;
    if (windows) {
      for (const inherited of Object.keys(next)) {
        if (inherited.toUpperCase() === name) delete next[inherited];
      }
    }
    next[name] = expandHomeVariable(name, variable.value, home);
  }
  return next;
});
