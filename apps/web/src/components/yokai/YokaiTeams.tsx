import { useAtomValue } from "@effect/atom-react";
import {
  type EnvironmentId,
  YOKAI_TEAM_MEMBERS_MAX,
  type YokaiProfile,
  type YokaiTeam,
} from "@hyakki/contracts";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { MessagesSquareIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { requestConfirmDialog } from "../../confirmDialog";
import { randomUUID } from "../../lib/utils";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { YokaiAvatar } from "./YokaiAvatar";

const TEAMS_MAX = 50;

type Draft = Pick<YokaiTeam, "id" | "name" | "purpose" | "memberIds"> & { readonly isNew: boolean };

export function YokaiTeams({
  environmentId,
  connected,
}: {
  environmentId: EnvironmentId;
  connected: boolean;
}) {
  const gt = useGT();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const update = useAtomCommand(serverEnvironment.updateSettings);
  const canEdit = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!settings)
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        <T>Loading teams…</T>
      </p>
    );
  const teams = settings.yokaiTeams;
  const yokais = settings.yokais;
  const save = async () => {
    if (!draft || !draft.name.trim()) return;
    setBusy(true);
    setProblem(null);
    const team: YokaiTeam = {
      id: draft.id,
      name: draft.name.trim(),
      purpose: draft.purpose.trim(),
      memberIds: draft.memberIds.filter((id) => yokais.some((profile) => profile.id === id)),
    };
    const result = await update({ environmentId, input: { patch: { upsertYokaiTeam: team } } });
    setBusy(false);
    if (result._tag !== "Success") return setProblem(gt("Could not save the team. Try again."));
    if (!result.value.yokaiTeams.some((saved) => saved.id === team.id))
      return setProblem(gt("Update this environment to use Yokai teams."));
    setDraft(null);
  };
  const remove = async (team: YokaiTeam) => {
    const confirmed = await (requestConfirmDialog(
      gt(
        "Delete the team {name}? Its members stop sharing a room. The room history and shared documents stay on the server.",
        { name: team.name },
      ),
      { variant: "destructive" },
    ) ?? Promise.resolve(false));
    if (!confirmed) return;
    setBusy(true);
    setProblem(null);
    const result = await update({ environmentId, input: { patch: { removeYokaiTeam: team.id } } });
    setBusy(false);
    if (result._tag !== "Success") setProblem(gt("Could not delete the team. Try again."));
    else if (draft?.id === team.id) setDraft(null);
  };
  const editable = connected && canEdit && !busy;
  return (
    <section className="mt-9" aria-labelledby="yokai-teams-title">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <h3 id="yokai-teams-title" className="text-sm font-medium">
          <T>Yokai teams</T> <span className="text-muted-foreground">{teams.length}</span>
        </h3>
        <Button
          size="sm"
          disabled={!editable || draft !== null || teams.length >= TEAMS_MAX || yokais.length < 2}
          onClick={() =>
            setDraft({ id: randomUUID(), name: "", purpose: "", memberIds: [], isNew: true })
          }
        >
          <PlusIcon />
          <T>New team</T>
        </Button>
      </div>
      {yokais.length < 2 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          <T>Create at least two Yokais to form a team.</T>
        </p>
      ) : null}
      {connected && !canEdit ? (
        <p className="mt-3 text-sm text-muted-foreground">
          <T>This connection can view teams but cannot change them.</T>
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      {draft?.isNew ? (
        <TeamEditor
          draft={draft}
          yokais={yokais}
          busy={busy}
          onChange={setDraft}
          onSave={() => void save()}
          onCancel={() => setDraft(null)}
        />
      ) : null}
      {teams.length === 0 && !draft ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          <T>No teams yet.</T>
        </p>
      ) : null}
      <ul>
        {teams.map((team) =>
          draft?.id === team.id && !draft.isNew ? (
            <li key={team.id}>
              <TeamEditor
                draft={draft}
                yokais={yokais}
                busy={busy}
                onChange={setDraft}
                onSave={() => void save()}
                onCancel={() => setDraft(null)}
              />
            </li>
          ) : (
            <li
              key={team.id}
              className="flex flex-wrap items-center gap-4 border-b border-border py-4"
            >
              <MemberAvatars team={team} yokais={yokais} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{team.name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {team.purpose ||
                    gt("{count, plural, one {{count} member} other {{count} members}}", {
                      count: team.memberIds.length,
                    })}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={gt("Edit team {name}", { name: team.name })}
                disabled={!editable || draft !== null}
                onClick={() => setDraft({ ...team, isNew: false })}
              >
                <PencilIcon />
              </Button>
              <Button
                variant="ghost-destructive"
                size="icon-sm"
                aria-label={gt("Delete team {name}", { name: team.name })}
                disabled={!editable}
                onClick={() => void remove(team)}
              >
                <Trash2Icon />
              </Button>
              <Button
                variant="outline"
                size="sm"
                render={
                  <Link
                    to="/yokais/teams/$teamId"
                    params={{ teamId: team.id }}
                    search={{ environmentId }}
                  />
                }
              >
                <MessagesSquareIcon />
                <T>Open room</T>
              </Button>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function MemberAvatars({ team, yokais }: { team: YokaiTeam; yokais: ReadonlyArray<YokaiProfile> }) {
  const members = team.memberIds.flatMap((id) => yokais.find((profile) => profile.id === id) ?? []);
  return (
    <span className="flex shrink-0 -space-x-3" aria-hidden="true">
      {members.slice(0, 4).map((profile) => (
        <span key={profile.id} className="rounded-full ring-2 ring-background">
          <YokaiAvatar color={profile.chatColor ?? null} />
        </span>
      ))}
      {members.length === 0 ? <YokaiAvatar /> : null}
    </span>
  );
}

function TeamEditor({
  draft,
  yokais,
  busy,
  onChange,
  onSave,
  onCancel,
}: {
  draft: Draft;
  yokais: ReadonlyArray<YokaiProfile>;
  busy: boolean;
  onChange: (draft: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const gt = useGT();
  const full = draft.memberIds.length >= YOKAI_TEAM_MEMBERS_MAX;
  const toggle = (id: string, checked: boolean) =>
    onChange({
      ...draft,
      memberIds: checked
        ? [...draft.memberIds.filter((member) => member !== id), id]
        : draft.memberIds.filter((member) => member !== id),
    });
  return (
    <section
      className="my-5 rounded-xl border border-border bg-muted/20 p-5"
      aria-label={draft.isNew ? gt("New team") : gt("Edit team")}
    >
      <h3 className="font-semibold">{draft.isNew ? <T>New team</T> : <T>Edit team</T>}</h3>
      <div className="mt-4 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="yokai-team-name">
            <T>Name</T>
          </Label>
          <Input
            id="yokai-team-name"
            value={draft.name}
            maxLength={80}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="yokai-team-purpose">
            <T>Purpose</T>
          </Label>
          <Textarea
            id="yokai-team-purpose"
            value={draft.purpose}
            rows={2}
            maxLength={2000}
            placeholder={gt("What the team works on together")}
            onChange={(event) => onChange({ ...draft, purpose: event.target.value })}
          />
        </div>
        <fieldset className="grid gap-1">
          <legend className="mb-2 text-sm font-medium">
            <T>Members</T>
          </legend>
          {yokais.map((profile) => {
            const checked = draft.memberIds.includes(profile.id);
            return (
              <label
                key={profile.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-accent has-disabled:cursor-not-allowed has-disabled:opacity-64"
              >
                <Checkbox
                  checked={checked}
                  disabled={!checked && full}
                  onCheckedChange={(value) => toggle(profile.id, value)}
                />
                <YokaiAvatar color={profile.chatColor ?? null} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{profile.name}</span>
                  {profile.role ? (
                    <span className="block truncate text-xs text-muted-foreground">
                      {profile.role}
                    </span>
                  ) : null}
                </span>
              </label>
            );
          })}
          {full ? (
            <p className="mt-1 text-xs text-muted-foreground">
              <T>A team can have up to 12 members.</T>
            </p>
          ) : null}
        </fieldset>
      </div>
      <div className="mt-5 flex gap-2">
        <Button onClick={onSave} disabled={busy || !draft.name.trim()}>
          <T>Save team</T>
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          <T>Cancel</T>
        </Button>
      </div>
    </section>
  );
}
