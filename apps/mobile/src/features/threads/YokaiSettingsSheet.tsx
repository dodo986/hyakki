import { useAtomMount, useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@hyakki/client-runtime/environment";
import { resolveProviderSkillsForCwd } from "@hyakki/client-runtime/providerSkills";
import { rememberYokaiSave, resolveYokaiProfile } from "@hyakki/client-runtime/state/server";
import { resolveProjectSettings } from "@hyakki/shared/projectSettings";
import { useNavigation, usePreventRemove, type StaticScreenProps } from "@react-navigation/native";
import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  DEFAULT_RUNTIME_MODE,
  VAULT_SERVICE_LABELS,
  type VaultCredentialService,
  type EnvironmentId,
  type ModelSelection,
  type ManagedPolicySummary,
  type RuntimeMode,
  type YokaiProfile,
} from "@hyakki/contracts";
import { useGT, useMessages } from "gt-react-native";
import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { ThemedSwitch } from "../../components/ui/ThemedSwitch";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { useProjects, useQuietThreadShell } from "../../state/entities";
import { providerWorkspaceSnapshotRefresh } from "../../state/provider-workspace-snapshot-refresh";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { uuidv4 } from "../../lib/uuid";
import {
  buildModelOptions,
  groupByProvider,
  resolveDefaultableModelSelection,
  resolveNewTaskModelSelection,
  withStoredThreadModelOptions,
  type ModelOption,
} from "../../lib/modelOptions";
import { withRememberedModelOptions } from "../../state/use-model-option-memory";
import { resolveProviderOptionDescriptors } from "../../lib/providerOptions";
import { scopedThreadKey } from "../../lib/scopedEntities";
import {
  releaseComposerDraftModelSelection,
  updateComposerDraftSettings,
} from "../../state/use-composer-drafts";
import { yokaiSettingsPatch } from "./yokai-settings.logic";
import { YokaiTables } from "./YokaiTables";
import { YokaiFiles } from "./YokaiFiles";
import { YokaiRoutines } from "./YokaiRoutines";
import { YokaiWorkflows } from "./YokaiWorkflows";
import { YokaiUsage } from "./YokaiUsage";
import { ThreadSettingsPickerScreen } from "./ThreadSettingsSheet";
import {
  runtimeModeChoicesForSupportedModes,
  withManagedRuntimeModeLimits,
  withProviderRuntimeModeLimits,
} from "./thread-settings-options";

export type YokaiSettingsTarget = {
  readonly environmentId: EnvironmentId;
  readonly yokaiId: string;
};

export function YokaiSettingsSheet({ route }: StaticScreenProps<YokaiSettingsTarget>) {
  const gt = useGT();
  const navigation = useNavigation();
  const config = useAtomValue(environmentServerConfigsAtom).get(route.params.environmentId);
  const sourceProfile = config?.settings.yokais.find((item) => item.id === route.params.yokaiId);
  const profile = sourceProfile
    ? resolveYokaiProfile(route.params.environmentId, sourceProfile)
    : undefined;
  const projects = useProjects();
  const project = projects.find(
    (item) => item.environmentId === route.params.environmentId && item.id === profile?.projectId,
  );
  const shell = useQuietThreadShell(
    profile?.threadId ? scopeThreadRef(route.params.environmentId, profile.threadId) : null,
  );
  const cwd = shell?.worktreePath ?? project?.workspaceRoot ?? null;
  const configuredModel =
    shell?.modelSelection ??
    profile?.modelSelection ??
    (config && project
      ? resolveProjectSettings(config.settings, project.id, project).settings.defaultModelSelection
      : null);
  const model =
    config && project
      ? resolveNewTaskModelSelection({
          draftSelection: resolveDefaultableModelSelection(config, configuredModel, project.id),
          projectDefaultSelection: null,
          stickySelection: null,
          modelOptions: buildModelOptions(config, configuredModel, undefined, project.id),
        })
      : configuredModel;
  const provider = config?.providers.find((item) => item.instanceId === model?.instanceId);
  const availableSkills = provider
    ? resolveProviderSkillsForCwd(provider, cwd).filter(
        (skill) => skill.enabled && !skill.userInvocationOnly,
      )
    : [];
  return profile ? (
    <YokaiSettingsForm
      key={profile.id}
      profile={profile}
      sourceProfile={sourceProfile!}
      target={route.params}
      partialEdits={config?.environment.capabilities.yokaiPartialEdits === true}
      toolAccess={config?.environment.capabilities.yokaiToolAccess === true}
      privateReadPolicy={config?.environment.capabilities.yokaiPrivateReadPolicy === true}
      workflowRuns={
        config?.environment.capabilities.yokaiWorkflowRuns === true &&
        config.settings.workflowsEnabled === true
      }
      memoryToggle={config?.environment.capabilities.yokaiMemoryToggle === true}
      backupModelsEnabled={config?.environment.capabilities.yokaiBackupModels === true}
      workspaceFoldersEnabled={config?.environment.capabilities.yokaiWorkspaceFolders === true}
      trackedFolders={project?.trackedFolders ?? []}
      foldersReady={project !== undefined}
      unbindEnabled={config?.environment.capabilities.yokaiConversationUnbind === true}
      conflictingConversation={
        profile.threadId !== null &&
        (config?.settings.yokais.filter((item) => item.threadId === profile.threadId).length ?? 0) >
          1
      }
      memories={config?.environment.capabilities.yokaiMemories === true}
      tables={config?.environment.capabilities.yokaiTables === true}
      canDeleteTables={config?.environment.capabilities.yokaiTablesDelete === true}
      files={config?.environment.capabilities.yokaiFiles === true}
      usage={config?.environment.capabilities.yokaiUsage === true}
      threadSettingsGuard={config?.environment.capabilities.yokaiThreadSettingsGuard === true}
      availableSkills={availableSkills}
      modelSelection={model}
      modelReady={!profile.threadId || shell !== null}
      modelOptions={buildModelOptions(
        config,
        model,
        profile.threadId ? model?.instanceId : undefined,
        profile.projectId,
      )}
      backupModelOptions={buildModelOptions(config, model, undefined, profile.projectId)}
      managedPolicy={config?.managedPolicy}
      supportedRuntimeModes={provider?.supportedRuntimeModes}
      runtimeMode={
        shell?.runtimeMode ??
        profile.runtimeMode ??
        (config && project
          ? resolveProjectSettings(config.settings, project.id, project).settings.defaultRuntimeMode
          : DEFAULT_RUNTIME_MODE)
      }
      scan={
        cwd && model
          ? { environmentId: route.params.environmentId, instanceId: model.instanceId, cwd }
          : null
      }
    />
  ) : (
    <View className="flex-1 bg-sheet">
      <SheetHeader title={gt("Yokai settings")} onClose={() => navigation.goBack()} />
      <Text className="px-5 py-4 text-sm text-foreground-muted">
        {gt("This Yokai is unavailable.")}
      </Text>
    </View>
  );
}

function YokaiSettingsForm({
  profile,
  sourceProfile,
  target,
  partialEdits,
  toolAccess,
  privateReadPolicy,
  workflowRuns,
  memoryToggle,
  backupModelsEnabled,
  workspaceFoldersEnabled,
  trackedFolders,
  foldersReady,
  unbindEnabled,
  conflictingConversation,
  memories,
  tables,
  canDeleteTables,
  usage,
  threadSettingsGuard,
  files,
  availableSkills,
  modelSelection,
  modelReady,
  modelOptions,
  backupModelOptions,
  managedPolicy,
  supportedRuntimeModes,
  runtimeMode,
  scan,
}: {
  profile: YokaiProfile;
  sourceProfile: YokaiProfile;
  target: YokaiSettingsTarget;
  partialEdits: boolean;
  toolAccess: boolean;
  memoryToggle: boolean;
  backupModelsEnabled: boolean;
  workspaceFoldersEnabled: boolean;
  trackedFolders: ReadonlyArray<{ readonly path: string; readonly name: string }>;
  foldersReady: boolean;
  unbindEnabled: boolean;
  conflictingConversation: boolean;
  memories: boolean;
  tables: boolean;
  canDeleteTables: boolean;
  files: boolean;
  privateReadPolicy: boolean;
  workflowRuns: boolean;
  usage: boolean;
  threadSettingsGuard: boolean;
  availableSkills: ReturnType<typeof resolveProviderSkillsForCwd>;
  modelSelection: ModelSelection | null;
  modelReady: boolean;
  modelOptions: ReadonlyArray<ModelOption>;
  backupModelOptions: ReadonlyArray<ModelOption>;
  managedPolicy: ManagedPolicySummary | undefined;
  supportedRuntimeModes: ReadonlyArray<RuntimeMode> | undefined;
  runtimeMode: RuntimeMode;
  scan: {
    environmentId: EnvironmentId;
    instanceId: NonNullable<YokaiProfile["modelSelection"]>["instanceId"];
    cwd: string;
  } | null;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const messages = useMessages();
  const canEdit = useAtomValue(
    serverEnvironment.updateSettings.permissionAtom(target.environmentId),
  );
  const update = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const updateRuntimeMode = useAtomCommand(threadEnvironment.setRuntimeMode, {
    reportFailure: false,
  });
  const updateModel = useAtomCommand(threadEnvironment.setModelSelection, { reportFailure: false });
  const canOperate = useEnvironmentScope(target.environmentId, AuthOrchestrationOperateScope);
  const canReadWorkflows = useEnvironmentScope(target.environmentId, AuthOrchestrationReadScope);
  const limits = useEnvironmentQuery(
    scan
      ? serverEnvironment.providerRuntimeModeLimits({
          environmentId: target.environmentId,
          input: { instanceId: scan.instanceId, cwd: scan.cwd },
        })
      : null,
  ).data?.limits;
  const modeChoices = withProviderRuntimeModeLimits(
    withManagedRuntimeModeLimits(
      runtimeModeChoicesForSupportedModes(supportedRuntimeModes),
      [managedPolicy],
      messages,
    ),
    limits,
    messages,
  );
  const [initialProfile] = useState(profile);
  const conversationChanged = initialProfile.threadId !== profile.threadId;
  const [draft, setDraft] = useState({
    name: profile.name,
    role: profile.role,
    description: profile.description,
    instructions: profile.instructions,
    systemPrompt: profile.systemPrompt ?? "",
    chatColor: profile.chatColor ?? null,
    browserAccess: profile.browserAccess !== false,
    deviceAccess: profile.deviceAccess !== false,
    memoryEnabled: profile.memoryEnabled !== false,
    skills: profile.skills ?? [],
  });
  const [saving, setSaving] = useState(false);
  const [conversationSaveConflict, setConversationSaveConflict] = useState(false);
  const [disabledPrivateReadServices, setDisabledPrivateReadServices] = useState(
    profile.disabledPrivateReadServices ?? [],
  );
  const [accountAccessOpen, setAccountAccessOpen] = useState(false);
  const [chosenMode, setChosenMode] = useState<RuntimeMode | null>(null);
  const [chosenModel, setChosenModel] = useState<ModelSelection | null>(null);
  const [modelPickerOpen, setModelPickerOpen] = useState<"primary" | "backup" | null>(null);
  const [backupModels, setBackupModels] = useState(
    profile.backupModels ?? { automatic: false, order: [] },
  );
  const [workspaceFolderPaths, setWorkspaceFolderPaths] = useState(
    profile.workspaceFolderPaths ?? null,
  );
  const currentModel = chosenModel ?? modelSelection;
  const modelChanged = chosenModel !== null;
  const providerChanged = modelChanged && chosenModel?.instanceId !== modelSelection?.instanceId;
  const modelConflict = Boolean(profile.threadId && providerChanged);
  const [memoryContent, setMemoryContent] = useState("");
  const [memoryBusy, setMemoryBusy] = useState(false);
  const saved = useRef(false);
  const patch = {
    ...yokaiSettingsPatch(initialProfile, draft),
    ...(JSON.stringify(disabledPrivateReadServices) ===
    JSON.stringify(initialProfile.disabledPrivateReadServices ?? [])
      ? {}
      : { disabledPrivateReadServices }),
    ...(chosenMode === null ? {} : { runtimeMode: chosenMode }),
    ...(modelChanged && chosenModel ? { modelSelection: chosenModel } : {}),
    ...(JSON.stringify(backupModels) ===
    JSON.stringify(initialProfile.backupModels ?? { automatic: false, order: [] })
      ? {}
      : { backupModels }),
    ...(JSON.stringify(workspaceFolderPaths) ===
    JSON.stringify(initialProfile.workspaceFolderPaths ?? null)
      ? {}
      : { workspaceFolderPaths }),
  };
  const dirty = Object.keys(patch).length > 1;
  const leave = (action: () => void) => {
    if (saving || memoryBusy) return;
    const proceed = () => {
      saved.current = true;
      action();
    };
    if (!dirty && !memoryContent.trim()) {
      proceed();
      return;
    }
    Dialog.alert(gt("Discard changes?"), gt("Your unsaved changes will be lost."), [
      { text: gt("Keep editing"), style: "cancel" },
      { text: gt("Discard changes"), style: "destructive", onPress: proceed },
    ]);
  };
  usePreventRemove(dirty || saving || Boolean(memoryContent.trim()) || memoryBusy, ({ data }) => {
    if (saved.current) {
      navigation.dispatch(data.action);
      return;
    }
    if (saving || memoryBusy) return;
    Dialog.alert(gt("Discard changes?"), gt("Your unsaved changes will be lost."), [
      { text: gt("Keep editing"), style: "cancel" },
      {
        text: gt("Discard changes"),
        style: "destructive",
        onPress: () => navigation.dispatch(data.action),
      },
    ]);
  });
  const fields = [
    { key: "name" as const, label: gt("Name"), maxLength: 80 },
    { key: "role" as const, label: gt("Role"), maxLength: 160 },
    { key: "description" as const, label: gt("Description"), maxLength: 2000 },
    { key: "systemPrompt" as const, label: gt("System prompt"), maxLength: 8000 },
    { key: "instructions" as const, label: gt("Instructions"), maxLength: 2000 },
  ];
  const colors = [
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
  const currentOption = modelOptions.find(
    (option) =>
      option.selection.instanceId === currentModel?.instanceId &&
      option.selection.model === currentModel?.model,
  );
  if (modelPickerOpen)
    return (
      <ThreadSettingsPickerScreen
        modelOnly
        showModelOptions={modelPickerOpen === "primary"}
        title={modelPickerOpen === "backup" ? gt("Add backup model") : gt("Yokai model")}
        environmentId={target.environmentId}
        projectId={profile.projectId}
        cwd={scan?.cwd ?? null}
        {...(currentModel ? { providerInstanceId: currentModel.instanceId } : {})}
        {...(modelPickerOpen === "primary" && profile.threadId && modelSelection
          ? { lockedProviderInstanceId: modelSelection.instanceId }
          : {})}
        providerGroups={groupByProvider(
          modelPickerOpen === "backup" ? backupModelOptions : modelOptions,
        )}
        selectedModel={modelPickerOpen === "backup" ? null : currentModel}
        prompt=""
        onPromptChange={() => {}}
        onSelectModel={(option) => {
          if (modelPickerOpen === "backup") {
            setBackupModels((current) =>
              current.order.some(
                (item) =>
                  item.instanceId === option.selection.instanceId &&
                  item.model === option.selection.model,
              )
                ? current
                : { ...current, order: [...current.order, option.selection] },
            );
            return;
          }
          setChosenModel(
            currentModel
              ? withStoredThreadModelOptions(
                  withRememberedModelOptions(option.selection),
                  currentModel,
                )
              : withRememberedModelOptions(option.selection),
          );
          if (option.selection.instanceId !== modelSelection?.instanceId) setChosenMode(null);
        }}
        optionDescriptors={resolveProviderOptionDescriptors({
          capabilities: currentOption?.capabilities,
          selections: currentModel?.options,
        })}
        onUpdateOptionSelections={(options) => {
          if (currentModel) setChosenModel({ ...currentModel, options });
        }}
        runtimeMode={chosenMode ?? runtimeMode}
        onUpdateRuntimeMode={() => {}}
        onClose={() => setModelPickerOpen(null)}
      />
    );
  return (
    <View className="flex-1 bg-sheet">
      {scan ? <YokaiSkillScan {...scan} /> : null}
      <SheetHeader title={gt("Yokai settings")} onClose={() => navigation.goBack()} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-4 px-5 pb-10 pt-4"
      >
        {conflictingConversation ? (
          <View className="gap-2 rounded-xl bg-card p-3">
            <Text className="text-sm text-foreground">
              {gt(
                "Another Yokai is linked to this conversation. Unlink one Yokai to resolve the conflict.",
              )}
            </Text>
            <Text className="text-xs text-foreground-muted">
              {gt(
                "The conversation, memories, and schedules will remain. This Yokai can start a new conversation.",
              )}
            </Text>
            {unbindEnabled ? (
              <Button
                label={gt("Unlink conversation")}
                tone="secondary"
                disabled={!canEdit || saving || memoryBusy}
                onPress={() => {
                  const threadId = profile.threadId;
                  if (!threadId) return;
                  Dialog.alert(
                    gt("Unlink conversation?"),
                    gt("Unlink this Yokai from the shared conversation?"),
                    [
                      { text: gt("Cancel"), style: "cancel" },
                      {
                        text: gt("Unlink conversation"),
                        onPress: () => {
                          void (async () => {
                            setSaving(true);
                            const result = await update({
                              environmentId: target.environmentId,
                              input: {
                                patch: { unbindYokaiConversation: { id: profile.id, threadId } },
                              },
                            });
                            setSaving(false);
                            if (
                              result._tag !== "Success" ||
                              result.value.yokais.some(
                                (item) => item.id === profile.id && item.threadId === threadId,
                              )
                            )
                              Dialog.alert(gt("Could not save changes. Try again."));
                          })();
                        },
                      },
                    ],
                  );
                }}
              />
            ) : (
              <Text className="text-xs text-foreground-muted">
                {gt("Update this environment to resolve the conflict.")}
              </Text>
            )}
          </View>
        ) : null}
        {fields.map((field) => (
          <View key={field.key} className="gap-2">
            <Text className="text-sm text-foreground-muted">{field.label}</Text>
            <AppTextInput
              accessibilityLabel={field.label}
              className="min-h-11 rounded-xl border-continuous bg-card px-3 py-2 text-base text-foreground"
              value={draft[field.key]}
              onChangeText={(value) => setDraft({ ...draft, [field.key]: value })}
              maxLength={field.maxLength}
              multiline={
                field.key === "instructions" ||
                field.key === "description" ||
                field.key === "systemPrompt"
              }
              editable={canEdit && !saving}
            />
          </View>
        ))}
        <View className="gap-2">
          <Text className="text-base font-hyakki-medium text-foreground">{gt("Model")}</Text>
          <Button
            label={currentOption?.label ?? currentModel?.model ?? gt("Choose a model")}
            tone="secondary"
            disabled={
              !canEdit ||
              saving ||
              modelConflict ||
              !modelReady ||
              (!!profile.threadId && (!canOperate || !modelSelection))
            }
            onPress={() => setModelPickerOpen("primary")}
          />
        </View>
        {modelConflict ? (
          <View className="gap-2">
            <Text className="text-xs text-foreground-muted">
              {gt("The conversation's provider changed. Use its current model before saving.")}
            </Text>
            <Button
              label={gt("Use current model")}
              tone="secondary"
              onPress={() => setChosenModel(null)}
            />
          </View>
        ) : providerChanged ? (
          <Text className="text-xs text-foreground-muted">
            {gt("Save the model change to refresh available skills and permissions.")}
          </Text>
        ) : null}
        {workspaceFoldersEnabled ? (
          <View className="gap-2">
            <Text className="text-base font-hyakki-medium text-foreground">
              {gt("Additional project folders")}
            </Text>
            <Text className="text-xs text-foreground-muted">
              {gt(
                "Choose which tracked folders Hyakki passes to this Yokai. The project folder remains available; full-access sessions are not restricted by this selection. Start a new agent session for changes to take effect.",
              )}
            </Text>
            <View accessibilityRole="radiogroup" className="gap-2">
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{
                  selected: workspaceFolderPaths === null,
                  disabled: !canEdit || saving,
                }}
                disabled={!canEdit || saving}
                onPress={() => setWorkspaceFolderPaths(null)}
                className="flex-row items-center gap-3 rounded-xl bg-card p-3"
              >
                <Text className="text-base text-foreground">
                  {workspaceFolderPaths === null ? "◉" : "○"}
                </Text>
                <Text className="text-sm text-foreground">{gt("All tracked folders")}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{
                  selected: workspaceFolderPaths !== null,
                  disabled: !canEdit || saving || !foldersReady,
                }}
                disabled={!canEdit || saving || !foldersReady}
                onPress={() => {
                  if (workspaceFolderPaths === null)
                    setWorkspaceFolderPaths(trackedFolders.map((folder) => folder.path));
                }}
                className="flex-row items-center gap-3 rounded-xl bg-card p-3"
              >
                <Text className="text-base text-foreground">
                  {workspaceFolderPaths !== null ? "◉" : "○"}
                </Text>
                <Text className="text-sm text-foreground">{gt("Choose folders")}</Text>
              </Pressable>
            </View>
            {workspaceFolderPaths !== null
              ? trackedFolders.map((folder) => (
                  <Pressable
                    key={folder.path}
                    accessibilityRole="checkbox"
                    accessibilityState={{
                      checked: workspaceFolderPaths.includes(folder.path),
                      disabled: !canEdit || saving,
                    }}
                    disabled={!canEdit || saving}
                    onPress={() =>
                      setWorkspaceFolderPaths((current) =>
                        (current ?? []).includes(folder.path)
                          ? (current ?? []).filter((path) => path !== folder.path)
                          : [...(current ?? []), folder.path],
                      )
                    }
                    className="flex-row items-center gap-3 rounded-xl bg-card p-3"
                  >
                    <Text className="text-base text-foreground">
                      {workspaceFolderPaths.includes(folder.path) ? "☑" : "☐"}
                    </Text>
                    <View className="min-w-0 flex-1">
                      <Text className="text-sm text-foreground">{folder.name}</Text>
                      <Text className="text-xs text-foreground-muted">{folder.path}</Text>
                    </View>
                  </Pressable>
                ))
              : null}
            {workspaceFolderPaths !== null && foldersReady
              ? workspaceFolderPaths
                  .filter((path) => !trackedFolders.some((folder) => folder.path === path))
                  .map((path) => (
                    <View key={path} className="gap-2 rounded-xl bg-card p-3">
                      <Text className="text-xs text-foreground-muted">
                        {gt(
                          "This folder is no longer tracked and will not be passed to the agent.",
                        )}
                      </Text>
                      <Text className="text-xs text-foreground-muted">{path}</Text>
                      <Button
                        label={gt("Remove from selection")}
                        tone="secondary"
                        disabled={!canEdit || saving}
                        onPress={() =>
                          setWorkspaceFolderPaths((current) =>
                            (current ?? []).filter((item) => item !== path),
                          )
                        }
                      />
                    </View>
                  ))
              : null}
            {workspaceFolderPaths !== null && foldersReady && trackedFolders.length === 0 ? (
              <Text className="text-xs text-foreground-muted">
                {gt("No additional folders are tracked in this project.")}
              </Text>
            ) : null}
          </View>
        ) : null}
        {backupModelsEnabled ? (
          <View className="gap-2">
            <Text className="text-base font-hyakki-medium text-foreground">
              {gt("Backup models")}
            </Text>
            <View className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 text-sm text-foreground">
                {gt("Switch automatically on usage limits")}
              </Text>
              <ThemedSwitch
                accessibilityLabel={gt("Switch automatically on usage limits")}
                value={backupModels.automatic}
                disabled={!canEdit || saving}
                onValueChange={(automatic) =>
                  setBackupModels((current) => ({ ...current, automatic }))
                }
              />
            </View>
            <Text className="text-xs text-foreground-muted">
              {gt("Try these models in order when the current model reaches its usage limit.")}
            </Text>
            {backupModels.order.map((model, index) => (
              <View
                key={`${model.instanceId}:${model.model}`}
                className="gap-2 rounded-xl bg-card p-3"
              >
                <Text className="text-sm text-foreground">
                  {backupModelOptions.find(
                    (option) =>
                      option.selection.instanceId === model.instanceId &&
                      option.selection.model === model.model,
                  )?.label ?? model.model}
                </Text>
                <Text className="text-xs text-foreground-muted">{model.instanceId}</Text>
                <View className="flex-row flex-wrap gap-2">
                  <Button
                    label={gt("Move up")}
                    tone="secondary"
                    disabled={!canEdit || saving || index === 0}
                    onPress={() =>
                      setBackupModels((current) => {
                        const order = [...current.order];
                        [order[index - 1], order[index]] = [order[index]!, order[index - 1]!];
                        return { ...current, order };
                      })
                    }
                  />
                  <Button
                    label={gt("Move down")}
                    tone="secondary"
                    disabled={!canEdit || saving || index === backupModels.order.length - 1}
                    onPress={() =>
                      setBackupModels((current) => {
                        const order = [...current.order];
                        [order[index], order[index + 1]] = [order[index + 1]!, order[index]!];
                        return { ...current, order };
                      })
                    }
                  />
                  <Button
                    label={gt("Remove")}
                    tone="secondary"
                    disabled={!canEdit || saving}
                    onPress={() =>
                      setBackupModels((current) => ({
                        ...current,
                        order: current.order.filter((_, i) => i !== index),
                      }))
                    }
                  />
                </View>
              </View>
            ))}
            <Button
              label={gt("Add backup model")}
              tone="secondary"
              disabled={!canEdit || saving || backupModels.order.length >= 10}
              onPress={() => setModelPickerOpen("backup")}
            />
          </View>
        ) : null}
        <View className="gap-2">
          <Text className="text-base font-hyakki-medium text-foreground">{gt("Chat color")}</Text>
          <Text className="text-sm text-foreground-muted">
            {colors.find((item) => item.color === draft.chatColor?.toLowerCase())?.label ??
              draft.chatColor ??
              gt("None")}
          </Text>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {colors.map(({ color, label }) => (
              <Pressable
                key={color}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{
                  selected: draft.chatColor?.toLowerCase() === color,
                  disabled: !canEdit || saving,
                }}
                disabled={!canEdit || saving}
                onPress={() => setDraft({ ...draft, chatColor: color })}
                className="h-11 w-11 items-center justify-center rounded-full"
                style={{ backgroundColor: color }}
              >
                {draft.chatColor?.toLowerCase() === color ? (
                  <Text className="text-lg text-white">✓</Text>
                ) : null}
              </Pressable>
            ))}
          </View>
          <Button
            label={gt("Clear color")}
            tone="secondary"
            disabled={!canEdit || saving || !draft.chatColor}
            onPress={() => setDraft({ ...draft, chatColor: null })}
          />
        </View>
        <View className="gap-2">
          <Text className="text-base font-hyakki-medium text-foreground">{gt("Skills")}</Text>
          {draft.skills.length === 0 ? (
            <Text className="text-sm text-foreground-muted">{gt("No skills assigned.")}</Text>
          ) : (
            draft.skills.map((skill) => (
              <View key={skill.path} className="flex-row items-center gap-2 rounded-xl bg-card p-3">
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-hyakki-medium text-foreground">{skill.name}</Text>
                  {skill.description ? (
                    <Text className="text-xs text-foreground-muted">{skill.description}</Text>
                  ) : null}
                </View>
                <Button
                  label={gt("Remove")}
                  tone="secondary"
                  disabled={!canEdit || saving}
                  onPress={() =>
                    setDraft({
                      ...draft,
                      skills: draft.skills.filter((item) => item.path !== skill.path),
                    })
                  }
                />
              </View>
            ))
          )}
          {availableSkills
            .filter((skill) => !draft.skills.some((item) => item.path === skill.path))
            .map((skill) => (
              <View key={skill.path} className="flex-row items-center gap-2 rounded-xl bg-card p-3">
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-hyakki-medium text-foreground">
                    {skill.displayName ?? skill.name}
                  </Text>
                  {skill.shortDescription || skill.description ? (
                    <Text className="text-xs text-foreground-muted">
                      {skill.shortDescription ?? skill.description}
                    </Text>
                  ) : null}
                </View>
                <Button
                  label={gt("Add")}
                  tone="secondary"
                  disabled={!canEdit || saving || providerChanged || draft.skills.length >= 50}
                  onPress={() =>
                    setDraft({
                      ...draft,
                      skills: [
                        ...draft.skills,
                        {
                          name: skill.name,
                          path: skill.path,
                          description: (skill.shortDescription ?? skill.description ?? "").slice(
                            0,
                            1000,
                          ),
                        },
                      ],
                    })
                  }
                />
              </View>
            ))}
        </View>
        {memoryToggle ? (
          <View className="flex-row items-center justify-between">
            <Text>{gt("Memory")}</Text>
            <ThemedSwitch
              accessibilityLabel={gt("Memory")}
              value={draft.memoryEnabled}
              disabled={!canEdit || saving}
              onValueChange={(value) => setDraft({ ...draft, memoryEnabled: value })}
            />
          </View>
        ) : null}
        {memories ? (
          <YokaiMemories
            target={target}
            content={memoryContent}
            setContent={setMemoryContent}
            busy={memoryBusy}
            setBusy={setMemoryBusy}
          />
        ) : null}
        {files && profile.threadId ? (
          <YokaiFiles target={{ ...target, threadId: profile.threadId }} />
        ) : null}
        {tables ? <YokaiTables target={target} canDelete={canDeleteTables} /> : null}
        {privateReadPolicy ? (
          <View className="gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: accountAccessOpen }}
              onPress={() => setAccountAccessOpen(!accountAccessOpen)}
              className="min-h-11 justify-center"
            >
              <Text className="text-base font-hyakki-medium text-foreground">
                {gt("Private account reads")}
              </Text>
            </Pressable>
            {accountAccessOpen ? (
              <View className="gap-3">
                <Text className="text-xs text-foreground-muted">
                  {gt(
                    "Control Hyakki’s private account-list and Gmail cards for this Yokai. Apps configured directly in a provider have their own settings.",
                  )}
                </Text>
                {(
                  Object.entries(VAULT_SERVICE_LABELS) as Array<[VaultCredentialService, string]>
                ).map(([service, label]) => (
                  <View key={service} className="flex-row items-center justify-between">
                    <Text>{label}</Text>
                    <ThemedSwitch
                      accessibilityLabel={label}
                      value={!disabledPrivateReadServices.includes(service)}
                      disabled={!canEdit || saving}
                      onValueChange={(allowed) =>
                        setDisabledPrivateReadServices((current) =>
                          allowed
                            ? current.filter((item) => item !== service)
                            : [...current, service],
                        )
                      }
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
        {usage && profile.threadId ? (
          <YokaiUsage target={{ ...target, threadId: profile.threadId }} />
        ) : null}
        {profile.threadId ? (
          <YokaiRoutines
            environmentId={target.environmentId}
            projectId={profile.projectId}
            threadId={profile.threadId}
            modelSelection={modelSelection}
            runtimeMode={runtimeMode}
            leave={leave}
          />
        ) : null}
        {workflowRuns && canReadWorkflows && profile.threadId ? (
          <YokaiWorkflows
            environmentId={target.environmentId}
            threadId={profile.threadId}
            leave={leave}
          />
        ) : null}
        <View accessibilityRole="radiogroup" className="gap-2">
          <Text className="text-base font-hyakki-medium text-foreground">{gt("Permissions")}</Text>
          {modeChoices.map((choice) => {
            const selected = (chosenMode ?? runtimeMode) === choice.mode;
            const disabled =
              !canEdit ||
              saving ||
              providerChanged ||
              (!!profile.threadId && (!canOperate || !modelReady)) ||
              Boolean(choice.disabledReason);
            return (
              <Pressable
                key={choice.mode}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled }}
                disabled={disabled}
                onPress={() => setChosenMode(choice.mode === runtimeMode ? null : choice.mode)}
                className={
                  selected
                    ? "rounded-xl border border-primary bg-card p-3"
                    : "rounded-xl border border-transparent bg-card p-3"
                }
              >
                <Text className="text-sm font-hyakki-medium text-foreground">
                  {messages(choice.label)}
                </Text>
                <Text className="text-xs text-foreground-muted">
                  {choice.disabledReason ?? messages(choice.description)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {toolAccess ? (
          <View className="gap-4">
            <View className="flex-row items-center justify-between">
              <Text>{gt("Browser access")}</Text>
              <ThemedSwitch
                accessibilityLabel={gt("Browser access")}
                value={draft.browserAccess}
                disabled={!canEdit || saving}
                onValueChange={(value) => setDraft({ ...draft, browserAccess: value })}
              />
            </View>
            <View className="flex-row items-center justify-between">
              <Text>{gt("Device access")}</Text>
              <ThemedSwitch
                accessibilityLabel={gt("Device access")}
                value={draft.deviceAccess}
                disabled={!canEdit || saving}
                onValueChange={(value) => setDraft({ ...draft, deviceAccess: value })}
              />
            </View>
            <Text className="text-xs text-foreground-muted">
              {gt(
                "Environment and project limits still apply. Changes take effect in a new agent session; an existing session keeps its current access.",
              )}
            </Text>
          </View>
        ) : null}
        {memoryContent.trim() ? (
          <Text className="text-xs text-foreground-muted">
            {gt("Save or cancel the memory before saving Yokai settings.")}
          </Text>
        ) : null}
        {conversationChanged || conversationSaveConflict ? (
          <Text accessibilityRole="alert" className="text-xs text-foreground-muted">
            {gt("This Yokai changed on another device. Reopen it to see its conversation.")}
          </Text>
        ) : null}
        <Button
          label={gt("Save Yokai")}
          disabled={
            !canEdit ||
            conversationChanged ||
            conversationSaveConflict ||
            saving ||
            memoryBusy ||
            Boolean(memoryContent.trim()) ||
            (chosenMode !== null &&
              (!modeChoices.some(
                (choice) => choice.mode === chosenMode && !choice.disabledReason,
              ) ||
                (!!profile.threadId && (!canOperate || !modelReady)))) ||
            (modelChanged && (!modelReady || (!!profile.threadId && !canOperate))) ||
            modelConflict ||
            !dirty ||
            !draft.name.trim()
          }
          onPress={() => {
            void (async () => {
              setSaving(true);
              const result = await update({
                environmentId: target.environmentId,
                input: { patch: { editYokai: partialEdits ? patch : { ...profile, ...patch } } },
              });
              if (
                result._tag === "Success" &&
                result.value.yokais.some((item) => item.id === profile.id)
              ) {
                if (
                  result.value.yokais.find((item) => item.id === profile.id)?.threadId !==
                  initialProfile.threadId
                ) {
                  setSaving(false);
                  setConversationSaveConflict(true);
                  Dialog.alert(
                    gt("This Yokai changed on another device. Reopen it to see its conversation."),
                  );
                  return;
                }
                const acknowledged = result.value.yokais.find((item) => item.id === profile.id);
                if (acknowledged)
                  rememberYokaiSave(target.environmentId, sourceProfile, acknowledged);
                if (modelChanged && chosenModel && profile.threadId) {
                  const modelResult = await updateModel({
                    environmentId: target.environmentId,
                    input: {
                      threadId: profile.threadId,
                      modelSelection: chosenModel,
                      ...(threadSettingsGuard ? { expectedYokaiId: profile.id } : {}),
                    },
                  });
                  if (modelResult._tag !== "Success") {
                    setSaving(false);
                    Dialog.alert(gt("Could not save changes. Try again."));
                    return;
                  }
                  const key = scopedThreadKey(target.environmentId, profile.threadId);
                  updateComposerDraftSettings(key, { modelSelection: chosenModel });
                  releaseComposerDraftModelSelection(key, chosenModel);
                }
                if (chosenMode && profile.threadId) {
                  const threadResult = await updateRuntimeMode({
                    environmentId: target.environmentId,
                    input: {
                      threadId: profile.threadId,
                      runtimeMode: chosenMode,
                      ...(threadSettingsGuard ? { expectedYokaiId: profile.id } : {}),
                      createdAt: new Date().toISOString(),
                    },
                  });
                  if (threadResult._tag !== "Success") {
                    setSaving(false);
                    Dialog.alert(gt("Could not save changes. Try again."));
                    return;
                  }
                }
                setSaving(false);
                saved.current = true;
                navigation.goBack();
              } else {
                setSaving(false);
                Dialog.alert(gt("Could not save changes. Try again."));
              }
            })();
          }}
        />
        {profile.threadId && unbindEnabled && !conflictingConversation ? (
          <Button
            label={gt("Set up a new conversation")}
            tone="secondary"
            disabled={!canEdit || saving || memoryBusy}
            onPress={() => {
              const threadId = profile.threadId;
              if (!threadId) return;
              Dialog.alert(
                gt("Set up a new conversation?"),
                gt(
                  "The current conversation and its routines remain. This Yokai and its memories will be kept.",
                ),
                [
                  { text: gt("Cancel"), style: "cancel" },
                  {
                    text: gt("Continue"),
                    onPress: () => {
                      void (async () => {
                        setSaving(true);
                        const result = await update({
                          environmentId: target.environmentId,
                          input: {
                            patch: { unbindYokaiConversation: { id: profile.id, threadId } },
                          },
                        });
                        setSaving(false);
                        if (
                          result._tag !== "Success" ||
                          !result.value.yokais.some(
                            (item) => item.id === profile.id && item.threadId === null,
                          )
                        )
                          Dialog.alert(gt("Could not save changes. Try again."));
                      })();
                    },
                  },
                ],
              );
            }}
          />
        ) : null}
        <Button
          label={gt("Remove Yokai")}
          tone="secondary"
          disabled={!canEdit || saving || memoryBusy}
          onPress={() => {
            Dialog.alert(
              gt("Remove Yokai?"),
              gt(
                "Its saved memories will be deleted. Its conversation and schedules will remain active. Unsaved changes will be lost.",
              ),
              [
                { text: gt("Cancel"), style: "cancel" },
                {
                  text: gt("Remove Yokai"),
                  style: "destructive",
                  onPress: () => {
                    void (async () => {
                      setSaving(true);
                      const result = await update({
                        environmentId: target.environmentId,
                        input: { patch: { removeYokai: profile.id } },
                      });
                      setSaving(false);
                      if (
                        result._tag !== "Success" ||
                        result.value.yokais.some((item) => item.id === profile.id)
                      ) {
                        Dialog.alert(gt("Could not remove this Yokai. Try again."));
                        return;
                      }
                      saved.current = true;
                      navigation.goBack();
                    })();
                  },
                },
              ],
            );
          }}
        />
      </ScrollView>
    </View>
  );
}

function YokaiSkillScan(props: {
  environmentId: EnvironmentId;
  instanceId: NonNullable<YokaiProfile["modelSelection"]>["instanceId"];
  cwd: string;
}) {
  useAtomMount(providerWorkspaceSnapshotRefresh(props));
  return null;
}

function YokaiMemories({
  target,
  content,
  setContent,
  busy,
  setBusy,
}: {
  target: YokaiSettingsTarget;
  content: string;
  setContent: (value: string) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiMemories({
      environmentId: target.environmentId,
      input: { yokaiId: target.yokaiId },
    }),
  );
  const canEdit = useAtomValue(
    serverEnvironment.putYokaiMemory.permissionAtom(target.environmentId),
  );
  const put = useAtomCommand(serverEnvironment.putYokaiMemory, { reportFailure: false });
  const remove = useAtomCommand(serverEnvironment.removeYokaiMemory, { reportFailure: false });
  const [editing, setEditing] = useState<string | null>(null);
  const forget = async (id: string) => {
    setBusy(true);
    const result = await remove({
      environmentId: target.environmentId,
      input: { yokaiId: target.yokaiId, id },
    });
    setBusy(false);
    if (result._tag === "Success") {
      if (editing === id) {
        setEditing(null);
        setContent("");
      }
      query.refresh();
    } else Dialog.alert(gt("Could not save changes. Try again."));
  };
  return (
    <View className="gap-3">
      <Text className="text-base font-hyakki-medium text-foreground">{gt("Memories")}</Text>
      {query.isPending && !query.data ? (
        <Text className="text-sm text-foreground-muted">{gt("Loading memories…")}</Text>
      ) : null}
      {query.error ? <Text className="text-sm text-foreground-muted">{query.error}</Text> : null}
      {query.isSuccess && query.data?.length === 0 ? (
        <Text className="text-sm text-foreground-muted">{gt("No memories yet.")}</Text>
      ) : null}
      {query.data?.map((memory) => (
        <View key={memory.id} className="gap-2 rounded-xl bg-card p-3">
          <Text className="text-sm text-foreground">{memory.content}</Text>
          {canEdit ? (
            <View className="flex-row gap-2">
              <Button
                label={gt("Edit")}
                tone="secondary"
                disabled={busy}
                onPress={() => {
                  setEditing(memory.id);
                  setContent(memory.content);
                }}
              />
              <Button
                label={gt("Delete")}
                tone="secondary"
                disabled={busy}
                onPress={() =>
                  Dialog.alert(gt("Delete this memory?"), "", [
                    { text: gt("Cancel"), style: "cancel" },
                    {
                      text: gt("Delete"),
                      style: "destructive",
                      onPress: () => void forget(memory.id),
                    },
                  ])
                }
              />
            </View>
          ) : null}
        </View>
      ))}
      {canEdit ? (
        <>
          <AppTextInput
            accessibilityLabel={gt("Memory")}
            className="min-h-11 rounded-xl border-continuous bg-card px-3 py-2 text-base text-foreground"
            value={content}
            onChangeText={setContent}
            maxLength={1000}
            multiline
            editable={!busy}
          />
          <View className="flex-row gap-2">
            <Button
              label={editing ? gt("Save") : gt("Add memory")}
              disabled={busy || !content.trim()}
              onPress={() => {
                void (async () => {
                  setBusy(true);
                  const result = await put({
                    environmentId: target.environmentId,
                    input: {
                      yokaiId: target.yokaiId,
                      id: editing ?? uuidv4(),
                      content: content.trim(),
                    },
                  });
                  setBusy(false);
                  if (result._tag === "Success") {
                    setContent("");
                    setEditing(null);
                    query.refresh();
                  } else Dialog.alert(gt("Could not save changes. Try again."));
                })();
              }}
            />
            {editing || content ? (
              <Button
                label={gt("Cancel")}
                tone="secondary"
                disabled={busy}
                onPress={() => {
                  setContent("");
                  setEditing(null);
                }}
              />
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
}
