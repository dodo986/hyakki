import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { environmentServerConfigsAtom } from "./server";
import { yokaiThreadProfiles, type YokaiThreadProfile } from "./yokai-thread-profiles.logic";

let previous = new Map<string, YokaiThreadProfile>();
const yokaiThreadProfilesAtom = Atom.make((get) => {
  const next = yokaiThreadProfiles(get(environmentServerConfigsAtom));
  if (
    previous.size === next.size &&
    [...next].every(([key, profile]) => {
      const prior = previous.get(key);
      return (
        prior?.id === profile.id &&
        prior?.name === profile.name &&
        prior.role === profile.role &&
        prior.chatColor === profile.chatColor
      );
    })
  )
    return previous;
  previous = next;
  return next;
}).pipe(Atom.withLabel("mobile-yokai-thread-profiles"));

export function useYokaiThreadProfiles() {
  return useAtomValue(yokaiThreadProfilesAtom);
}
