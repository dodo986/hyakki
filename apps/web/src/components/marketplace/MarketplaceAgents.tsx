import { createPortal } from "react-dom";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, YokaiProfile } from "@hyakki/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { ClipboardIcon, DownloadIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { randomUUID } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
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
  // A template being added, or null to paste one; undefined when the dialog is closed.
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
      {adding !== undefined ? (
        <AddAgentDialog
          environmentId={environmentId}
          template={adding}
          onClose={() => setAdding(undefined)}
        />
      ) : null}
    </>
  );
}

function AddAgentDialog({
  environmentId,
  template,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly template: AgentTemplate | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const update = useAtomCommand(serverEnvironment.updateSettings);
  const projects = useProjects().filter(
    (project) => project.environmentId === environmentId && project.archivedAt === null,
  );
  const [projectId, setProjectId] = useState<string | null>(projects[0]?.id ?? null);
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const chosen = template ?? parseAgentTemplate(pasted);
  const project = projects.find((candidate) => candidate.id === projectId);
  const add = async () => {
    if (!chosen || !project) return;
    setBusy(true);
    setFailed(false);
    const profile: YokaiProfile = {
      id: randomUUID(),
      name: chosen.name.trim(),
      role: chosen.role.trim(),
      description: chosen.description,
      instructions: chosen.instructions,
      ...(chosen.chatColor ? { chatColor: chosen.chatColor } : {}),
      memoryEnabled: true,
      projectId: project.id,
      threadId: null,
      modelSelection: null,
    };
    const result = await update({ environmentId, input: { patch: { upsertYokai: profile } } });
    setBusy(false);
    if (result._tag === "Success") void navigate({ to: "/yokais" });
    else setFailed(true);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{template ? template.name : gt("Import agent")}</DialogTitle>
          <DialogDescription>
            {template
              ? template.description
              : gt("Paste a template shared by someone else. Templates never contain secrets.")}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4">
            {template ? null : (
              <div className="grid gap-1.5">
                <Label htmlFor="marketplace-import">{gt("Template JSON")}</Label>
                <Textarea
                  id="marketplace-import"
                  rows={6}
                  spellCheck={false}
                  value={pasted}
                  onChange={(event) => setPasted(event.target.value)}
                />
                {pasted.trim() && !chosen ? (
                  <p role="alert" className="text-xs text-destructive">
                    {gt(
                      "This is not a valid agent template, or it looks like it contains a secret.",
                    )}
                  </p>
                ) : null}
              </div>
            )}
            <div className="grid gap-1.5">
              <Label>{gt("Project")}</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger aria-label={gt("Project")}>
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
            {failed ? (
              <p role="alert" className="text-sm text-destructive">
                {gt("Could not save changes. Try again.")}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {gt("Cancel")}
          </Button>
          <Button disabled={busy || !chosen || !project} onClick={() => void add()}>
            {gt("Add")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
