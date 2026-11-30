import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@hyakki/client-runtime/environment";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type YokaiProfile,
} from "@hyakki/contracts";
import { Link, useBlocker, useNavigate, useSearch } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { CalendarClockIcon, MessageCircleIcon, PlusIcon, StoreIcon, UsersIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "../../env";
import { requestConfirmDialog } from "../../confirmDialog";
import { randomUUID } from "../../lib/utils";
import { useProjects, useQuietThreadShell, useServerConfigs } from "../../state/entities";
import { useConnectedEnvironmentIds, useEnvironments } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { useOpenYokaiConversation } from "./useOpenYokaiConversation";
import { OniTeamMessages } from "./OniTeamMessages";
import { requestCloseYokaiSettings, useYokaiSettingsPanel } from "./YokaiSettingsPanel";
import { YokaiAvatar } from "./YokaiAvatar";
import { YokaiTeams } from "./YokaiTeams";

export interface YokaisSearch {
  readonly view?: "teams";
}

export function YokaisPage() {
  const gt = useGT();
  const { view } = useSearch({ from: "/_chat/yokais" });
  const teams = view === "teams";
  const ids = useConnectedEnvironmentIds();
  const { environments } = useEnvironments();
  const projects = useProjects();
  const [selected, setSelected] = useState<EnvironmentId | null>(null);
  const [editingOpen, setEditingOpen] = useState(false);
  const environmentId = selected ?? ids[0] ?? null;
  const choices = environmentId && !ids.includes(environmentId) ? [environmentId, ...ids] : ids;
  return (
    <SidebarInset>
      <WorkspacePageHeader electron={isElectron}>
        <h1 className="sr-only">
          <T>My Yokais</T>
        </h1>
        <nav aria-label={gt("Yokai views")} className="flex items-center gap-1 text-sm">
          <Link
            to="/yokais"
            className={`rounded-md px-2.5 py-1 ${teams ? "text-muted-foreground hover:text-foreground" : "bg-accent font-medium"}`}
          >
            <T>Yokais</T>
          </Link>
          <Link
            to="/yokais"
            search={{ view: "teams" }}
            className={`rounded-md px-2.5 py-1 ${teams ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground"}`}
          >
            <T>Teams</T>
          </Link>
        </nav>
      </WorkspacePageHeader>
      <main className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-6 pb-16 pt-8 sm:px-10">
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="text-2xl font-semibold tracking-tight">
                {teams ? <T>Teams</T> : <T>Your Yokais</T>}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {teams ? (
                  <T>
                    A Yokai team shares a room where its members talk, plan together and answer you,
                    plus a folder of shared documents. Team members can reach each other's
                    conversations, and no other chats.
                  </T>
                ) : (
                  <T>
                    Yokais are always-on agents. Each has its own role, memory, skills, tools,
                    computer and schedule, and keeps one ongoing conversation with you. Use Code
                    threads for one-off coding work.
                  </T>
                )}
              </p>
              {teams ? null : (
                <Button
                  className="mt-3"
                  size="sm"
                  variant="outline"
                  render={<Link to="/marketplace" search={{ tab: "agents" }} />}
                >
                  <StoreIcon />
                  <T>Browse ready-made Yokais</T>
                </Button>
              )}
            </div>
            {choices.length > 1 ? (
              <Select
                value={environmentId}
                disabled={editingOpen}
                onValueChange={(value) => {
                  void requestCloseYokaiSettings().then((allowed) => {
                    if (allowed) setSelected(choices.find((id) => id === value) ?? null);
                  });
                }}
              >
                <SelectTrigger aria-label={gt("Environment")}>
                  <SelectValue>
                    {environments.find((entry) => entry.environmentId === environmentId)?.label ??
                      environmentId}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {choices.map((id) => (
                    <SelectItem key={id} value={id}>
                      {environments.find((entry) => entry.environmentId === id)?.label ?? id}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            ) : null}
          </div>
          {environmentId === null ? (
            <p className="mt-10 text-sm text-muted-foreground">
              <T>Connect an environment to see your Yokais.</T>
            </p>
          ) : teams ? (
            <>
              <YokaiTeams environmentId={environmentId} connected={ids.includes(environmentId)} />
              <OniTeams environmentId={environmentId} connected={ids.includes(environmentId)} />
            </>
          ) : (
            <YokaiEnvironment
              key={environmentId}
              environmentId={environmentId}
              connected={ids.includes(environmentId)}
              onEditingChange={(open) => {
                if (open) setSelected(environmentId);
                setEditingOpen(open);
              }}
              projects={projects.filter((project) => project.environmentId === environmentId)}
            />
          )}
        </div>
      </main>
    </SidebarInset>
  );
}

function YokaiEnvironment({
  environmentId,
  projects,
  connected,
  onEditingChange,
}: {
  environmentId: EnvironmentId;
  projects: ReturnType<typeof useProjects>;
  connected: boolean;
  onEditingChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const configs = useServerConfigs();
  const navigate = useNavigate();
  const openSettings = useYokaiSettingsPanel((state) => state.open);
  const update = useAtomCommand(serverEnvironment.updateSettings);
  const canEdit = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  const canSchedule = useAtomValue(
    serverEnvironment.upsertScheduledTask.permissionAtom(environmentId),
  );
  const canStart = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const [newProfileId, setNewProfileId] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [projectId, setProjectId] = useState<string | null>(
    projects.find((project) => project.archivedAt === null)?.id ?? null,
  );
  const activeProjects = projects.filter((project) => project.archivedAt === null);
  const [editorBusy, setBusy] = useState(false);
  const conversation = useOpenYokaiConversation();
  const busy = editorBusy || conversation.busy;
  const [problem, setProblem] = useState<string | null>(null);
  const creationDirty =
    creating && Boolean(name.trim() || role.trim() || description || instructions);
  const confirmDiscard = async () =>
    !creationDirty ||
    (await (requestConfirmDialog(gt("Discard this new Yokai?"), {
      variant: "destructive",
    }) ?? Promise.resolve(false)));
  useBlocker({
    shouldBlockFn: async () => creating && (editorBusy || !(await confirmDiscard())),
    enableBeforeUnload: () => creating && (creationDirty || editorBusy),
  });
  const closeEditor = () => {
    setCreating(false);
    onEditingChange(false);
  };
  const create = async () => {
    if (!(await requestCloseYokaiSettings())) return;
    setProblem(null);
    conversation.clearError();
    setNewProfileId(randomUUID());
    setName("");
    setRole("");
    setDescription("");
    setInstructions("");
    setProjectId(activeProjects[0]?.id ?? null);
    setCreating(true);
    onEditingChange(true);
  };
  const save = async () => {
    const project = projects.find((candidate) => candidate.id === projectId);
    if (!project || !name.trim()) return;
    setBusy(true);
    setProblem(null);
    const profile: YokaiProfile = {
      id: newProfileId,
      name: name.trim(),
      role: role.trim(),
      description,
      instructions,
      projectId: project.id,
      threadId: null,
      modelSelection: null,
    };
    const result = await update({
      environmentId,
      input: { patch: { upsertYokai: profile } },
    });
    setBusy(false);
    if (result._tag === "Success") {
      if (result.value.yokais.some((candidate) => candidate.id === profile.id)) {
        closeEditor();
        openSettings({ environmentId, id: profile.id });
      } else setProblem(gt("This Yokai was removed on another device."));
    } else setProblem(gt("Could not save changes. Try again."));
  };
  if (!settings)
    return (
      <p className="mt-10 text-sm text-muted-foreground">
        <T>Loading Yokais…</T>
      </p>
    );
  if (connected && configs.get(environmentId)?.environment.capabilities.yokaiProfiles !== true)
    return (
      <p className="mt-10 text-sm text-muted-foreground">
        <T>Update this environment to use Yokais.</T>
      </p>
    );
  return (
    <div className="mt-9">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <h3 className="text-sm font-medium">
          <T>Yokais</T> <span className="text-muted-foreground">{settings.yokais.length}</span>
        </h3>
        <Button
          size="sm"
          onClick={() => void create()}
          disabled={
            !connected ||
            !canEdit ||
            creating ||
            activeProjects.length === 0 ||
            settings.yokais.length >= 100
          }
        >
          <PlusIcon />
          <T>New Yokai</T>
        </Button>
      </div>
      {settings.yokais.length >= 100 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          <T>This environment has the maximum of 100 Yokais.</T>
        </p>
      ) : null}
      {activeProjects.length === 0 && connected ? (
        <p className="py-6 text-sm text-muted-foreground">
          <T>Add a project to create a Yokai.</T>
        </p>
      ) : null}
      {!connected ? (
        <p className="mt-4 text-sm text-muted-foreground">
          <T>This environment is offline. Reconnect to continue.</T>
        </p>
      ) : null}
      {connected && !canEdit ? (
        <p className="mt-4 text-sm text-muted-foreground">
          <T>This connection can view Yokais but cannot change them.</T>
        </p>
      ) : null}
      {problem || conversation.error ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {problem ?? conversation.error}
        </p>
      ) : null}
      {creating ? (
        <section
          className="my-5 rounded-xl border border-border bg-muted/20 p-5"
          aria-label={gt("New Yokai")}
        >
          <h3 className="font-semibold">
            <T>New Yokai</T>
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="yokai-name">
                <T>Name</T>
              </Label>
              <Input
                id="yokai-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="yokai-role">
                <T>Role</T>
              </Label>
              <Input
                id="yokai-role"
                value={role}
                onChange={(event) => setRole(event.target.value)}
                maxLength={160}
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="yokai-description">
                <T>Description</T>
              </Label>
              <Textarea
                id="yokai-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                maxLength={2000}
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="yokai-instructions">
                <T>Instructions</T>
              </Label>
              <Textarea
                id="yokai-instructions"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                rows={3}
                maxLength={2000}
              />
            </div>
            <div className="grid gap-2">
              <Label>
                <T>Project</T>
              </Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger aria-label={gt("Project")}>
                  <SelectValue>
                    {projects.find((project) => project.id === projectId)?.title ?? undefined}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {projects
                    .filter((project) => project.archivedAt === null)
                    .map((project) => (
                      <SelectItem key={project.id} value={project.id}>
                        {project.title}
                      </SelectItem>
                    ))}
                </SelectPopup>
              </Select>
            </div>
          </div>
          <div className="mt-5 flex gap-2">
            <Button
              onClick={() => void save()}
              disabled={!connected || busy || !name.trim() || !projectId}
            >
              <T>Save Yokai</T>
            </Button>
            <Button
              variant="ghost"
              onClick={() => void confirmDiscard().then((confirmed) => confirmed && closeEditor())}
              disabled={busy}
            >
              <T>Cancel</T>
            </Button>
          </div>
        </section>
      ) : null}
      {settings.yokais.length === 0 && !creating ? (
        <div className="flex flex-col items-center py-16 text-center">
          <p className="mt-4 font-medium">
            <T>No Yokais yet</T>
          </p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            <T>
              Create a Yokai to give a specialist a name, a role and a conversation of their own.
            </T>
          </p>
        </div>
      ) : null}
      <ul>
        {settings.yokais.map((profile) => (
          <li
            key={profile.id}
            className="flex flex-wrap items-center gap-4 border-b border-border py-4"
          >
            <YokaiAvatar color={profile.chatColor ?? null} size="list" />
            <YokaiSummary environmentId={environmentId} profile={profile} />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void requestCloseYokaiSettings().then((allowed) => {
                  if (allowed) openSettings({ environmentId, id: profile.id });
                });
              }}
              disabled={!connected || !canEdit || creating || busy}
            >
              <T>Settings</T>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void conversation.open(environmentId, profile)}
              disabled={
                !connected ||
                busy ||
                (!profile.threadId &&
                  (!canEdit ||
                    !canStart ||
                    !activeProjects.some((project) => project.id === profile.projectId)))
              }
            >
              <MessageCircleIcon />
              {profile.threadId ? <T>Messages</T> : <T>Start conversation</T>}
            </Button>
            {profile.threadId ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={!connected || !canSchedule}
                onClick={() =>
                  void navigate({
                    to: "/settings/scheduled-tasks",
                    search: {
                      environmentId,
                      yokaiConversationId: profile.threadId!,
                      yokaiProjectId: profile.projectId,
                    },
                  })
                }
              >
                <CalendarClockIcon />
                <T>Schedule</T>
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function OniTeams({
  environmentId,
  connected,
}: {
  environmentId: EnvironmentId;
  connected: boolean;
}) {
  const configs = useServerConfigs();
  const canEdit = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  const available = configs.get(environmentId)?.environment.capabilities.yokaiOniMessages === true;
  return (
    <section className="mt-12" aria-labelledby="oni-teams-title">
      <h3 id="oni-teams-title" className="border-b border-border pb-3 text-sm font-medium">
        <T>Oni teams</T>
      </h3>
      <p className="mt-3 text-sm text-muted-foreground">
        <T>
          Oni is a separate app that runs its own teams of Yokais, with a lead and a chain of
          command. Connect to an Oni team to follow its messages here. For a team chat with your own
          Yokais, use Yokai teams above.
        </T>
      </p>
      {connected && !available ? (
        <div className="mt-4 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          <UsersIcon className="mb-3 size-5" />
          <T>
            Install Oni and its message helper on this environment, create a team there, then come
            back to connect to its messages.
          </T>
        </div>
      ) : !connected || !canEdit ? (
        <p className="mt-4 text-sm text-muted-foreground">
          <T>Connect this environment with edit access to read Oni team messages.</T>
        </p>
      ) : (
        <OniTeamMessages environmentId={environmentId} />
      )}
    </section>
  );
}

function YokaiSummary({
  environmentId,
  profile,
}: {
  environmentId: EnvironmentId;
  profile: YokaiProfile;
}) {
  const gt = useGT();
  const shell = useQuietThreadShell(
    profile.threadId ? scopeThreadRef(environmentId, profile.threadId) : null,
  );
  const status =
    shell?.hasPendingApprovals || shell?.hasPendingUserInput
      ? gt("Needs your attention")
      : shell?.runtime?.status === "running"
        ? gt("Working")
        : null;
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate font-medium">{profile.name}</p>
      <p className="truncate text-sm text-muted-foreground">
        {status ?? (profile.role || gt("Yokai"))}
      </p>
    </div>
  );
}
