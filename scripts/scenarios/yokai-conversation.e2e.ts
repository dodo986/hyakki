import { expect } from "e2e";
import { test, WEB } from "./hyakki.ts";

test("a Yokai keeps its own conversation", WEB, async ({ hyakki, screen, app, browser }) => {
  await hyakki.project("Yokai workspace");
  await hyakki.open("/yokais");
  await screen.getByRole("button", "New Yokai").tap();
  await screen.getByLabel("Name", { exact: true }).fill("Kappa");
  await screen.getByLabel("Role", { exact: true }).fill("Researcher");
  await screen.getByLabel("Instructions", { exact: true }).fill("Please research carefully.");
  await screen.getByRole("button", "Save Yokai").tap();
  await expect(screen.getByText("Kappa", { exact: true })).toHaveCount(2);
  await app.screenshot("yokai-roster");
  await screen.getByRole("button", "Kappa Researcher", { exact: true }).tap();
  await expect(screen.getByText("Yokai conversation", { exact: true })).toBeVisible();
  await screen.getByRole("textbox").fill("Please review this project.");
  await screen.getByRole("button", "Submit message", { exact: true }).tap();
  await expect(screen.getByText("todo list fixture complete", { exact: false })).toBeVisible();
  await expect(screen.getByRole("heading", "Kappa", { exact: true })).toBeVisible();
  await screen.getByRole("button", "Edit Yokai: Kappa").tap();
  await browser.evaluate(() => {
    document.documentElement.classList.add("wco");
    document.documentElement.style.setProperty("--workspace-native-controls-inset", "144px");
    return null;
  });
  const closeButtonRight = await browser.evaluate(
    () =>
      document
        .querySelector('aside[aria-label="Edit Yokai"] button[aria-label="Close"]')!
        .getBoundingClientRect().right,
  );
  const viewportWidth = await browser.evaluate(() => window.innerWidth);
  expect(closeButtonRight).toBeLessThanOrEqual(viewportWidth - 144);
  await browser.evaluate(() => {
    document.documentElement.classList.remove("wco");
    document.documentElement.style.removeProperty("--workspace-native-controls-inset");
    return null;
  });
  await app.screenshot("yokai-settings");
  await screen.getByRole("button", "Model", { exact: true }).tap();
  await browser.keyboard.type("Plan and reads");
  await browser.keyboard.press("Enter");
  await screen.getByLabel("Role", { exact: true }).fill("Investigator");
  await screen.getByText("Chat color", { exact: true }).tap();
  await screen.getByRole("button", "Chat color: Blue", { exact: true }).tap();
  await screen.getByText("Memories", { exact: true }).tap();
  await screen.getByRole("switch", "Memory", { exact: true }).tap();
  await expect(screen.getByRole("switch", "Memory", { exact: true })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await screen.getByRole("button", "Threads", { exact: true }).tap();
  const discardDialog = screen.getByRole("alertdialog");
  await expect(discardDialog.getByText("Discard unsaved Yokai changes?")).toBeVisible();
  await discardDialog.getByRole("button", "Cancel", { exact: true }).tap();
  await expect(screen.getByLabel("Role", { exact: true })).toHaveValue("Investigator");
  await screen.getByRole("button", "Save Yokai").tap();
  await expect(screen.getByText("Investigator", { exact: true })).toBeVisible();
  const responseColor = await browser.evaluate(
    () =>
      [...document.querySelectorAll("h3")].find((heading) => heading.textContent === "Kappa")
        ?.parentElement?.style.backgroundColor ?? "",
  );
  expect(responseColor).not.toBe("");
  await screen.getByRole("button", "Edit Yokai: Kappa").tap();
  await screen.getByText("Chat color", { exact: true }).tap();
  await expect(screen.getByRole("button", "Chat color: Blue", { exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await screen.getByText("Memories", { exact: true }).tap();
  await expect(screen.getByRole("switch", "Memory", { exact: true })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await screen
    .getByRole("complementary", "Edit Yokai")
    .getByRole("button", "Close", { exact: true })
    .tap();
  await expect(screen.getByRole("button", "Plan and reads", { exact: false })).toBeVisible();
  await app.screenshot("yokai-conversation");
  await screen.getByRole("button", "Threads", { exact: true }).tap();
  await expect(screen.getByText("Yokai · Kappa", { exact: true })).toHaveCount(0);
  await screen.getByRole("combobox", "Search threads").fill("Kappa");
  await expect(screen.getByText("Yokai · Kappa", { exact: true })).toHaveCount(0);
  await screen.getByRole("button", "Clear thread search").tap();
  await screen.getByRole("button", "My Yokais", { exact: true }).tap();
  await screen.getByRole("button", "Kappa Investigator", { exact: true }).tap();
  await expect(screen.getByText("Yokai conversation", { exact: true })).toBeVisible();
  await hyakki.open("/yokais");
  await screen.getByRole("button", "Messages", { exact: true }).tap();
  await expect(screen.getByText("Yokai conversation", { exact: true })).toBeVisible();
  await hyakki.open("/yokais");
  await screen.getByRole("button", "Schedule", { exact: true }).tap();
  await expect(
    screen.getByText(
      "Each run continues this conversation, in its workspace and with its current model.",
    ),
  ).toBeVisible();
  await expect(screen.getByRole("button", "Plan and reads", { exact: false })).toBeVisible();
  await screen.getByLabel("Name", { exact: true }).fill("Research check-in");
  await screen.getByLabel("Prompt", { exact: true }).fill("Review the latest findings.");
  await screen.getByRole("button", "Create task").tap();
  await expect(screen.getByText("Research check-in", { exact: true })).toBeVisible();
  await hyakki.open("/yokais");
  await screen.getByRole("button", "Edit Yokai: Kappa").tap();
  await screen.getByText("Routines", { exact: true }).tap();
  await screen.getByRole("button", "Research check-in", { exact: false }).tap();
  await expect(screen.getByLabel("Name", { exact: true })).toHaveValue("Research check-in");
  await hyakki.open("/yokais");
  await screen.getByRole("button", "Settings", { exact: true }).tap();
  await screen.getByRole("complementary", "Edit Yokai").getByRole("button", "Remove Yokai").tap();
  await expect(
    screen.getByText(
      "Remove this Yokai? Its saved memories will be deleted. Its conversation and schedules will remain active.",
    ),
  ).toBeVisible();
  await screen.getByRole("alertdialog").getByRole("button", "Confirm", { exact: true }).tap();
  await expect(screen.getByText("No Yokais yet")).toBeVisible();
  await screen.getByRole("button", "Threads", { exact: true }).tap();
  await expect(screen.getByText("Yokai · Kappa", { exact: true })).toBeVisible();
});
