import { T } from "gt-react";
import type { EnvironmentId } from "@hyakki/contracts";

import { useEnvironmentProviders } from "../../state/environments";
import { Badge } from "../ui/badge";
import { MarketplaceRow, MarketplaceSection } from "./MarketplaceRow";
import { BookOpenIcon } from "lucide-react";

export function MarketplaceSkills({
  environmentId,
  query,
}: {
  readonly environmentId: EnvironmentId;
  readonly query: string;
}) {
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  const groups = providers.map((provider) => {
    const seen = new Set<string>();
    const skills = provider.skills.filter((skill) => {
      if (!skill.enabled || seen.has(skill.path)) return false;
      seen.add(skill.path);
      return `${skill.name} ${skill.displayName ?? ""} ${skill.shortDescription ?? skill.description ?? ""}`
        .toLowerCase()
        .includes(query);
    });
    return { provider, skills };
  });
  return (
    <>
      {groups.map(({ provider, skills }) => (
        <MarketplaceSection
          key={provider.instanceId}
          title={provider.displayName ?? provider.driver}
          rows={skills.map((skill) => (
            <MarketplaceRow
              key={skill.path}
              icon={<BookOpenIcon className="size-4" />}
              name={skill.displayName ?? skill.name}
              description={skill.shortDescription ?? skill.description ?? ""}
              action={
                <Badge variant="outline">
                  <T>Installed</T>
                </Badge>
              }
            />
          ))}
        />
      ))}
      <section className="mt-10 rounded-xl border border-border bg-muted/20 p-5">
        <h3 className="text-sm font-medium">
          <T>Share a skill</T>
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          <T>
            A skill is a folder with a <code>SKILL.md</code> file. Put it in{" "}
            <code>~/.claude/skills</code> or <code>~/.agents/skills</code> and it appears here. To
            share one, send the folder.
          </T>
        </p>
      </section>
    </>
  );
}
