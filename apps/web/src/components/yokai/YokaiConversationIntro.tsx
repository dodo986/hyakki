import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@hyakki/contracts";
import { T, useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import {
  BrainIcon,
  CalendarClockIcon,
  GlobeIcon,
  MonitorIcon,
  SettingsIcon,
  BookOpenIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { serverEnvironment } from "../../state/server";
import { Button } from "../ui/button";
import { YokaiAvatar } from "./YokaiAvatar";
import { uniqueYokaiForThread } from "./yokaiIdentity";
import { useYokaiSettingsPanel } from "./YokaiSettingsPanel";

function Capability({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-muted-foreground [&_svg]:size-3.5">
      {icon}
      {children}
    </span>
  );
}

/** What an empty Yokai conversation shows: who the Yokai is and what it can use. */
export function YokaiConversationIntro({
  environmentId,
  threadId,
  fallback,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  fallback: ReactNode;
}) {
  const profiles = useAtomValue(serverEnvironment.settingsValueAtom(environmentId))?.yokais;
  const openSettings = useYokaiSettingsPanel((state) => state.open);
  const navigate = useNavigate();
  const gt = useGT();
  const yokai = uniqueYokaiForThread(profiles, threadId);
  if (!yokai) return fallback;
  const skills = yokai.skills?.length ?? 0;
  return (
    <div className="flex max-w-md flex-col items-center gap-3 text-center">
      <YokaiAvatar color={yokai.chatColor ?? null} size="list" />
      <div>
        <p className="text-lg font-semibold">{yokai.name}</p>
        {yokai.role ? <p className="text-sm text-muted-foreground">{yokai.role}</p> : null}
      </div>
      {yokai.description ? (
        <p className="text-sm text-muted-foreground">{yokai.description}</p>
      ) : null}
      <div className="flex flex-wrap justify-center gap-1.5">
        {yokai.memoryEnabled ? (
          <Capability icon={<BrainIcon />}>
            <T>Memory</T>
          </Capability>
        ) : null}
        {skills > 0 ? (
          <Capability icon={<BookOpenIcon />}>
            {gt("{count, plural, one {{count} skill} other {{count} skills}}", { count: skills })}
          </Capability>
        ) : null}
        {yokai.browserAccess ? (
          <Capability icon={<GlobeIcon />}>
            <T>Browser</T>
          </Capability>
        ) : null}
        {yokai.computerAccess ? (
          <Capability icon={<MonitorIcon />}>
            <T>Computer</T>
          </Capability>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => openSettings({ environmentId, id: yokai.id })}
        >
          <SettingsIcon />
          <T>Memory, skills and tools</T>
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigate({
              to: "/settings/scheduled-tasks",
              search: {
                environmentId,
                yokaiConversationId: threadId,
                yokaiProjectId: yokai.projectId,
              },
            })
          }
        >
          <CalendarClockIcon />
          <T>Add a routine</T>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        <T>Send a message to start the conversation.</T>
      </p>
    </div>
  );
}
