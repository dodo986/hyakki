import * as Option from "effect/Option";

export type JoinPath = (first: string, ...segments: string[]) => string;

function normalizeConfiguredBaseDir(hyakkiHome: Option.Option<string>): Option.Option<string> {
  if (Option.isNone(hyakkiHome)) {
    return Option.none();
  }
  const trimmed = hyakkiHome.value.trim();
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none();
}

export function resolveDesktopBaseDir(input: {
  readonly homeDirectory: string;
  readonly joinPath: JoinPath;
  readonly hyakkiHome: Option.Option<string>;
}): string {
  return Option.getOrElse(normalizeConfiguredBaseDir(input.hyakkiHome), () =>
    input.joinPath(input.homeDirectory, ".hyakki"),
  );
}

export function resolveDesktopStateDir(input: {
  readonly baseDir: string;
  readonly isDevelopment: boolean;
  readonly joinPath: JoinPath;
  readonly hyakkiHome: Option.Option<string>;
}): string {
  const useDevSubdir =
    input.isDevelopment && Option.isNone(normalizeConfiguredBaseDir(input.hyakkiHome));
  return input.joinPath(input.baseDir, useDevSubdir ? "dev" : "userdata");
}
