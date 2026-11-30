import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { YokaiColorPicker } from "./YokaiSettingsPanel";

function Picker() {
  const [color, setColor] = useState<string | null>(null);
  return <YokaiColorPicker value={color} disabled={false} onChange={setColor} />;
}

describe("Yokai chat color", () => {
  it("selects the default blue from none and clears it", async () => {
    await using _screen = await render(<Picker />, { router: false });
    await userEvent.click(page.getByText("Chat color", { exact: true }));
    const blue = page.getByRole("button", { name: "Chat color: Blue", exact: true });
    await expect.element(blue).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(blue);
    await expect.element(blue).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(page.getByRole("button", { name: "Clear", exact: true }));
    await expect.element(blue).toHaveAttribute("aria-pressed", "false");
  });
});
