import { DEFAULT_HOSTED_APP_URL } from "@hyakki/shared/connectAuth";
import { afterEach, expect, it, vi } from "vite-plus/test";

// Keep config parsing independent of local env files and build credentials.
vi.mock("../../scripts/lib/public-config.ts", () => ({
  loadRepoEnv: () => ({
    APP_VARIANT: process.env.APP_VARIANT,
    HYAKKI_EXPO_OWNER: process.env.HYAKKI_EXPO_OWNER,
    HYAKKI_EXPO_PROJECT_ID: process.env.HYAKKI_EXPO_PROJECT_ID,
    HYAKKI_IOS_APPLE_TEAM_ID: process.env.HYAKKI_IOS_APPLE_TEAM_ID,
    HYAKKI_MOBILE_UPDATES_ENABLED: process.env.HYAKKI_MOBILE_UPDATES_ENABLED,
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

async function loadConfig(variant: string | undefined) {
  vi.resetModules();
  vi.stubEnv("APP_VARIANT", variant);
  return (await import("./app.config.ts")).default;
}

it.each(["prod", ""])("rejects APP_VARIANT=%j before selecting production IDs", async (value) => {
  await expect(loadConfig(value)).rejects.toThrow(
    "APP_VARIANT must be development, preview, or production.",
  );
});

it.each([
  [undefined, "dev.ryoku.hyakki"],
  ["development", "dev.ryoku.hyakki.dev"],
  ["preview", "dev.ryoku.hyakki.preview"],
  ["production", "dev.ryoku.hyakki"],
])("keeps the iOS and Android identifiers for APP_VARIANT=%j", async (value, identifier) => {
  const config = await loadConfig(value);
  expect(config.ios?.bundleIdentifier).toBe(identifier);
  expect(config.android?.package).toBe(identifier);
  // Copied thread links open this app only while hyakki.ryoku.dev lists it.
  const host = new URL(DEFAULT_HOSTED_APP_URL).host;
  expect(config.ios?.associatedDomains).toContain(`applinks:${host}`);
  expect(config.android?.intentFilters?.[0]?.data).toEqual([
    { scheme: "https", host, pathPrefix: "/threads/" },
  ]);
});

it("keeps unconfigured builds independent of an Expo account and signing team", async () => {
  vi.stubEnv("HYAKKI_EXPO_OWNER", undefined);
  vi.stubEnv("HYAKKI_EXPO_PROJECT_ID", undefined);
  vi.stubEnv("HYAKKI_IOS_APPLE_TEAM_ID", undefined);
  const config = await loadConfig("development");
  expect(config.owner).toBeUndefined();
  expect(config.extra?.eas.projectId).toBeUndefined();
  expect(config.ios?.appleTeamId).toBeUndefined();
  expect(config.updates?.enabled).toBe(false);
  expect(config.updates?.url).toBeUndefined();
});

it("uses the configured Hyakki Expo project and signing team", async () => {
  vi.stubEnv("HYAKKI_EXPO_OWNER", "hyakki-maintainers");
  vi.stubEnv("HYAKKI_EXPO_PROJECT_ID", "00000000-0000-4000-8000-000000000001");
  vi.stubEnv("HYAKKI_IOS_APPLE_TEAM_ID", "HYAKKITEAM");
  const config = await loadConfig("production");
  expect(config.owner).toBe("hyakki-maintainers");
  expect(config.extra?.eas.projectId).toBe("00000000-0000-4000-8000-000000000001");
  expect(config.ios?.appleTeamId).toBe("HYAKKITEAM");
  expect(config.updates?.enabled).toBe(true);
  expect(config.updates?.url).toBe("https://u.expo.dev/00000000-0000-4000-8000-000000000001");
});

it("allows disabling updates for a configured Expo project", async () => {
  vi.stubEnv("HYAKKI_EXPO_PROJECT_ID", "00000000-0000-4000-8000-000000000001");
  vi.stubEnv("HYAKKI_MOBILE_UPDATES_ENABLED", "0");
  expect((await loadConfig("production")).updates?.enabled).toBe(false);
});
