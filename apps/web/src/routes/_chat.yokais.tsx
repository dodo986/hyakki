import { createFileRoute } from "@tanstack/react-router";
import { YokaisPage, type YokaisSearch } from "../components/yokai/YokaisPage";

export const Route = createFileRoute("/_chat/yokais")({
  validateSearch: (raw: Record<string, unknown>): YokaisSearch =>
    raw.view === "teams" ? { view: "teams" } : {},
  component: YokaisPage,
});
