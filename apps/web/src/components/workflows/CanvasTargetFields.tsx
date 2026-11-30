import { useAtomValue } from "@effect/atom-react";
import { type EnvironmentId, ProjectId, ProviderInstanceId } from "@hyakki/contracts";
import { T, useGT } from "gt-react";

import { useEnvironmentSettings } from "../../hooks/useSettings";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import {
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
} from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { SETTINGS_PICKER_TRIGGER_CLASSNAME } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import type { CanvasAgentTarget } from "./workflowCanvas.logic";

export type CanvasTargetChoices = {
  readonly projects: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  readonly yokais: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly threadId: string | null;
  }>;
};

export function canvasTargetName(
  target: CanvasAgentTarget,
  { projects, yokais }: CanvasTargetChoices,
): string | null {
  if (target.project !== undefined)
    return projects.find((project) => project.id === target.project)?.title ?? null;
  return yokais.find((yokai) => yokai.threadId === target.threadId)?.name ?? null;
}

/** One picker for both targets: a new thread in a project, or a Yokai's conversation. */
export function CanvasTargetSelect({
  target,
  choices,
  onChange,
  className,
  ariaLabel,
  onFocus,
}: {
  readonly target: CanvasAgentTarget;
  readonly choices: CanvasTargetChoices;
  readonly onChange: (target: CanvasAgentTarget) => void;
  readonly className: string;
  readonly ariaLabel: string;
  readonly onFocus?: () => void;
}) {
  const gt = useGT();
  const value =
    target.project !== undefined
      ? `project:${target.project}`
      : target.threadId
        ? `yokai:${target.threadId}`
        : "";
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      className={className}
      onPointerDown={(event) => event.stopPropagation()}
      onFocus={onFocus}
      onChange={(event) => {
        const [kind, id = ""] = event.currentTarget.value.split(/:(.*)/s);
        onChange(
          kind === "project"
            ? { threadId: "", project: id, ...(target.model ? { model: target.model } : {}) }
            : { threadId: kind === "yokai" ? id : "" },
        );
      }}
    >
      <option value="">{gt("Choose where it runs")}</option>
      {choices.projects.length > 0 ? (
        <optgroup label={gt("New agent thread in")}>
          {choices.projects.map((project) => (
            <option key={project.id} value={`project:${project.id}`}>
              {gt("New thread in {project}", { project: project.title })}
            </option>
          ))}
        </optgroup>
      ) : null}
      {choices.yokais.length > 0 ? (
        <optgroup label={gt("Continue a Yokai")}>
          {choices.yokais.map((yokai) => (
            <option key={yokai.id} value={`yokai:${yokai.threadId}`}>
              {yokai.name}
            </option>
          ))}
        </optgroup>
      ) : null}
    </select>
  );
}

/** The model a new thread starts with; unset follows the project's default. */
function CanvasModelField({
  environmentId,
  project,
  model,
  onChange,
}: {
  readonly environmentId: EnvironmentId;
  readonly project: string;
  readonly model: CanvasAgentTarget["model"];
  readonly onChange: (model: CanvasAgentTarget["model"]) => void;
}) {
  const gt = useGT();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const unifiedSettings = useEnvironmentSettings(environmentId);
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  if (!settings || !project) return null;
  const projectId = ProjectId.make(project);
  const selected = model
    ? { instanceId: ProviderInstanceId.make(model.instanceId), model: model.model }
    : resolveProjectDefaultProviderModelSelection(providers, settings, projectId);
  return (
    <div className="space-y-2 text-sm">
      <span className="flex items-center justify-between gap-2">
        <T>Model</T>
        {model ? (
          <Button size="xs" variant="ghost" onClick={() => onChange(undefined)}>
            <T>Use project default</T>
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">
            <T>Project default</T>
          </span>
        )}
      </span>
      {selected ? (
        <ProviderModelPicker
          environmentId={environmentId}
          activeInstanceId={selected.instanceId}
          model={selected.model}
          lockedProvider={null}
          instanceEntries={providerInstanceEntriesFor(providers, settings, projectId)}
          modelOptionsByInstance={getCustomModelOptionsByInstance(
            unifiedSettings,
            providers,
            selected.instanceId,
            selected.model,
          )}
          isComposerOwned={false}
          triggerAriaLabel={gt("Model")}
          triggerClassName={`${SETTINGS_PICKER_TRIGGER_CLASSNAME} w-full`}
          onInstanceModelChange={(instanceId, next) => onChange({ instanceId, model: next })}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          <T>No model is available for this project yet.</T>
        </p>
      )}
    </div>
  );
}

/** Where a piece of agent work runs, and the model a new thread starts with. */
export function CanvasTargetFields({
  label,
  target,
  choices,
  environmentId,
  onChange,
}: {
  readonly label: string;
  readonly target: CanvasAgentTarget;
  readonly choices: CanvasTargetChoices;
  readonly environmentId: EnvironmentId;
  readonly onChange: (target: CanvasAgentTarget) => void;
}) {
  return (
    <>
      <label className="block space-y-2 text-sm">
        <span>{label}</span>
        <CanvasTargetSelect
          ariaLabel={label}
          target={target}
          choices={choices}
          onChange={onChange}
          className="h-9 w-full rounded-md border bg-background px-2 text-sm"
        />
      </label>
      {target.project !== undefined ? (
        <CanvasModelField
          environmentId={environmentId}
          project={target.project}
          model={target.model}
          onChange={(model) =>
            onChange({ threadId: "", project: target.project!, ...(model ? { model } : {}) })
          }
        />
      ) : null}
      {choices.projects.length === 0 && choices.yokais.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          <T>Add a project or a Yokai first to run agent work.</T>
        </p>
      ) : null}
    </>
  );
}
