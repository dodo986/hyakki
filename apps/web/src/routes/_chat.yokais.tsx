import { createFileRoute } from "@tanstack/react-router";
import { YokaisPage } from "../components/yokai/YokaisPage";

export const Route = createFileRoute("/_chat/yokais")({ component: YokaisPage });
