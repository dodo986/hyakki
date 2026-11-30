import { GhostIcon } from "lucide-react";

export function YokaiAvatar({
  color,
  size = "sidebar",
}: {
  color?: string | null;
  size?: "sidebar" | "list";
}) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-muted ${size === "list" ? "size-10" : "size-9"}`}
      style={
        color
          ? { color, backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)` }
          : undefined
      }
    >
      <GhostIcon className={size === "list" ? "size-5" : "size-4"} />
    </span>
  );
}
