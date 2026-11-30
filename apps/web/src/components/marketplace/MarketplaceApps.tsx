import { createPortal } from "react-dom";
import { useAtomValue } from "@effect/atom-react";
import {
  VAULT_SERVICE_LABELS,
  VAULT_SERVICE_RESOURCES,
  type EnvironmentId,
  type VaultCredentialService,
  type VaultTokenService,
} from "@hyakki/contracts";
import { useNavigate } from "@tanstack/react-router";
import { msg, useGT, useMessages } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { randomUUID } from "../../lib/utils";
import { useEnvironments } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { usePrivateVaultRoute } from "../settings/privateVaultRoute";
import { credentialIcon } from "../settings/VaultCredentialPicker";
import { VaultServiceDialog } from "../settings/VaultServiceDialog";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { MarketplaceRow, MarketplaceSection } from "./MarketplaceRow";

const CATEGORIES: readonly {
  readonly title: string;
  readonly services: readonly VaultCredentialService[];
}[] = [
  { title: msg("Communication"), services: ["slack", "gmail"] },
  { title: msg("Developer"), services: ["github", "gitlab", "linear", "netlify", "vercel"] },
  { title: msg("Productivity"), services: ["notion", "asana", "todoist", "airtable", "typeform"] },
];

const newEntryName = () => `entry-${randomUUID().replaceAll("-", "")}`;

export function MarketplaceApps({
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
  const navigate = useNavigate();
  const { environments } = useEnvironments();
  const serverConfig = environments.find(
    (environment) => environment.environmentId === environmentId,
  )?.serverConfig;
  const permission = useAtomValue(serverEnvironment.manageLocalVault.permissionAtom(environmentId));
  const privateRoute = usePrivateVaultRoute(environmentId);
  const canManage =
    serverConfig?.localSecretStorage === "linux-keyring-aes256gcm" &&
    serverConfig.localVaultEntries === true &&
    serverConfig.vaultPinSecurity === true &&
    permission &&
    !!privateRoute;
  const vault = useEnvironmentQuery(
    canManage ? serverEnvironment.localVault({ environmentId, input: {} }) : null,
  );
  const [target, setTarget] = useState<{ service: VaultTokenService; name: string } | null>(null);
  const entries = vault.data?.entries ?? [];
  const connected = new Set(
    entries.flatMap((entry) =>
      entry.serviceConnection
        ? [entry.serviceConnection.service]
        : entry.kind === "gmail" && entry.gmailAccount
          ? ["gmail"]
          : [],
    ),
  );
  // The dialog needs a saved PIN; without one, or for Gmail's OAuth flow, the vault page leads.
  const canConnect = canManage && vault.data?.security?.configured === true;
  const openVault = () => void navigate({ to: "/settings/secrets" });
  return (
    <>
      {actions
        ? createPortal(
            <>
              <Button variant="outline" size="sm" onClick={openVault}>
                <PlusIcon />
                {gt("Add custom")}
              </Button>
            </>,
            actions,
          )
        : null}
      {CATEGORIES.map((category) => (
        <MarketplaceSection
          key={category.title}
          title={m(category.title)}
          rows={category.services
            .filter((service) =>
              `${VAULT_SERVICE_LABELS[service]} ${service}`.toLowerCase().includes(query),
            )
            .map((service) => {
              const Icon = credentialIcon(service);
              return (
                <MarketplaceRow
                  key={service}
                  icon={<Icon aria-hidden className="size-5" />}
                  name={VAULT_SERVICE_LABELS[service]}
                  description={
                    service === "gmail"
                      ? gt("Read recent inbox and spam messages")
                      : gt("Read {resources}", { resources: VAULT_SERVICE_RESOURCES[service] })
                  }
                  action={
                    connected.has(service) ? (
                      <Badge variant="success">{gt("Connected")}</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          service === "gmail" || !canConnect
                            ? openVault()
                            : setTarget({ service, name: newEntryName() })
                        }
                      >
                        <PlusIcon />
                        {gt("Connect")}
                      </Button>
                    )
                  }
                />
              );
            })}
        />
      ))}
      {target ? (
        <VaultServiceDialog
          key={target.name}
          environmentId={environmentId}
          name={target.name}
          service={target.service}
          initialTitle={VAULT_SERVICE_LABELS[target.service]}
          onClose={() => setTarget(null)}
          onSaved={() => {
            setTarget(null);
            vault.refresh();
          }}
        />
      ) : null}
    </>
  );
}
