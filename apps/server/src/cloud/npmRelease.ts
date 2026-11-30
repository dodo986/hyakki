import {
  ServerNpmReleaseError,
  ServerNpmReleaseInput,
  type ServerNpmRelease,
} from "@hyakki/contracts";
import { cliReleaseIndexPageUrl, newestCliReleaseVersion } from "@hyakki/shared/cliRelease";
import { compareSemverVersions } from "@hyakki/shared/semver";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import packageJson from "../../package.json" with { type: "json" };
import * as ServerConfig from "../config.ts";
import { databaseMigrationHead } from "../persistence/databaseMigrationHead.ts";

const decodeInput = Schema.decodeUnknownEffect(ServerNpmReleaseInput);

const ReleaseIndex = Schema.Array(
  Schema.Struct({
    tag_name: Schema.String,
    draft: Schema.optional(Schema.Boolean),
    prerelease: Schema.optional(Schema.Boolean),
  }),
);
const decodeReleaseIndex = Schema.decodeUnknownEffect(Schema.fromJsonString(ReleaseIndex));
type ReleaseIndex = typeof ReleaseIndex.Type;

/**
 * Hyakki publishes to GitHub releases, not npm, and every release is cut in order from main, so
 * one at least as new as this server knows every migration its database holds.
 */
export function releaseForSpec(
  spec: string,
  releases: ReleaseIndex,
  serverVersion: string,
  databaseMigration: () => number | undefined,
): ServerNpmRelease | null {
  const version =
    spec === "latest" || spec === "nightly"
      ? newestCliReleaseVersion(releases, spec === "latest" ? "stable" : "nightly")
      : releases.some((release) => !release.draft && release.tag_name === `v${spec}`)
        ? spec
        : undefined;
  if (version === undefined) return null;
  const migration =
    compareSemverVersions(version, serverVersion) >= 0 ? databaseMigration() : undefined;
  return migration === undefined ? { version } : { version, databaseMigration: migration };
}

export class NpmRelease extends Context.Service<
  NpmRelease,
  {
    readonly get: (
      input: ServerNpmReleaseInput,
    ) => Effect.Effect<ServerNpmRelease | null, ServerNpmReleaseError>;
  }
>()("hyakki/cloud/npmRelease") {}

const make = Effect.fn("NpmRelease.make")(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const serverConfig = yield* ServerConfig.ServerConfig;
  const failed = (reason: string) => new ServerNpmReleaseError({ reason });
  const listReleases = httpClient
    .execute(
      HttpClientRequest.get(cliReleaseIndexPageUrl(1)).pipe(
        HttpClientRequest.setHeader("Accept", "application/vnd.github+json"),
      ),
    )
    .pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.text),
      Effect.flatMap(decodeReleaseIndex),
      Effect.mapError(() => failed("Could not list Hyakki's GitHub releases.")),
      Effect.timeoutOrElse({
        duration: Duration.seconds(30),
        orElse: () => Effect.fail(failed("Timed out listing Hyakki's GitHub releases.")),
      }),
    );
  return NpmRelease.of({
    get: Effect.fn("NpmRelease.get")(function* (input) {
      const { spec } = yield* decodeInput(input).pipe(
        Effect.mapError(() => failed("Invalid release version or track.")),
      );
      const releases = yield* listReleases;
      return releaseForSpec(spec, releases, packageJson.version, () =>
        databaseMigrationHead(serverConfig.dbPath),
      );
    }),
  });
});

export const layer = Layer.effect(NpmRelease, make());
