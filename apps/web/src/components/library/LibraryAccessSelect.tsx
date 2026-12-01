import { LibraryAccess } from "@hyakki/contracts";
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";

import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

const isLibraryAccess = Schema.is(LibraryAccess);

/** Which parts of the library an agent may read, for Yokai and workflow settings. */
export function LibraryAccessSelect(props: {
  readonly id: string;
  readonly value: LibraryAccess;
  readonly disabled?: boolean;
  readonly onValueChange: (value: LibraryAccess) => void;
}) {
  const gt = useGT();
  const labels: Record<LibraryAccess, string> = {
    none: gt("None"),
    public: gt("Public"),
    private: gt("Private"),
    all: gt("Public and private"),
  };
  return (
    <Select
      value={props.value}
      disabled={props.disabled ?? false}
      onValueChange={(next) => {
        if (isLibraryAccess(next)) props.onValueChange(next);
      }}
    >
      <SelectTrigger id={props.id} size="sm" className="w-auto min-w-40">
        <SelectValue>{labels[props.value]}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {LibraryAccess.literals.map((access) => (
          <SelectItem key={access} value={access}>
            {labels[access]}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
