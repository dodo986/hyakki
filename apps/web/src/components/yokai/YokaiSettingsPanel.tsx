import { useAtomValue } from "@effect/atom-react";
import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  DEFAULT_LIBRARY_ACCESS,
  DEFAULT_RUNTIME_MODE,
  VAULT_SERVICE_LABELS,
  type VaultCredentialService,
  type RuntimeMode,
  type EnvironmentId,
  type YokaiProfile,
  type ThreadId,
  type ProjectId,
  type ChatFileAttachment,
} from "@hyakki/contracts";
import { scopeThreadRef } from "@hyakki/client-runtime/environment";
import { resolveProviderSkillsForCwd } from "@hyakki/client-runtime/providerSkills";
import { rememberYokaiSave, resolveYokaiProfile } from "@hyakki/client-runtime/state/server";
import { allWorkflowRunNodes, groupWorkflowRuns } from "@hyakki/client-runtime/workflows";
import { createModelSelection } from "@hyakki/shared/model";
import { resolveProjectSettings } from "@hyakki/shared/projectSettings";
import { useBlocker, useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  BookOpenIcon,
  BlocksIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarClockIcon,
  ChevronRightIcon,
  FileTextIcon,
  GaugeIcon,
  PaletteIcon,
  PuzzleIcon,
  SettingsIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";

import { useProjects, useQuietThreadShell, useServerConfigs } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { useManagedPolicy } from "../../state/managedPolicy";
import {
  runtimeModeLimitsTarget,
  useProviderRuntimeModeLimits,
} from "../../state/runtimeModeLimits";
import { useShownThreadRouteTarget } from "../../hooks/useShownThreadRouteTarget";
import { useClientSettings, useEnvironmentSettings } from "../../hooks/useSettings";
import { formatDateTimeTimestamp } from "../../timestampFormat";
import { randomUUID } from "../../lib/utils";
import { useComposerDraftStore } from "../../composerDraftStore";
import { requestConfirmDialog } from "../../confirmDialog";
import { useRightPanelStore } from "../../rightPanelStore";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import {
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
} from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import {
  resolveRuntimeModeOptions,
  runtimeModeConfig,
  runtimeModeOptions,
} from "../chat/runtimeModeConfig";
import { useProviderWorkspaceSnapshotRefresh } from "../chat/useProviderWorkspaceSnapshotRefresh";
import { SETTINGS_PICKER_TRIGGER_CLASSNAME } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Switch } from "../ui/switch";
import { routinesForYokai } from "./yokaiRoutines";
import { YokaiFiles } from "./YokaiFiles";
import { LibraryAccessSelect } from "../library/LibraryAccessSelect";
import { YokaiComputer } from "./YokaiComputer";
import { YokaiTables } from "./YokaiTables";
import { WorkflowStateWord } from "../workflows/WorkflowRunFeed";

type Selection = { environmentId: EnvironmentId; id: string };

export function YokaiColorPicker({
  value,
  disabled,
  onChange,
}: {
  value: string | null;
  disabled: boolean;
  onChange: (color: string | null) => void;
}) {
  const gt = useGT();
  const presets = [
    { color: "#f75d59", label: gt("Red") },
    { color: "#eb7007", label: gt("Orange") },
    { color: "#e5a50a", label: gt("Yellow") },
    { color: "#07b655", label: gt("Green") },
    { color: "#0eafa2", label: gt("Cyan") },
    { color: "#06a8d3", label: gt("Sky") },
    { color: "#4699fe", label: gt("Blue") },
    { color: "#8688ff", label: gt("Indigo") },
    { color: "#b474f4", label: gt("Violet") },
    { color: "#dc63c6", label: gt("Magenta") },
    { color: "#f05b93", label: gt("Pink") },
  ];
  const colorLabel = value
    ? (presets.find((item) => item.color === value.toLowerCase())?.label ?? value.toUpperCase())
    : gt("None");
  return (
    <details className="group overflow-hidden rounded-md border border-border bg-background text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <PaletteIcon className="size-4 shrink-0 text-muted-foreground" />
        <span>
          <T>Chat color</T>
        </span>
        <span className="ml-auto text-xs text-muted-foreground">{colorLabel}</span>
        {value ? (
          <span
            aria-hidden="true"
            className="size-4 rounded-full border border-border"
            style={{ backgroundColor: value }}
          />
        ) : null}
        <ChevronRightIcon className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-3 border-t border-border p-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label={gt("Chat color")}>
          {presets.map(({ color, label }) => (
            <button
              key={color}
              type="button"
              aria-label={`${gt("Chat color")}: ${label}`}
              aria-pressed={value?.toLowerCase() === color}
              disabled={disabled}
              onClick={() => onChange(color)}
              className="size-7 rounded-full border border-border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-foreground"
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            aria-label={gt("Chat color")}
            type="color"
            value={value ?? "#4699fe"}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            className="h-9 w-12 cursor-pointer rounded border border-input bg-background p-1"
          />
          <span className="text-sm text-muted-foreground">{colorLabel}</span>
          {value ? (
            <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(null)}>
              <T>Clear</T>
            </Button>
          ) : null}
        </div>
      </div>
    </details>
  );
}
let closeGuard: (() => Promise<boolean>) | null = null;
export async function requestCloseYokaiSettings() {
  if (closeGuard) return closeGuard();
  useYokaiSettingsPanel.getState().close();
  return true;
}
export const useYokaiSettingsPanel = create<{
  selection: Selection | null;
  open: (selection: Selection) => void;
  close: () => void;
}>((set) => ({
  selection: null,
  open: (selection) => set({ selection }),
  close: () => set({ selection: null }),
}));

export function YokaiSettingsPanel() {
  const selection = useYokaiSettingsPanel((state) => state.selection);
  return selection ? (
    <SelectedYokaiSettings key={`${selection.environmentId}:${selection.id}`} {...selection} />
  ) : null;
}

function SelectedYokaiSettings({ environmentId, id }: Selection) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const sourceProfile = settings?.yokais.find((item) => item.id === id);
  const profile = sourceProfile ? resolveYokaiProfile(environmentId, sourceProfile) : undefined;
  const close = useYokaiSettingsPanel((state) => state.close);
  const pathname = useLocation({ select: (location) => location.pathname });
  const target = useShownThreadRouteTarget().shownTarget;
  if (
    !profile ||
    (pathname !== "/yokais" &&
      !(
        target?.kind === "server" &&
        target.threadRef.environmentId === environmentId &&
        target.threadRef.threadId === profile.threadId
      ))
  )
    return null;
  return (
    <YokaiSettingsForm
      environmentId={environmentId}
      profile={profile}
      sourceProfile={sourceProfile!}
      close={close}
    />
  );
}

function YokaiSettingsForm({
  environmentId,
  profile,
  sourceProfile,
  close,
}: {
  environmentId: EnvironmentId;
  profile: YokaiProfile;
  sourceProfile: YokaiProfile;
  close: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const update = useAtomCommand(serverEnvironment.updateSettings);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const updateThread = useOrchestrationCommand(threadEnvironment.updateMetadata);
  const updateRuntimeMode = useOrchestrationCommand(threadEnvironment.setRuntimeMode);
  const canEdit = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  const canRefreshSkills = useAtomValue(
    serverEnvironment.refreshProviders.permissionAtom(environmentId),
  );
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const canSchedule = useAtomValue(
    serverEnvironment.upsertScheduledTask.permissionAtom(environmentId),
  );
  const projects = useProjects();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const unifiedSettings = useEnvironmentSettings(environmentId);
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  const capabilities = useServerConfigs().get(environmentId)?.environment.capabilities;
  const conflictingConversation =
    profile.threadId !== null &&
    (settings?.yokais.filter((item) => item.threadId === profile.threadId).length ?? 0) > 1;
  const supportsMemories = capabilities?.yokaiMemories === true;
  const threadRef = profile.threadId ? scopeThreadRef(environmentId, profile.threadId) : null;
  const shell = useQuietThreadShell(threadRef);
  const [initialProfile] = useState(profile);
  const conversationChanged = initialProfile.threadId !== profile.threadId;
  const [name, setName] = useState(profile.name);
  const [role, setRole] = useState(profile.role);
  const [description, setDescription] = useState(profile.description);
  const [instructions, setInstructions] = useState(profile.instructions);
  const [systemPrompt, setSystemPrompt] = useState(profile.systemPrompt ?? "");
  const [chatColor, setChatColor] = useState(profile.chatColor ?? null);
  const [memoryEnabled, setMemoryEnabled] = useState(profile.memoryEnabled !== false);
  const [memoryDraftDirty, setMemoryDraftDirty] = useState(false);
  const [browserAccess, setBrowserAccess] = useState(profile.browserAccess !== false);
  const [deviceAccess, setDeviceAccess] = useState(profile.deviceAccess !== false);
  const [computerAccess, setComputerAccess] = useState(profile.computerAccess === true);
  const [libraryAccess, setLibraryAccess] = useState(
    profile.libraryAccess ?? DEFAULT_LIBRARY_ACCESS,
  );
  const [disabledPrivateReadServices, setDisabledPrivateReadServices] = useState(
    profile.disabledPrivateReadServices ?? [],
  );
  const [skills, setSkills] = useState(profile.skills ?? []);
  const [skillSearch, setSkillSearch] = useState("");
  const [refreshingSkills, setRefreshingSkills] = useState(false);
  const [skillRefreshFailed, setSkillRefreshFailed] = useState(false);
  const [workspaceFolderPaths, setWorkspaceFolderPaths] = useState(
    profile.workspaceFolderPaths ?? null,
  );
  const [backupModels, setBackupModels] = useState(
    profile.backupModels ?? { automatic: false, order: [] },
  );
  const [modelSelection, setModelSelection] = useState(
    profile.threadId ? null : profile.modelSelection,
  );
  const [modelChanged, setModelChanged] = useState(false);
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [conversationSaveConflict, setConversationSaveConflict] = useState(false);
  const [removeError, setRemoveError] = useState(false);
  const released = useRef(false);
  const project = projects.find(
    (item) => item.environmentId === environmentId && item.id === profile.projectId,
  );
  const entries = settings
    ? providerInstanceEntriesFor(providers, settings, profile.projectId)
    : [];
  const selectedModel =
    modelSelection ??
    shell?.modelSelection ??
    (settings
      ? resolveProjectDefaultProviderModelSelection(providers, settings, profile.projectId)
      : null);
  const skillCwd = shell?.worktreePath ?? project?.workspaceRoot ?? null;
  const skillRefresh = useProviderWorkspaceSnapshotRefresh({
    environmentId,
    gitCwd: skillCwd,
    instanceId: selectedModel?.instanceId,
  });
  const skillProvider = providers.find(
    (provider) => provider.instanceId === selectedModel?.instanceId,
  );
  const availableSkills = skillProvider
    ? resolveProviderSkillsForCwd(skillProvider, skillCwd).filter(
        (skill) => skill.enabled && !skill.userInvocationOnly,
      )
    : [];
  const skillQuery = skillSearch.trim().toLocaleLowerCase();
  const visibleSkills = availableSkills.filter((skill) =>
    [skill.name, skill.displayName, skill.shortDescription, skill.description].some((value) =>
      value?.toLocaleLowerCase().includes(skillQuery),
    ),
  );
  const unavailableSkills = skills.filter(
    (skill) => !availableSkills.some((available) => available.path === skill.path),
  );
  const visibleUnavailableSkills = unavailableSkills.filter((skill) =>
    skill.name.toLocaleLowerCase().includes(skillQuery),
  );
  const effectiveRuntimeMode =
    runtimeMode ??
    shell?.runtimeMode ??
    profile.runtimeMode ??
    (settings && project
      ? resolveProjectSettings(settings, project.id, project).settings.defaultRuntimeMode
      : DEFAULT_RUNTIME_MODE);
  const supportedModes = skillProvider?.supportedRuntimeModes;
  const managedPolicy = useManagedPolicy(environmentId);
  const modeLimits = useProviderRuntimeModeLimits(
    runtimeModeLimitsTarget(environmentId, selectedModel?.instanceId, skillCwd),
  );
  const modeOptions = resolveRuntimeModeOptions(
    runtimeModeOptions.filter(
      (mode) =>
        mode === effectiveRuntimeMode || !supportedModes?.length || supportedModes.includes(mode),
    ),
    managedPolicy,
    m,
    modeLimits,
  );
  const selectedModeDenied = modeOptions.find(
    (option) => option.mode === effectiveRuntimeMode,
  )?.disabledReason;
  const dirty =
    memoryDraftDirty ||
    name.trim() !== initialProfile.name ||
    role.trim() !== initialProfile.role ||
    description !== initialProfile.description ||
    instructions !== initialProfile.instructions ||
    systemPrompt !== (initialProfile.systemPrompt ?? "") ||
    chatColor !== (initialProfile.chatColor ?? null) ||
    memoryEnabled !== (initialProfile.memoryEnabled !== false) ||
    browserAccess !== (initialProfile.browserAccess !== false) ||
    deviceAccess !== (initialProfile.deviceAccess !== false) ||
    computerAccess !== (initialProfile.computerAccess === true) ||
    libraryAccess !== (initialProfile.libraryAccess ?? DEFAULT_LIBRARY_ACCESS) ||
    JSON.stringify(disabledPrivateReadServices) !==
      JSON.stringify(initialProfile.disabledPrivateReadServices ?? []) ||
    JSON.stringify(skills) !== JSON.stringify(initialProfile.skills ?? []) ||
    JSON.stringify(workspaceFolderPaths) !==
      JSON.stringify(initialProfile.workspaceFolderPaths ?? null) ||
    JSON.stringify(backupModels) !==
      JSON.stringify(initialProfile.backupModels ?? { automatic: false, order: [] }) ||
    modelChanged ||
    runtimeMode !== null;
  const leave = async () => {
    if (busy) return false;
    if (
      dirty &&
      !(await (requestConfirmDialog(gt("Discard unsaved Yokai changes?"), {
        variant: "destructive",
      }) ?? Promise.resolve(false)))
    )
      return false;
    released.current = true;
    close();
    return true;
  };
  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- sidebar actions share this panel's current unsaved-draft guard
  useEffect(() => {
    closeGuard = leave;
    return () => {
      if (closeGuard === leave) closeGuard = null;
    };
  });
  useBlocker({
    shouldBlockFn: async () => {
      if (released.current) return false;
      if (busy) return true;
      if (!dirty) return false;
      return !(await (requestConfirmDialog(gt("Discard unsaved Yokai changes?"), {
        variant: "destructive",
      }) ?? Promise.resolve(false)));
    },
    enableBeforeUnload: () => (dirty || busy) && !released.current,
  });
  const save = async () => {
    if (conversationChanged || conversationSaveConflict) return;
    setBusy(true);
    setError(false);
    setConversationSaveConflict(false);
    const changes = {
      id: profile.id,
      ...(name.trim() === initialProfile.name ? {} : { name: name.trim() }),
      ...(role.trim() === initialProfile.role ? {} : { role: role.trim() }),
      ...(instructions === initialProfile.instructions ? {} : { instructions }),
      ...(systemPrompt === (initialProfile.systemPrompt ?? "") ? {} : { systemPrompt }),
      ...(chatColor === (initialProfile.chatColor ?? null) ? {} : { chatColor }),
      ...(memoryEnabled === (initialProfile.memoryEnabled !== false) ? {} : { memoryEnabled }),
      ...(browserAccess === (initialProfile.browserAccess !== false) ? {} : { browserAccess }),
      ...(deviceAccess === (initialProfile.deviceAccess !== false) ? {} : { deviceAccess }),
      ...(computerAccess === (initialProfile.computerAccess === true) ? {} : { computerAccess }),
      ...(libraryAccess === (initialProfile.libraryAccess ?? DEFAULT_LIBRARY_ACCESS)
        ? {}
        : { libraryAccess }),
      ...(JSON.stringify(disabledPrivateReadServices) ===
      JSON.stringify(initialProfile.disabledPrivateReadServices ?? [])
        ? {}
        : { disabledPrivateReadServices }),
      ...(JSON.stringify(skills) === JSON.stringify(initialProfile.skills ?? []) ? {} : { skills }),
      ...(JSON.stringify(workspaceFolderPaths) ===
      JSON.stringify(initialProfile.workspaceFolderPaths ?? null)
        ? {}
        : { workspaceFolderPaths }),
      ...(JSON.stringify(backupModels) ===
      JSON.stringify(initialProfile.backupModels ?? { automatic: false, order: [] })
        ? {}
        : { backupModels }),
      ...(runtimeMode === null ? {} : { runtimeMode }),
      ...(description === initialProfile.description ? {} : { description }),
      ...(modelChanged ? { modelSelection } : {}),
    };
    const result = await update({
      environmentId,
      input: {
        patch: {
          editYokai: capabilities?.yokaiPartialEdits ? changes : { ...profile, ...changes },
        },
      },
    });
    if (
      result._tag === "Success" &&
      result.value.yokais.find((item) => item.id === profile.id)?.threadId !==
        initialProfile.threadId
    ) {
      setBusy(false);
      setConversationSaveConflict(true);
      return;
    }
    if (result._tag === "Success") {
      const acknowledged = result.value.yokais.find((item) => item.id === profile.id);
      if (acknowledged) rememberYokaiSave(environmentId, sourceProfile, acknowledged);
    }
    if (
      result._tag === "Success" &&
      result.value.yokais.some((item) => item.id === profile.id) &&
      modelChanged &&
      modelSelection &&
      threadRef
    ) {
      const threadResult = await updateThread({
        environmentId,
        input: {
          threadId: threadRef.threadId,
          modelSelection,
          ...(capabilities?.yokaiThreadSettingsGuard ? { expectedYokaiId: profile.id } : {}),
        },
      });
      if (threadResult._tag !== "Success") {
        setBusy(false);
        setError(true);
        return;
      }
      useComposerDraftStore
        .getState()
        .setModelSelection(threadRef, modelSelection, { explicit: true, replaceOptions: true });
    }
    if (
      result._tag === "Success" &&
      result.value.yokais.some((item) => item.id === profile.id) &&
      runtimeMode &&
      threadRef
    ) {
      const modeResult = await updateRuntimeMode({
        environmentId,
        input: {
          threadId: threadRef.threadId,
          runtimeMode,
          createdAt: new Date().toISOString(),
          ...(capabilities?.yokaiThreadSettingsGuard ? { expectedYokaiId: profile.id } : {}),
        },
      });
      if (modeResult._tag !== "Success") {
        setBusy(false);
        setError(true);
        return;
      }
      useComposerDraftStore.getState().setRuntimeMode(threadRef, runtimeMode);
    }
    setBusy(false);
    if (result._tag === "Success" && result.value.yokais.some((item) => item.id === profile.id))
      close();
    else setError(true);
  };
  return (
    <aside
      aria-label={gt("Edit Yokai")}
      className="relative z-[60] flex h-full w-80 shrink-0 flex-col border-l border-border bg-background max-md:fixed max-md:inset-y-0 max-md:right-0 max-md:w-[min(24rem,100vw)] max-md:shadow-2xl"
    >
      <div className="flex h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between border-b border-border px-4 wco:pr-(--workspace-native-controls-inset)">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <SettingsIcon className="size-4" />
          <T>Edit Yokai</T>
        </div>
        <Button variant="ghost" size="icon" aria-label={gt("Close")} onClick={() => void leave()}>
          <XIcon className="size-4" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {conflictingConversation ? (
          <div
            role="alert"
            className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm"
          >
            <p>
              <T>
                Another Yokai is linked to this conversation. Unlink one Yokai to resolve the
                conflict.
              </T>
            </p>
            <p className="text-xs text-muted-foreground">
              <T>
                The conversation, memories, and schedules will remain. This Yokai can start a new
                conversation.
              </T>
            </p>
            {capabilities?.yokaiConversationUnbind ? (
              <Button
                variant="outline"
                size="sm"
                disabled={!canEdit || busy}
                onClick={() => {
                  const threadId = profile.threadId;
                  if (!threadId) return;
                  void (async () => {
                    const confirmed = await (requestConfirmDialog(
                      gt("Unlink this Yokai from the shared conversation?"),
                    ) ?? Promise.resolve(false));
                    if (!confirmed) return;
                    setBusy(true);
                    const result = await update({
                      environmentId,
                      input: { patch: { unbindYokaiConversation: { id: profile.id, threadId } } },
                    });
                    setBusy(false);
                    if (
                      result._tag !== "Success" ||
                      result.value.yokais.some(
                        (item) => item.id === profile.id && item.threadId === threadId,
                      )
                    )
                      setError(true);
                  })();
                }}
              >
                <T>Unlink conversation</T>
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                <T>Update this environment to resolve the conflict.</T>
              </p>
            )}
          </div>
        ) : null}
        <div className="grid gap-2">
          <Label htmlFor="yokai-panel-name">
            <T>Name</T>
          </Label>
          <Input
            id="yokai-panel-name"
            value={name}
            disabled={!canEdit || busy}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="yokai-panel-role">
            <T>Role</T>
          </Label>
          <Input
            id="yokai-panel-role"
            value={role}
            disabled={!canEdit || busy}
            maxLength={160}
            onChange={(event) => setRole(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="yokai-panel-description">
            <T>Description</T>
          </Label>
          <Textarea
            id="yokai-panel-description"
            value={description}
            disabled={!canEdit || busy}
            maxLength={2000}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            <T>Brain</T>
          </h3>
          {settings && selectedModel ? (
            <div className="grid gap-2">
              <span className="text-sm font-medium">
                <T>Model</T>
              </span>
              <ProviderModelPicker
                environmentId={environmentId}
                activeInstanceId={selectedModel.instanceId}
                model={selectedModel.model}
                lockedProvider={null}
                instanceEntries={entries}
                modelOptionsByInstance={getCustomModelOptionsByInstance(
                  unifiedSettings,
                  providers,
                  selectedModel.instanceId,
                  selectedModel.model,
                )}
                isComposerOwned={false}
                triggerAriaLabel={gt("Model")}
                triggerClassName={`${SETTINGS_PICKER_TRIGGER_CLASSNAME} w-full`}
                disabled={!canEdit || (!!threadRef && !canOperate) || busy}
                onInstanceModelChange={(instanceId, model) => {
                  setModelSelection(createModelSelection(instanceId, model));
                  setModelChanged(true);
                }}
              />
            </div>
          ) : null}
          {capabilities?.yokaiBackupModels && settings && selectedModel ? (
            <details className="group overflow-hidden rounded-md border border-border bg-background text-sm">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                <span>
                  <T>Backup models</T>
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {backupModels.order.length}
                </span>
                <ChevronRightIcon className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
              </summary>
              <div className="space-y-3 border-t border-border p-3">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="yokai-backup-automatic">
                    <T>Switch automatically on usage limits</T>
                  </Label>
                  <Switch
                    id="yokai-backup-automatic"
                    checked={backupModels.automatic}
                    disabled={!canEdit || busy}
                    onCheckedChange={(automatic) => setBackupModels({ ...backupModels, automatic })}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  <T>Try these models in order when the current model reaches its usage limit.</T>
                </p>
                {backupModels.order.map((model, index) => (
                  <div
                    key={`${model.instanceId}:${model.model}`}
                    className="flex items-center gap-1 rounded-md border border-border px-2 py-1"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {model.model}{" "}
                      <span className="text-xs text-muted-foreground">
                        {entries.find((entry) => entry.instanceId === model.instanceId)
                          ?.displayName ?? model.instanceId}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={gt("Move backup model up")}
                      disabled={!canEdit || busy || index === 0}
                      onClick={() =>
                        setBackupModels((current) => {
                          const order = [...current.order];
                          [order[index - 1], order[index]] = [order[index]!, order[index - 1]!];
                          return { ...current, order };
                        })
                      }
                    >
                      <ArrowUpIcon className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={gt("Move backup model down")}
                      disabled={!canEdit || busy || index === backupModels.order.length - 1}
                      onClick={() =>
                        setBackupModels((current) => {
                          const order = [...current.order];
                          [order[index], order[index + 1]] = [order[index + 1]!, order[index]!];
                          return { ...current, order };
                        })
                      }
                    >
                      <ArrowDownIcon className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={gt("Remove backup model")}
                      disabled={!canEdit || busy}
                      onClick={() =>
                        setBackupModels((current) => ({
                          ...current,
                          order: current.order.filter((_, i) => i !== index),
                        }))
                      }
                    >
                      <XIcon className="size-4" />
                    </Button>
                  </div>
                ))}
                <ProviderModelPicker
                  environmentId={environmentId}
                  activeInstanceId={selectedModel.instanceId}
                  model={selectedModel.model}
                  lockedProvider={null}
                  instanceEntries={entries}
                  modelOptionsByInstance={getCustomModelOptionsByInstance(
                    unifiedSettings,
                    providers,
                    selectedModel.instanceId,
                    selectedModel.model,
                  )}
                  isComposerOwned={false}
                  triggerLabel={gt("Add backup model")}
                  triggerAriaLabel={gt("Add backup model")}
                  triggerClassName={`${SETTINGS_PICKER_TRIGGER_CLASSNAME} w-full`}
                  disabled={!canEdit || busy || backupModels.order.length >= 10}
                  onInstanceModelChange={(instanceId, model) =>
                    setBackupModels((current) =>
                      current.order.some(
                        (item) => item.instanceId === instanceId && item.model === model,
                      )
                        ? current
                        : {
                            ...current,
                            order: [...current.order, createModelSelection(instanceId, model)],
                          },
                    )
                  }
                />
              </div>
            </details>
          ) : null}
          {capabilities?.yokaiChatColor ? (
            <YokaiColorPicker
              value={chatColor}
              disabled={!canEdit || busy}
              onChange={setChatColor}
            />
          ) : null}
        </section>
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            <T>Knows</T>
          </h3>
          <div className="overflow-hidden rounded-md border border-border bg-background">
            <details className="group border-b border-border text-sm">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                <T>System prompt</T>
                <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
              </summary>
              <div className="border-t border-border p-3">
                <Label htmlFor="yokai-system-prompt" className="sr-only">
                  <T>System prompt</T>
                </Label>
                <Textarea
                  id="yokai-system-prompt"
                  value={systemPrompt}
                  maxLength={8000}
                  rows={6}
                  disabled={!canEdit || busy}
                  onChange={(event) => setSystemPrompt(event.target.value)}
                />
                {skillProvider &&
                !["claudeAgent", "opencode", "pi"].includes(skillProvider.driver) ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    <T>This provider receives the prompt as conversation context.</T>
                  </p>
                ) : null}
              </div>
            </details>
            <details className="group border-b border-border text-sm">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                <T>Instructions</T>
                <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
              </summary>
              <div className="border-t border-border p-3">
                <Label htmlFor="yokai-panel-instructions" className="sr-only">
                  <T>Instructions</T>
                </Label>
                <Textarea
                  id="yokai-panel-instructions"
                  value={instructions}
                  maxLength={2000}
                  rows={5}
                  disabled={!canEdit || busy}
                  onChange={(event) => setInstructions(event.target.value)}
                />
              </div>
            </details>
            {supportsMemories ? (
              <YokaiMemories
                environmentId={environmentId}
                yokaiId={profile.id}
                memoryEnabled={memoryEnabled}
                onMemoryEnabledChange={setMemoryEnabled}
                draftDirty={memoryDraftDirty}
                onDraftDirtyChange={setMemoryDraftDirty}
                canToggle={capabilities?.yokaiMemoryToggle === true && canEdit && !busy}
                supportsToggle={capabilities?.yokaiMemoryToggle === true}
              />
            ) : null}
            <details
              className="group border-b border-border text-sm"
              onToggle={(event) => {
                if (event.currentTarget.open) skillRefresh.refresh();
              }}
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                <PuzzleIcon className="size-4 shrink-0 text-muted-foreground" />
                <T>Skills</T>
                <span className="ml-auto text-muted-foreground">{skills.length}</span>
                <ChevronRightIcon className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
              </summary>
              <div className="space-y-2 border-t border-border p-3">
                <div className="flex items-center gap-2">
                  <Input
                    type="search"
                    aria-label={gt("Search skills")}
                    placeholder={gt("Search skills")}
                    value={skillSearch}
                    onChange={(event) => setSkillSearch(event.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={
                      !canRefreshSkills ||
                      !selectedModel ||
                      !skillCwd ||
                      skillRefresh.scanning ||
                      refreshingSkills
                    }
                    onClick={() => {
                      if (!selectedModel || !skillCwd) return;
                      setRefreshingSkills(true);
                      setSkillRefreshFailed(false);
                      void refreshProviders({
                        environmentId,
                        input: { instanceId: selectedModel.instanceId, cwd: skillCwd, fresh: true },
                      }).then((result) => {
                        setRefreshingSkills(false);
                        setSkillRefreshFailed(result._tag === "Failure");
                      });
                    }}
                  >
                    <T>Refresh</T>
                  </Button>
                </div>
                {skillRefreshFailed ? (
                  <p role="alert" className="text-destructive">
                    <T>Could not refresh skills. Try again.</T>
                  </p>
                ) : null}
                {skillRefresh.scanning ? (
                  <p className="text-muted-foreground">
                    <T>Loading skills…</T>
                  </p>
                ) : null}
                {visibleSkills.map((skill) => (
                  <label
                    key={skill.path}
                    className="flex items-start gap-2 rounded-md p-1 hover:bg-muted"
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      disabled={
                        !canEdit ||
                        busy ||
                        (skills.length >= 50 && !skills.some((item) => item.path === skill.path))
                      }
                      checked={skills.some((item) => item.path === skill.path)}
                      onChange={(event) =>
                        setSkills(
                          event.target.checked
                            ? [
                                ...skills,
                                {
                                  name: skill.name,
                                  path: skill.path,
                                  description: (
                                    skill.shortDescription ??
                                    skill.description ??
                                    ""
                                  ).slice(0, 1000),
                                },
                              ]
                            : skills.filter((item) => item.path !== skill.path),
                        )
                      }
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">{skill.displayName ?? skill.name}</span>
                      {skill.shortDescription || skill.description ? (
                        <span className="block text-xs text-muted-foreground">
                          {skill.shortDescription ?? skill.description}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))}
                {visibleUnavailableSkills.map((skill) => (
                  <label
                    key={skill.path}
                    className="flex items-start gap-2 rounded-md p-1 text-muted-foreground"
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked
                      disabled={!canEdit || busy}
                      onChange={() => setSkills(skills.filter((item) => item.path !== skill.path))}
                    />
                    <span>{skill.name}</span>
                  </label>
                ))}
                {!skillRefresh.scanning && availableSkills.length === 0 && skills.length === 0 ? (
                  <p className="text-muted-foreground">
                    <T>No skills found for this provider.</T>
                  </p>
                ) : null}
                {!skillRefresh.scanning &&
                skillQuery &&
                visibleSkills.length === 0 &&
                visibleUnavailableSkills.length === 0 &&
                (availableSkills.length > 0 || unavailableSkills.length > 0) ? (
                  <p className="text-muted-foreground">
                    <T>No results found.</T>
                  </p>
                ) : null}
              </div>
            </details>
            {capabilities?.yokaiFiles === true ? (
              <YokaiFiles
                environmentId={environmentId}
                yokaiId={profile.id}
                threadId={profile.threadId}
                onOpenWorkspace={
                  threadRef && project
                    ? () =>
                        void leave().then((allowed) => {
                          if (!allowed) return;
                          useRightPanelStore.getState().open(threadRef, "files");
                          void navigate({
                            to: "/$environmentId/$threadId",
                            params: { environmentId, threadId: threadRef.threadId },
                          });
                        })
                    : undefined
                }
                onPreview={
                  threadRef
                    ? (attachment: ChatFileAttachment) =>
                        void leave().then((allowed) => {
                          if (!allowed) return;
                          useRightPanelStore.getState().openAttachment(threadRef, attachment);
                          void navigate({
                            to: "/$environmentId/$threadId",
                            params: { environmentId, threadId: threadRef.threadId },
                          });
                        })
                    : undefined
                }
              />
            ) : null}
            {capabilities?.yokaiTables && settings ? (
              <YokaiTables
                environmentId={environmentId}
                yokaiId={profile.id}
                profiles={settings.yokais}
                canDeleteTables={capabilities.yokaiTablesDelete === true}
              />
            ) : null}
          </div>
        </section>
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            <T>Does</T>
          </h3>
          {capabilities?.yokaiPrivateReadPolicy ? (
            <details className="group rounded-lg border border-border text-sm">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                <BlocksIcon className="size-4 shrink-0 text-muted-foreground" />
                <T>Private account reads</T>
                <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
              </summary>
              <div className="space-y-3 border-t border-border p-3">
                <p className="text-xs text-muted-foreground">
                  <T>
                    Control Hyakki’s private account-list and Gmail cards for this Yokai. Apps
                    configured directly in a provider have their own settings.
                  </T>
                </p>
                {(
                  Object.entries(VAULT_SERVICE_LABELS) as Array<[VaultCredentialService, string]>
                ).map(([service, label]) => (
                  <label key={service} className="flex items-center justify-between gap-3">
                    <span>{label}</span>
                    <Switch
                      checked={!disabledPrivateReadServices.includes(service)}
                      disabled={!canEdit || busy}
                      onCheckedChange={(allowed) =>
                        setDisabledPrivateReadServices((current) =>
                          allowed
                            ? current.filter((item) => item !== service)
                            : [...current, service],
                        )
                      }
                      aria-label={label}
                    />
                  </label>
                ))}
              </div>
            </details>
          ) : null}
          {profile.threadId ? (
            <>
              {capabilities?.yokaiComputer ? (
                <YokaiComputer
                  key={`${profile.id}:${profile.threadId}`}
                  environmentId={environmentId}
                  yokaiId={profile.id}
                  yokaiName={profile.name}
                  threadId={profile.threadId}
                  enabled={profile.computerAccess === true}
                  browserEnabled={profile.browserAccess !== false}
                  canOperate={canOperate}
                />
              ) : null}
              <YokaiRoutines
                environmentId={environmentId}
                threadId={profile.threadId}
                projectId={profile.projectId}
                canSchedule={canSchedule}
                leave={leave}
              />
              {capabilities?.yokaiUsage ? (
                <YokaiUsage
                  environmentId={environmentId}
                  yokaiId={profile.id}
                  threadId={profile.threadId}
                />
              ) : null}
              {settings?.workflowsEnabled ? (
                <YokaiWorkflows
                  environmentId={environmentId}
                  threadId={profile.threadId}
                  leave={leave}
                  canFindRuns={capabilities?.yokaiWorkflowRuns === true}
                />
              ) : null}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              <T>Start a conversation to create a routine.</T>
            </p>
          )}
        </section>
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            <T>Rules</T>
          </h3>
          <div className="grid gap-2">
            <Label htmlFor="yokai-permissions">
              <T>Permissions</T>
            </Label>
            <select
              id="yokai-permissions"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={effectiveRuntimeMode}
              disabled={!canEdit || (!!threadRef && !canOperate) || busy}
              onChange={(event) => setRuntimeMode(event.target.value as RuntimeMode)}
            >
              {modeOptions.map((option) => (
                <option
                  key={option.mode}
                  value={option.mode}
                  disabled={option.disabledReason !== undefined}
                >
                  {option.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              {selectedModeDenied ?? m(runtimeModeConfig[effectiveRuntimeMode].description)}
            </p>
          </div>
          <div className="grid gap-2">
            <span className="text-sm font-medium">
              <T>Project</T>
            </span>
            <div className="rounded-md border border-border px-3 py-2 text-sm">
              {project?.title ?? profile.projectId}
            </div>
          </div>
          {capabilities?.yokaiWorkspaceFolders ? (
            <div className="space-y-3 rounded-md border border-border p-3">
              <span className="text-sm font-medium">
                <T>Additional project folders</T>
              </span>
              <p className="text-xs text-muted-foreground">
                <T>
                  Choose which tracked folders Hyakki passes to this Yokai. The project folder
                  remains available; full-access sessions are not restricted by this selection.
                  Start a new agent session for changes to take effect.
                </T>
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="yokai-folders"
                  checked={workspaceFolderPaths === null}
                  disabled={!canEdit || busy}
                  onChange={() => setWorkspaceFolderPaths(null)}
                />{" "}
                <T>All tracked folders</T>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="yokai-folders"
                  checked={workspaceFolderPaths !== null}
                  disabled={!canEdit || busy || !project}
                  onChange={() =>
                    setWorkspaceFolderPaths(
                      (project?.trackedFolders ?? []).map((folder) => folder.path),
                    )
                  }
                />{" "}
                <T>Choose folders</T>
              </label>
              {workspaceFolderPaths !== null ? (
                <div className="space-y-2 pl-5">
                  {(project?.trackedFolders ?? []).map((folder) => (
                    <label key={folder.path} className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={workspaceFolderPaths.includes(folder.path)}
                        disabled={!canEdit || busy}
                        onChange={(event) =>
                          setWorkspaceFolderPaths((current) =>
                            event.target.checked
                              ? [...(current ?? []), folder.path]
                              : (current ?? []).filter((path) => path !== folder.path),
                          )
                        }
                      />
                      <span className="min-w-0">
                        <span className="block truncate">{folder.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {folder.path}
                        </span>
                      </span>
                    </label>
                  ))}
                  {project
                    ? workspaceFolderPaths
                        .filter(
                          (path) =>
                            !(project.trackedFolders ?? []).some((folder) => folder.path === path),
                        )
                        .map((path) => (
                          <div
                            key={path}
                            className="space-y-1 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground"
                          >
                            <p>
                              <T>
                                This folder is no longer tracked and will not be passed to the
                                agent.
                              </T>
                            </p>
                            <p className="break-all">{path}</p>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!canEdit || busy}
                              onClick={() =>
                                setWorkspaceFolderPaths((current) =>
                                  (current ?? []).filter((item) => item !== path),
                                )
                              }
                            >
                              <T>Remove from selection</T>
                            </Button>
                          </div>
                        ))
                    : null}
                  {(project?.trackedFolders ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      <T>No additional folders are tracked in this project.</T>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="space-y-1 rounded-md border border-border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="yokai-library-access">
                <T>Library access</T>
              </Label>
              <LibraryAccessSelect
                id="yokai-library-access"
                value={libraryAccess}
                disabled={!canEdit || busy}
                onValueChange={setLibraryAccess}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              <T>Which library files and rules this Yokai can read and cite.</T>
            </p>
          </div>
          {capabilities?.yokaiToolAccess ? (
            <div className="space-y-3 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="yokai-browser-access">
                  <T>Browser access</T>
                </Label>
                <Switch
                  id="yokai-browser-access"
                  checked={browserAccess}
                  disabled={!canEdit || busy}
                  onCheckedChange={setBrowserAccess}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="yokai-device-access">
                  <T>Device access</T>
                </Label>
                <Switch
                  id="yokai-device-access"
                  checked={deviceAccess}
                  disabled={!canEdit || busy}
                  onCheckedChange={setDeviceAccess}
                />
              </div>
              {capabilities.yokaiComputer ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="yokai-computer-access">
                      <T>Computer access</T>
                    </Label>
                    <Switch
                      id="yokai-computer-access"
                      checked={computerAccess}
                      disabled={!canEdit || busy}
                      onCheckedChange={setComputerAccess}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <T>
                      The computer runs on this environment and can access its files and network.
                    </T>
                  </p>
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">
                <T>
                  Environment and project limits still apply. Browser and device access changes take
                  effect in a new agent session. Computer access can be revoked immediately.
                </T>
              </p>
            </div>
          ) : null}
        </section>
      </div>
      <div className="shrink-0 space-y-2 border-t border-border bg-background p-4">
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            <T>Could not save changes. Try again.</T>
          </p>
        ) : null}
        {conversationChanged || conversationSaveConflict ? (
          <p role="alert" className="text-sm text-destructive">
            <T>This Yokai changed on another device. Reopen it to see its conversation.</T>
          </p>
        ) : null}
        {removeError ? (
          <p role="alert" className="text-sm text-destructive">
            <T>Could not remove this Yokai. Try again.</T>
          </p>
        ) : null}
        {memoryDraftDirty ? (
          <p className="text-xs text-muted-foreground">
            <T>Save or cancel the memory edit before saving Yokai settings.</T>
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost-destructive"
            disabled={!canEdit || busy}
            onClick={() => {
              void (async () => {
                const confirmed = await (requestConfirmDialog(
                  gt(
                    "Remove this Yokai? Its saved memories will be deleted. Its conversation and schedules will remain active.",
                  ),
                  { variant: "destructive" },
                ) ?? Promise.resolve(false));
                if (!confirmed) return;
                setRemoveError(false);
                setBusy(true);
                const result = await update({
                  environmentId,
                  input: { patch: { removeYokai: profile.id } },
                });
                setBusy(false);
                if (result._tag === "Success") {
                  released.current = true;
                  close();
                } else setRemoveError(true);
              })();
            }}
          >
            <T>Remove Yokai</T>
          </Button>
          <Button
            disabled={
              !canEdit ||
              busy ||
              conversationChanged ||
              conversationSaveConflict ||
              memoryDraftDirty ||
              !name.trim() ||
              (runtimeMode !== null && selectedModeDenied !== undefined)
            }
            onClick={() => void save()}
          >
            <T>Save Yokai</T>
          </Button>
        </div>
      </div>
    </aside>
  );
}

function YokaiWorkflows({
  environmentId,
  threadId,
  leave,
  canFindRuns,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  leave: () => Promise<boolean>;
  canFindRuns: boolean;
}) {
  const navigate = useNavigate();
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const canRead = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const runs = useEnvironmentQuery(
    expanded && canFindRuns && canRead
      ? serverEnvironment.workflowRunsAbout({ environmentId, input: { subject: "", threadId } })
      : null,
  );
  const nodes = runs.data
    ? [...allWorkflowRunNodes(groupWorkflowRuns([], runs.data.runs, runs.data.questions))].sort(
        (a, b) => b.run.startedAt.localeCompare(a.run.startedAt),
      )
    : [];
  return (
    <details
      className="group rounded-md border border-border bg-background text-sm"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <WorkflowIcon className="size-4 shrink-0 text-muted-foreground" />
        <T>Workflows</T>
        <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-2 border-t border-border p-3">
        {canFindRuns && canRead ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                <T>Workflow runs</T>
              </p>
              <Button variant="ghost" size="sm" disabled={runs.isPending} onClick={runs.refresh}>
                <T>Refresh</T>
              </Button>
            </div>
            {runs.isPending ? (
              <p className="text-xs text-muted-foreground">
                <T>Loading…</T>
              </p>
            ) : null}
            {runs.error ? (
              <p role="alert" className="text-xs text-destructive">
                {runs.error}
              </p>
            ) : null}
            {runs.data && runs.data.runs.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                <T>No workflow runs yet</T>
              </p>
            ) : null}
            {nodes.slice(0, 10).map((node) => (
              <button
                key={node.run.runId}
                type="button"
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-muted"
                onClick={() =>
                  void leave().then((allowed) => {
                    if (allowed)
                      void navigate({
                        to: "/workflows",
                        search: { env: environmentId, run: node.run.runId },
                      });
                  })
                }
              >
                <span className="min-w-0">
                  <span className="block truncate">{node.run.title || node.run.workflow}</span>
                  <time
                    dateTime={node.run.startedAt}
                    className="mt-0.5 block text-muted-foreground"
                  >
                    {formatDateTimeTimestamp(node.run.startedAt, timestampFormat)}
                  </time>
                </span>
                <WorkflowStateWord node={node} />
              </button>
            ))}
          </div>
        ) : null}
        <p className="text-xs text-muted-foreground">
          <T>Use this conversation as an agent step in a workflow on this environment.</T>
        </p>
        <Button
          className="w-full"
          variant="outline"
          size="sm"
          onClick={() => {
            void navigator.clipboard
              .writeText(`thread: { threadId: ${JSON.stringify(threadId)} }`)
              .then(
                () => {
                  setCopied(true);
                  setError(false);
                },
                () => {
                  setCopied(false);
                  setError(true);
                },
              );
          }}
        >
          {copied ? <T>Copied</T> : <T>Copy workflow reference</T>}
        </Button>
        <Button
          className="w-full"
          variant="ghost"
          size="sm"
          onClick={() =>
            void leave().then((allowed) => {
              if (allowed)
                void navigate({
                  to: "/workflows",
                  search: { env: environmentId, builder: true, yokai: threadId },
                });
            })
          }
        >
          {gt("New workflow")}
        </Button>
        <Button
          className="w-full"
          variant="ghost"
          size="sm"
          onClick={() =>
            void leave().then((allowed) => {
              if (allowed) void navigate({ to: "/workflows", search: { env: environmentId } });
            })
          }
        >
          <T>Workflows</T>
        </Button>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            <T>Could not copy the workflow reference.</T>
          </p>
        ) : null}
      </div>
    </details>
  );
}

function YokaiUsage({
  environmentId,
  yokaiId,
  threadId,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  threadId: ThreadId;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="group rounded-lg border border-border text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <GaugeIcon className="size-4 shrink-0 text-muted-foreground" />
        <T>Usage</T>
        <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      {open ? (
        <YokaiUsageContent environmentId={environmentId} yokaiId={yokaiId} threadId={threadId} />
      ) : null}
    </details>
  );
}

function YokaiUsageContent({
  environmentId,
  yokaiId,
  threadId,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  threadId: ThreadId;
}) {
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiUsage({ environmentId, input: { yokaiId, threadId } }),
  );
  const usage = query.data;
  return (
    <div className="space-y-2 border-t border-border p-3 text-muted-foreground">
      {query.isPending && !usage ? (
        <p>
          <T>Loading usage…</T>
        </p>
      ) : null}
      {query.error ? (
        <div role="alert">
          <p>{query.error}</p>
          <Button size="sm" variant="outline" onClick={query.refresh}>
            <T>Retry</T>
          </Button>
        </div>
      ) : null}
      {usage && usage.measuredTurns === 0 ? (
        <p>
          <T>No recorded usage yet.</T>
        </p>
      ) : null}
      {usage && usage.measuredTurns > 0 ? (
        <>
          <div className="flex justify-between gap-3">
            <span>
              <T>Input tokens</T>
            </span>
            <span>
              {usage.inputTokens === null ? <T>Unavailable</T> : usage.inputTokens.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span>
              <T>Output tokens</T>
            </span>
            <span>
              {usage.outputTokens === null ? (
                <T>Unavailable</T>
              ) : (
                usage.outputTokens.toLocaleString()
              )}
            </span>
          </div>
          <p className="text-xs">
            <T>Recorded for this conversation’s main agent.</T>
          </p>
        </>
      ) : null}
      {usage && usage.incompleteTurns > 0 ? (
        <p className="text-xs">
          <T>Some turns did not report complete usage; totals may be lower than actual usage.</T>
        </p>
      ) : null}
      {usage && usage.turnsWithSubagents > 0 ? (
        <p className="text-xs">
          <T>Subagent usage is not included.</T>
        </p>
      ) : null}
    </div>
  );
}

function YokaiRoutines({
  environmentId,
  threadId,
  projectId,
  canSchedule,
  leave,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  projectId: ProjectId;
  canSchedule: boolean;
  leave: () => Promise<boolean>;
}) {
  const navigate = useNavigate();
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const canRead = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const query = useEnvironmentQuery(
    canRead ? serverEnvironment.scheduledTasksLive({ environmentId, input: {} }) : null,
  );
  const routines = query.data ? routinesForYokai(query.data.tasks, threadId, projectId) : undefined;
  return (
    <details className="group rounded-md border border-border bg-background text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <CalendarClockIcon className="size-4 shrink-0 text-muted-foreground" />
        <T>Routines</T>
        <span className="ml-auto text-muted-foreground">{routines?.length}</span>
        <ChevronRightIcon className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-2 border-t border-border p-3">
        {query.error ? (
          <p role="alert" className="text-xs text-destructive">
            {query.error}
          </p>
        ) : null}
        {query.isPending && !query.data ? (
          <p className="text-xs text-muted-foreground">
            <T>Loading routines…</T>
          </p>
        ) : null}
        {routines?.map((task) => (
          <button
            key={task.id}
            type="button"
            className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-muted"
            onClick={() =>
              void leave().then((allowed) => {
                if (allowed)
                  void navigate({
                    to: "/settings/scheduled-tasks",
                    search: { environmentId, taskId: task.id },
                  });
              })
            }
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate">{task.title}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                {task.blockedByPolicy !== undefined
                  ? task.blockedByPolicy
                  : !task.enabled
                    ? gt("Paused")
                    : task.schedule.type === "webhook"
                      ? gt("Listening")
                      : task.nextRunAt
                        ? gt("Next run {time}", {
                            time: formatDateTimeTimestamp(task.nextRunAt, timestampFormat),
                          })
                        : gt("Not scheduled")}
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ))}
        {query.isSuccess && routines?.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            <T>No routines yet.</T>
          </p>
        ) : null}
        <Button
          className="w-full"
          variant="outline"
          size="sm"
          disabled={!canSchedule}
          onClick={() =>
            void leave().then((allowed) => {
              if (allowed)
                void navigate({
                  to: "/settings/scheduled-tasks",
                  search: {
                    environmentId,
                    yokaiConversationId: threadId,
                    yokaiProjectId: projectId,
                  },
                });
            })
          }
        >
          <T>Create routine</T>
        </Button>
      </div>
    </details>
  );
}

function YokaiMemories({
  environmentId,
  yokaiId,
  memoryEnabled,
  onMemoryEnabledChange,
  draftDirty,
  onDraftDirtyChange,
  canToggle,
  supportsToggle,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  memoryEnabled: boolean;
  onMemoryEnabledChange: (enabled: boolean) => void;
  draftDirty: boolean;
  onDraftDirtyChange: (dirty: boolean) => void;
  canToggle: boolean;
  supportsToggle: boolean;
}) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiMemories({ environmentId, input: { yokaiId } }),
  );
  const put = useAtomCommand(serverEnvironment.putYokaiMemory);
  const remove = useAtomCommand(serverEnvironment.removeYokaiMemory);
  const canEdit = useAtomValue(serverEnvironment.putYokaiMemory.permissionAtom(environmentId));
  const canRemove = useAtomValue(serverEnvironment.removeYokaiMemory.permissionAtom(environmentId));
  const [content, setContent] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editingOriginal, setEditingOriginal] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"save" | "delete" | null>(null);
  const save = async () => {
    setBusy(true);
    setFailed(null);
    const result = await put({
      environmentId,
      input: { yokaiId, id: editing ?? randomUUID(), content: content.trim() },
    });
    setBusy(false);
    if (result._tag === "Success") {
      setContent("");
      setEditing(null);
      setEditingOriginal("");
      onDraftDirtyChange(false);
      setFailed(null);
      query.refresh();
    } else setFailed("save");
  };
  const forget = async (id: string) => {
    setBusy(true);
    setFailed(null);
    const result = await remove({ environmentId, input: { yokaiId, id } });
    setBusy(false);
    if (result._tag === "Success") {
      if (editing === id) {
        setEditing(null);
        setContent("");
        setEditingOriginal("");
        onDraftDirtyChange(false);
      }
      setFailed(null);
      query.refresh();
    } else setFailed("delete");
  };
  return (
    <details
      className="group border-b border-border text-sm"
      onToggle={(event) => {
        if (event.currentTarget.open) query.refresh();
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <BookOpenIcon className="size-4 shrink-0 text-muted-foreground" />
        <T>Memories</T>
        <span className="ml-auto text-muted-foreground">{query.data?.length}</span>
        <ChevronRightIcon className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-3 border-t border-border p-3">
        {supportsToggle ? (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="yokai-memory-enabled">
              <T>Memory</T>
            </Label>
            <Switch
              id="yokai-memory-enabled"
              checked={memoryEnabled}
              disabled={!canToggle}
              onCheckedChange={onMemoryEnabledChange}
            />
          </div>
        ) : null}
        {supportsToggle && !memoryEnabled ? (
          <p className="text-xs text-muted-foreground">
            <T>When off, this Yokai cannot use or change memories. Saved memories remain here.</T>
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            disabled={query.isPending || busy}
            onClick={query.refresh}
          >
            <T>Refresh</T>
          </Button>
        </div>
        {query.error ? (
          <p role="alert" className="text-destructive">
            {query.error}
          </p>
        ) : null}
        {query.isSuccess && query.data?.length === 0 ? (
          <p className="text-muted-foreground">
            <T>No memories yet.</T>
          </p>
        ) : null}
        {query.data?.map((memory) => (
          <div key={memory.id} className="rounded-md bg-muted p-2">
            <p className="whitespace-pre-wrap break-words">{memory.content}</p>
            {canEdit || canRemove ? (
              <div className="mt-2 flex gap-2">
                {canEdit ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || draftDirty}
                    onClick={() => {
                      setEditing(memory.id);
                      setContent(memory.content);
                      setEditingOriginal(memory.content);
                      onDraftDirtyChange(false);
                    }}
                  >
                    <T>Edit</T>
                  </Button>
                ) : null}
                {canRemove ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      void (async () => {
                        const confirmed = await (requestConfirmDialog(gt("Delete this memory?"), {
                          variant: "destructive",
                        }) ?? Promise.resolve(false));
                        if (confirmed) await forget(memory.id);
                      })();
                    }}
                  >
                    <T>Delete</T>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
        {canEdit ? (
          <div className="space-y-2">
            <Textarea
              aria-label={gt("Memory")}
              value={content}
              maxLength={1000}
              rows={3}
              onChange={(event) => {
                const value = event.target.value;
                setContent(value);
                onDraftDirtyChange(value !== (editing === null ? "" : editingOriginal));
              }}
            />
            <div className="flex gap-2">
              <Button size="sm" disabled={busy || !content.trim()} onClick={() => void save()}>
                {editing ? <T>Save</T> : <T>Add memory</T>}
              </Button>
              {editing || content ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(null);
                    setContent("");
                    setEditingOriginal("");
                    onDraftDirtyChange(false);
                  }}
                >
                  <T>Cancel</T>
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        {failed ? (
          <p role="alert" className="text-destructive">
            {failed === "delete" ? (
              <T>Could not delete memory. Try again.</T>
            ) : (
              <T>Could not save changes. Try again.</T>
            )}
          </p>
        ) : null}
      </div>
    </details>
  );
}
