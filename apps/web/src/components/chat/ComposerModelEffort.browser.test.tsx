import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderOptionSelection,
  type ServerProviderModel,
} from "@hyakki/contracts";
import type { EffortPicker } from "@hyakki/contracts/settings";
import { createModelCapabilities, DEFAULT_VARIANT_CHOICE_ID } from "@hyakki/shared/model";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ComposerEffortColumn, describeComposerEffort } from "./ComposerModelEffort";
import { DockedPickerContext } from "./ProviderModelPicker";
import type { TraitsSelectionInput } from "./TraitsPicker";

// Shaped like Devin over ACP: its session mode comes first, and its reasoning id is its own.
function buildModels(
  levels: ReadonlyArray<readonly [id: string, label: string]>,
  withDefaultChoice = false,
): ReadonlyArray<ServerProviderModel> {
  return [
    {
      slug: "fusion",
      name: "Fusion (Claude Opus 5.5 Medium + SWE-2 High)",
      isCustom: false,
      capabilities: createModelCapabilities({
        optionDescriptors: [
          {
            id: "mode",
            label: "Session Mode",
            type: "select",
            currentValue: "bypass",
            options: [
              { id: "code", label: "Code" },
              { id: "plan", label: "Plan" },
              { id: "bypass", label: "Bypass Permissions" },
            ],
          },
          {
            id: "thought_level",
            label: "Thinking",
            type: "select",
            role: "reasoning",
            currentValue: "medium",
            options: withDefaultChoice
              ? [
                  { id: DEFAULT_VARIANT_CHOICE_ID, label: "Default" },
                  ...levels.map(([id, label]) => ({ id, label })),
                ]
              : levels.map(([id, label]) => ({ id, label })),
          },
          {
            id: "speed",
            label: "Speed",
            type: "select",
            currentValue: "standard",
            options: [
              { id: "standard", label: "Standard" },
              { id: "fast", label: "Fast" },
            ],
          },
          { id: "auto_approve", label: "Auto-approve tools", type: "boolean", currentValue: false },
        ],
      }),
    },
  ];
}

const models = buildModels([
  ["low", "Low"],
  ["medium", "Medium"],
  ["high", "High"],
]);
const fourLevelModels = buildModels([
  ["low", "Low"],
  ["medium", "Medium"],
  ["high", "High"],
  ["xhigh", "Extra high"],
]);
const sixLevelModels = buildModels([
  ["minimal", "Minimal"],
  ["low", "Low"],
  ["medium", "Medium"],
  ["high", "High"],
  ["xhigh", "Extra high"],
  ["max", "Max"],
]);
const defaultLevelModels = buildModels(
  [
    ["low", "Low"],
    ["medium", "Medium"],
    ["high", "High"],
  ],
  true,
);

// OpenCode omits the variant from the selection until the user picks one, so the current value is unset.
const variantModels: ReadonlyArray<ServerProviderModel> = [
  {
    slug: "fusion",
    name: "Beam Free",
    isCustom: false,
    capabilities: createModelCapabilities({
      optionDescriptors: [
        {
          id: "variant",
          label: "Reasoning",
          type: "select",
          currentValue: "medium",
          options: [
            { id: "low", label: "Low" },
            { id: "medium", label: "Medium", isDefault: true },
            { id: "high", label: "High" },
            { id: "xhigh", label: "Extra High" },
            { id: "max", label: "Max" },
          ],
        },
      ],
    }),
  },
];

function traitsInput(
  models: ReadonlyArray<ServerProviderModel>,
  modelOptions: ReadonlyArray<ProviderOptionSelection>,
  onModelOptionsChange: (next: ReadonlyArray<ProviderOptionSelection> | undefined) => void,
): TraitsSelectionInput {
  return {
    provider: ProviderDriverKind.make("acpRegistry"),
    instanceId: ProviderInstanceId.make("devin"),
    models,
    model: "fusion",
    modelOptions,
    onModelOptionsChange,
  };
}

function Column(props: {
  effortPicker?: EffortPicker;
  models?: ReadonlyArray<ServerProviderModel>;
}) {
  const [options, setOptions] = useState<ReadonlyArray<ProviderOptionSelection>>([]);
  const traits = traitsInput(props.models ?? models, options, (next) => setOptions(next ?? []));
  return (
    <>
      <div data-model-picker-effort>
        <ComposerEffortColumn traits={traits} effortPicker={props.effortPicker ?? "slider"} />
      </div>
      <p role="status">{describeComposerEffort(traits, "bars", "sm").suffix}</p>
    </>
  );
}

it("draws an agent's reasoning as one scale and keeps its mode out of the levels", async () => {
  await using screen = await render(<Column />, { router: false }); // no routes involved
  const status = screen.getByRole("status");
  expect(status.element().querySelector("[data-composer-effort-glyph]")).not.toBeNull();
  await expect.element(status).toHaveTextContent("");

  const level = screen.getByRole("slider", { name: "Thinking" });
  await expect.element(level).toHaveAttribute("aria-valuetext", "Medium");
  await expect.element(screen.getByRole("radio")).toHaveLength(0);
  await expect.element(screen.getByRole("radio", { name: "Plan" })).not.toBeInTheDocument();

  // Left and Right step the level; Up and Down leave the scale for the option rows.
  await userEvent.tab();
  await expect.element(level).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(level).toHaveAttribute("aria-valuetext", "High");
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(level).toHaveAttribute("aria-valuetext", "Medium");
  await userEvent.keyboard("{ArrowDown}{ArrowDown}");
  const speed = screen.getByRole("button", { name: "Speed: Standard" });
  await expect.element(speed).toHaveFocus();
  await expect.element(page.getByRole("menuitemradio")).not.toBeInTheDocument();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(page.getByRole("menuitemradio", { name: "Standard" })).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(page.getByRole("menuitemradio")).not.toBeInTheDocument();
  await expect.element(speed).toHaveFocus();

  await userEvent.click(screen.getByText("Auto-approve tools"));
  await expect
    .element(screen.getByRole("switch", { name: "Auto-approve tools" }))
    .toHaveAttribute("aria-checked", "true");

  await userEvent.click(screen.getByRole("button", { name: "Session Mode: Bypass Permissions" }));
  await userEvent.click(page.getByRole("menuitemradio", { name: "Plan" }));
  await expect
    .element(screen.getByRole("button", { name: "Session Mode: Plan" }))
    .toBeInTheDocument();
  await expect.element(page.getByRole("menuitemradio")).not.toBeInTheDocument();
});

it("picks a reasoning level by its first letter", async () => {
  await using screen = await render(<Column />, { router: false }); // no routes involved
  const level = screen.getByRole("slider", { name: "Thinking" });
  await userEvent.tab();
  await expect.element(level).toHaveFocus();
  await userEvent.keyboard("l");
  await expect.element(level).toHaveAttribute("aria-valuetext", "Low");
  for (const key of ["{Control>}h{/Control}", "{Meta>}h{/Meta}", "{Alt>}h{/Alt}", "{Delete}"]) {
    await userEvent.keyboard(key);
    await expect.element(level).toHaveAttribute("aria-valuetext", "Low");
  }
  await userEvent.keyboard("H");
  await expect.element(level).toHaveAttribute("aria-valuetext", "High");
  // Wraps past the last level back to the first match.
  await userEvent.keyboard("m");
  await expect.element(level).toHaveAttribute("aria-valuetext", "Medium");
});

it("puts the level inside the compact card's bar with reset beside it", async () => {
  await using screen = await render(
    <DockedPickerContext value={{ modelLabel: "Fusion", compact: true }}>
      <Column models={defaultLevelModels} />
    </DockedPickerContext>,
    { router: false }, // no routes involved
  );
  const level = screen.getByRole("slider", { name: "Thinking" });
  await expect.element(level).toHaveAttribute("aria-valuetext", "Medium");
  // The compact card prints the level on the track instead of a separate value row.
  await expect.element(level).toHaveTextContent("Medium");
  const reset = screen.getByRole("button", { name: "Reset to default" });
  expect(reset.element().parentElement).toBe(level.element().parentElement);
  await userEvent.click(reset);
  await expect.element(level).toHaveAttribute("aria-valuetext", "Default");
});

it("keeps the level rows when the effort picker style is rows", async () => {
  await using screen = await render(<Column effortPicker="rows" />, { router: false }); // no routes involved
  await expect.element(screen.getByRole("slider", { name: "Thinking" })).not.toBeInTheDocument();
  const levels = screen.getByRole("radiogroup", { name: "Thinking" });
  await expect.element(levels.getByRole("radio")).toHaveLength(3);
  await expect
    .element(screen.getByRole("radio", { name: "Medium" }))
    .toHaveAttribute("aria-checked", "true");
});

it("shows the slider for four levels", async () => {
  await using screen = await render(<Column models={fourLevelModels} />, { router: false }); // no routes involved
  const level = screen.getByRole("slider", { name: "Thinking" });
  await expect.element(level).toHaveAttribute("aria-valuemax", "3");
  await expect.element(level).toHaveAttribute("aria-valuetext", "Medium");
});

it("shows the slider for six levels and steps to the last one", async () => {
  await using screen = await render(<Column models={sixLevelModels} />, { router: false }); // no routes involved
  const level = screen.getByRole("slider", { name: "Thinking" });
  await expect.element(level).toHaveAttribute("aria-valuemax", "5");
  await userEvent.tab();
  await expect.element(level).toHaveFocus();
  await userEvent.keyboard("{End}");
  await expect.element(level).toHaveAttribute("aria-valuetext", "Max");
});

it("shows the slider when a variant has no explicit selection yet", async () => {
  await using screen = await render(<Column models={variantModels} />, { router: false }); // no routes involved
  const level = screen.getByRole("slider", { name: "Reasoning" });
  await expect.element(level).toHaveAttribute("aria-valuemax", "4");
  await expect.element(level).toHaveAttribute("aria-valuetext", "Medium");
  await expect.element(screen.getByRole("radio")).toHaveLength(0);
});

it("shows the slider for three levels plus the no-variant Default choice", async () => {
  await using screen = await render(<Column models={defaultLevelModels} />, { router: false }); // no routes involved
  const level = screen.getByRole("slider", { name: "Thinking" });
  await expect.element(level).toHaveAttribute("aria-valuemax", "3");
  await expect.element(level).toHaveAttribute("aria-valuetext", "Medium");
});
