import { T } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

const COLLAPSED_ROWS = 6;

function MarketplaceTile({ children }: { readonly children: ReactNode }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground/5 text-foreground">
      {children}
    </span>
  );
}

export function MarketplaceRow({
  icon,
  name,
  description,
  action,
}: {
  readonly icon: ReactNode;
  readonly name: string;
  readonly description: string;
  readonly action: ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-3 rounded-xl px-2 py-2 hover:bg-accent/50">
      <MarketplaceTile>{icon}</MarketplaceTile>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block truncate text-xs text-muted-foreground">{description}</span>
      </span>
      {action}
    </li>
  );
}

/** A titled grid of rows; the rows past the first few wait behind "See all". */
export function MarketplaceSection({
  title,
  rows,
}: {
  readonly title: string;
  readonly rows: readonly ReactNode[];
}) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  return (
    <section className="mt-6 border-t border-border/60 pt-6" aria-label={title}>
      <div className="mb-2 flex items-center justify-between px-2">
        <h3 className="text-sm font-medium">
          {title} <span className="text-muted-foreground">{rows.length}</span>
        </h3>
        {rows.length > COLLAPSED_ROWS ? (
          <button
            type="button"
            className="flex items-center text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setAll(!all)}
          >
            {all ? <T>Show less</T> : <T>See all</T>}
            <ChevronRightIcon className={`size-3.5 ${all ? "rotate-90" : ""}`} />
          </button>
        ) : null}
      </div>
      <ul className="grid gap-x-4 sm:grid-cols-2">{all ? rows : rows.slice(0, COLLAPSED_ROWS)}</ul>
    </section>
  );
}
