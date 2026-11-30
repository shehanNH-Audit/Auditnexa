export const STAGES = [
  "Planned",
  "Planning",
  "Program review",
  "Fieldwork",
  "Review",
  "Draft report",
  "Report review",
  "Management response",
  "Final report",
  "Follow-up",
  "Closed",
] as const;

export type Stage = (typeof STAGES)[number];

export const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TASK_STATUSES = ["Pending", "In progress", "Blocked", "Completed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const DOC_KINDS = [
  "program",
  "working_paper",
  "draft_report",
  "final_report",
  "other",
] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export const DOC_KIND_LABELS: Record<DocKind, string> = {
  program: "Audit program",
  working_paper: "Working paper",
  draft_report: "Draft report",
  final_report: "Final report",
  other: "Other document",
};

export const DOC_STATUSES = ["Pending review", "Approved", "Rejected"] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

export const OPEN_STAGES: Stage[] = STAGES.filter((s) => s !== "Closed") as Stage[];

export function nextStage(current: Stage): Stage | null {
  const i = STAGES.indexOf(current);
  if (i < 0 || i === STAGES.length - 1) return null;
  return STAGES[i + 1] ?? null;
}

export function stageIndex(stage: Stage): number {
  return STAGES.indexOf(stage);
}

