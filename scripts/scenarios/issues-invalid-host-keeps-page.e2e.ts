import { expect } from "e2e";

import { test, WEB } from "./hyakki.ts";

test("An invalid host filter keeps the Issues page open", WEB, async ({ hyakki, app, browser }) => {
  await hyakki.project("demo");
  await hyakki.open("/issues?host=true");

  await app.screenshot("issues-invalid-host");
  await expect(browser.locator("h1")).toHaveText("Issues");
});
