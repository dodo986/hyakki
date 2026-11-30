import { createPortal } from "react-dom";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, YokaiProfile } from "@hyakki/contracts";
import { createModelSelection } from "@hyakki/shared/model";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon, ClipboardIcon, DownloadIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { useEnvironmentSettings } from "../../hooks/useSettings";
import { writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { randomUUID } from "../../lib/utils";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import {
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
} from "../../providerInstances";
import { useProjects, useServerConfigs } from "../../state/entities";
import { useEnvironmentProviders } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { SETTINGS_PICKER_TRIGGER_CLASSNAME } from "../settings/settingsLayout";
import { useOpenYokaiConversation } from "../yokai/useOpenYokaiConversation";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { YokaiAvatar } from "../yokai/YokaiAvatar";
import {
  agentTemplateJson,
  MARKETPLACE_AGENTS,
  parseAgentTemplate,
  type AgentTemplate,
} from "./marketplaceAgents";
import { pickPreferredModel } from "./marketplaceModel";
import { MarketplaceRow, MarketplaceSection } from "./MarketplaceRow";

const MAX_YOKAIS = 100;

export function MarketplaceAgents({
  environmentId,
  query,
  actions,
}: {
  readonly environmentId: EnvironmentId;
  readonly query: string;
  readonly actions: HTMLElement | null;
}) {
  const gt = useGT();
  const m = useMessages();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const canEdit = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  // A template under review, or null to paste one; undefined when the dialog is closed.
  const [adding, setAdding] = useState<AgentTemplate | null | undefined>(undefined);
  const [copied, setCopied] = useState<string | null>(null);
  const templates = MARKETPLACE_AGENTS.map((agent): AgentTemplate => ({
    ...agent,
    name: m(agent.name),
    role: m(agent.role),
    description: m(agent.description),
  })).filter((agent) => `${agent.name} ${agent.role}`.toLowerCase().includes(query));
  const mine = (settings?.yokais ?? []).filter((profile) =>
    profile.name.toLowerCase().includes(query),
  );
  const full = (settings?.yokais.length ?? 0) >= MAX_YOKAIS;
  return (
    <>
      {actions
        ? createPortal(
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={!canEdit}
                onClick={() => setAdding(null)}
              >
                <DownloadIcon />
                {gt("Import agent")}
              </Button>
            </>,
            actions,
          )
        : null}
      <MarketplaceSection
        title={gt("Ready-made")}
        rows={templates.map((template) => (
          <MarketplaceRow
            key={template.name}
            icon={<YokaiAvatar color={template.chatColor ?? null} size="sidebar" />}
            name={template.name}
            description={template.role}
            action={
              <Button
                variant="outline"
                size="sm"
                disabled={!canEdit || !settings || full}
                onClick={() => setAdding(template)}
              >
                <PlusIcon />
                {gt("Add")}
              </Button>
            }
          />
        ))}
      />
      <MarketplaceSection
        title={gt("Your Yokais")}
        rows={mine.map((profile) => (
          <MarketplaceRow
            key={profile.id}
            icon={<YokaiAvatar color={profile.chatColor ?? null} size="sidebar" />}
            name={profile.name}
            description={profile.role}
            action={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  void writeTextToClipboard(agentTemplateJson(profile)).then(() => {
                    setCopied(profile.id);
                    setTimeout(() => setCopied(null), 1500);
                  });
                }}
              >
                <ClipboardIcon />
                {copied === profile.id ? gt("Copied") : gt("Copy as template")}
              </Button>
            }
          />
        ))}
      />
      {adding === null ? (
        <ImportAgentDialog onReview={setAdding} onClose={() => setAdding(undefined)} />
      ) : null}
      {adding ? (
        <ReviewAgentDialog
          environmentId={environmentId}
          template={adding}
          onClose={() => setAdding(undefined)}
        />
      ) : null}
    </>
  );
}

function ImportAgentDialog({
  onReview,
  onClose,
}: {
  readonly onReview: (template: AgentTemplate) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [pasted, setPasted] = useState("");
  const parsed = parseAgentTemplate(pasted);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{gt("Import agent")}</DialogTitle>
          <DialogDescription>
            {gt("Paste a template shared by someone else. You can review it before it is added.")}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-1.5">
            <Label htmlFor="marketplace-import">{gt("Template JSON")}</Label>
            <Textarea
              id="marketplace-import"
              rows={8}
              spellCheck={false}
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
            />
            {pasted.trim() && !parsed ? (
              <p role="alert" className="text-xs text-destructive">
                {gt("This is not a valid agent template, or it looks like it contains a secret.")}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" onClick={onClose}>
            {gt("Cancel")}
          </Button>
          <Button disabled={!parsed} onClick={() => parsed && onReview(parsed)}>
            {gt("Review")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ReviewAgentDialog({
  environmentId,
  template,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly template: AgentTemplate;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const conversation = useOpenYokaiConversation();
  const update = useAtomCommand(serverEnvironment.updateSettings);
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const unifiedSettings = useEnvironmentSettings(environmentId);
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  const capabilities = useServerConfigs().get(environmentId)?.environment.capabilities;
  const projects = useProjects().filter(
    (project) => project.environmentId === environmentId && project.archivedAt === null,
  );
  const [projectId, setProjectId] = useState<string | null>(projects[0]?.id ?? null);
  const [name, setName] = useState(template.name);
  const [role, setRole] = useState(template.role);
  const [description, setDescription] = useState(template.description);
  const [instructions, setInstructions] = useState(template.instructions);
  const [systemPrompt, setSystemPrompt] = useState(template.systemPrompt ?? "");
  const [memoryEnabled, setMemoryEnabled] = useState(template.memoryEnabled !== false);
  const [browserAccess, setBrowserAccess] = useState(template.browserAccess !== false);
  const [computerAccess, setComputerAccess] = useState(template.computerAccess === true);
  const [pickedModel, setPickedModel] = useState<ReturnType<typeof createModelSelection> | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const project = projects.find((candidate) => candidate.id === projectId);
  const entries = settings
    ? providerInstanceEntriesFor(providers, settings, project?.id ?? null)
    : [];
  const model =
    pickedModel ??
    pickPreferredModel(entries, template.modelPreference) ??
    (settings
      ? resolveProjectDefaultProviderModelSelection(providers, settings, project?.id ?? null)
      : null);
  const toolAccess = capabilities?.yokaiToolAccess === true;
  const valid = name.trim().length > 0 && project !== undefined;
  const add = async () => {
    if (!valid || !project) return;
    setBusy(true);
    setFailed(false);
    const profile: YokaiProfile = {
      id: randomUUID(),
      name: name.trim(),
      role: role.trim(),
      description,
      instructions,
      ...(systemPrompt.trim() ? { systemPrompt } : {}),
      ...(template.chatColor ? { chatColor: template.chatColor } : {}),
      memoryEnabled,
      ...(toolAccess ? { browserAccess } : {}),
      ...(toolAccess && capabilities?.yokaiComputer ? { computerAccess } : {}),
      projectId: project.id,
      threadId: null,
      modelSelection: model,
    };
    const result = await update({ environmentId, input: { patch: { upsertYokai: profile } } });
    if (result._tag !== "Success") {
      setBusy(false);
      setFailed(true);
      return;
    }
    const opened = await conversation.open(environmentId, profile);
    if (!opened) void navigate({ to: "/yokais" });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{gt("Review before adding")}</DialogTitle>
          <DialogDescription>
            {gt("This is everything the new Yokai starts with. Change anything you like.")}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="review-name">{gt("Name")}</Label>
                <Input
                  id="review-name"
                  value={name}
                  maxLength={80}
                  disabled={busy}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="review-role">{gt("Role")}</Label>
                <Input
                  id="review-role"
                  value={role}
                  maxLength={160}
                  disabled={busy}
                  onChange={(event) => setRole(event.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="review-description">{gt("Description")}</Label>
              <Textarea
                id="review-description"
                rows={2}
                value={description}
                maxLength={2000}
                disabled={busy}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>{gt("Project")}</Label>
                <Select value={projectId} onValueChange={setProjectId}>
                  <SelectTrigger aria-label={gt("Project")} disabled={busy}>
                    <SelectValue>{project?.title ?? undefined}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {projects.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.title}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                {projects.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {gt("Add a project to create a Yokai.")}
                  </p>
                ) : null}
              </div>
              {settings && model ? (
                <div className="grid gap-1.5">
                  <Label>{gt("Model")}</Label>
                  <ProviderModelPicker
                    environmentId={environmentId}
                    activeInstanceId={model.instanceId}
                    model={model.model}
                    lockedProvider={null}
                    instanceEntries={entries}
                    modelOptionsByInstance={getCustomModelOptionsByInstance(
                      unifiedSettings,
                      providers,
                      model.instanceId,
                      model.model,
                    )}
                    isComposerOwned={false}
                    triggerAriaLabel={gt("Model")}
                    triggerClassName={`${SETTINGS_PICKER_TRIGGER_CLASSNAME} w-full`}
                    disabled={busy}
                    onInstanceModelChange={(instanceId, next) =>
                      setPickedModel(createModelSelection(instanceId, next))
                    }
                  />
                </div>
              ) : null}
            </div>
            <div className="grid gap-3 rounded-md border border-border p-3">
              <ToggleRow
                id="review-memory"
                label={gt("Memory")}
                hint={gt("Remembers preferences and decisions between conversations.")}
                checked={memoryEnabled}
                disabled={busy}
                onChange={setMemoryEnabled}
              />
              {toolAccess ? (
                <ToggleRow
                  id="review-browser"
                  label={gt("Browser access")}
                  hint={gt("Reads live web pages.")}
                  checked={browserAccess}
                  disabled={busy}
                  onChange={setBrowserAccess}
                />
              ) : null}
              {toolAccess && capabilities?.yokaiComputer ? (
                <ToggleRow
                  id="review-computer"
                  label={gt("Computer access")}
                  hint={gt("Runs on this environment and can reach its files and network.")}
                  checked={computerAccess}
                  disabled={busy}
                  onChange={setComputerAccess}
                />
              ) : null}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="review-instructions">{gt("Instructions")}</Label>
              <Textarea
                id="review-instructions"
                rows={8}
                value={instructions}
                maxLength={2000}
                disabled={busy}
                onChange={(event) => setInstructions(event.target.value)}
              />
            </div>
            <Collapsible>
              <CollapsibleTrigger className="group flex w-full items-center gap-1.5 rounded-md text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-90" />
                <T>System prompt</T>
              </CollapsibleTrigger>
              <CollapsiblePanel>
                <div className="grid gap-1.5 pt-2">
                  <Textarea
                    aria-label={gt("System prompt")}
                    rows={14}
                    value={systemPrompt}
                    maxLength={8000}
                    disabled={busy}
                    onChange={(event) => setSystemPrompt(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {gt("Detailed guidance on how this Yokai works, asks and uses its tools.")}
                  </p>
                </div>
              </CollapsiblePanel>
            </Collapsible>
            {failed ? (
              <p role="alert" className="text-sm text-destructive">
                {gt("Could not save changes. Try again.")}
              </p>
            ) : null}
            {conversation.error ? (
              <p role="alert" className="text-sm text-destructive">
                {conversation.error}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {gt("Cancel")}
          </Button>
          <Button disabled={busy || !valid} onClick={() => void add()}>
            {gt("Add Yokai")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ToggleRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
