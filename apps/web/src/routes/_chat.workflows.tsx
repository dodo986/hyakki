import { splitsSurrogatePair } from "@hyakki/shared/assistantCitations";
import { createFileRoute } from "@tanstack/react-router";

import { readWorkflowPane } from "../components/workflows/workflowPane.logic";
import { isWorkflowTemplateId } from "../components/workflows/workflowTemplates";
import { WorkflowsPage, type WorkflowsSearch } from "../components/workflows/WorkflowsPage";

const sliceParam = (value: string) => value.slice(0, splitsSurrogatePair(value, 200) ? 199 : 200);

export const Route = createFileRoute("/_chat/workflows")({
  validateSearch: (raw: Record<string, unknown>): WorkflowsSearch => ({
    ...(typeof raw.env === "string" && raw.env ? { env: sliceParam(raw.env) } : {}),
    ...(typeof raw.run === "string" && raw.run ? { run: sliceParam(raw.run) } : {}),
    ...readWorkflowPane(raw.pane, raw.tab),
    ...(raw.definitions === true || raw.definitions === "true" ? { definitions: true } : {}),
    ...(raw.builder === true || raw.builder === "true" ? { builder: true } : {}),
    ...(raw.canvasWindow === true || raw.canvasWindow === "true" ? { canvasWindow: true } : {}),
    ...(typeof raw.yokai === "string" && raw.yokai ? { yokai: sliceParam(raw.yokai) } : {}),
    ...(typeof raw.file === "string" && raw.file ? { file: sliceParam(raw.file) } : {}),
    ...(typeof raw.template === "string" && isWorkflowTemplateId(raw.template)
      ? { template: raw.template }
      : {}),
    ...(raw.runs === true || raw.runs === "true" ? { runs: true } : {}),
  }),
  component: WorkflowsPage,
});
