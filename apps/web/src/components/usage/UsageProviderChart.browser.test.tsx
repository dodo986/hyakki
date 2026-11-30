import { UsageDay } from "@hyakki/contracts";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { UsageProviderChart } from "./UsageProviderChart";

it("shows estimated Prowl savings separately from processed tokens and hides them in cost view", async () => {
  const props = {
    providers: ["codex"] as const,
    days: ["2026-08-01", "2026-08-02"],
    daily: [
      {
        day: "2026-08-01",
        costUsd: 1,
        totalTokens: 100,
        byProvider: new Map([["codex" as const, { costUsd: 1, totalTokens: 100 }]]),
      },
    ],
    hours: [],
    hourly: [],
    prowlSavings: [{ day: UsageDay.make("2026-08-01"), estimatedTokens: 200 }],
    referenceTime: undefined,
    resolution: "day" as const,
    timeZone: "UTC",
    hour12: false,
  };
  await using screen = await render(<UsageProviderChart {...props} metric="tokens" />);
  await expect
    .element(screen.getByText("Estimated Prowl savings", { exact: true }).first())
    .toBeVisible();
  expect(screen.container.querySelector('path[stroke-dasharray="5 4"]')).not.toBeNull();
  expect(screen.container.querySelector("table")?.textContent).toContain("200");
  await screen.rerender(<UsageProviderChart {...props} metric="cost" />);
  expect(screen.container.querySelector('path[stroke-dasharray="5 4"]')).toBeNull();
  expect(screen.container.textContent).not.toContain("Estimated Prowl savings");
});
