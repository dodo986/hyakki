import { expect } from "e2e";

import { test, WEB } from "./hyakki.ts";

test(
  "A seeded thread opens by its link and shows its history",
  WEB,
  async ({ hyakki, app, screen }) => {
    const project = await hyakki.project("demo");
    const thread = await hyakki.thread({
      project,
      title: "Earlier work",
      messages: ["first", "second"],
    });
    await hyakki.open(thread);

    await expect(screen.getByText("second fixture turn complete", { exact: false })).toBeVisible();
    await app.screenshot("thread");
  },
);
