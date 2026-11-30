import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { daysFromToday, dueTone, formatDate } from "@/lib/tz";
import type { Stage, TaskStatus } from "@/lib/domain";
import { stageIndex, STAGES } from "@/lib/domain";

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "warning" | "danger" | "success";
}) {
  const toneClass =
    tone === "danger"
      ? "text-destructive"
      : tone === "warning"
        ? "text-warning"
        : tone === "success"
          ? "text-success"
          : "text-foreground";
  return (
    <div className="data-panel p-4">
      <p className="field-label">{label}</p>
      <p className={cn("mt-2 text-2xl font-semibold tabular-nums", toneClass)}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function StageBadge({ stage }: { stage: Stage }) {
  const i = stageIndex(stage);
  const cls =
    stage === "Closed"
      ? "bg-success/12 text-success"
      : i >= 8
        ? "bg-primary/12 text-primary"
        : i >= 3
          ? "bg-accent text-accent-foreground"
          : "bg-secondary text-secondary-foreground";
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", cls)}>
      {stage}
    </span>
  );
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const cls =
    status === "Completed"
      ? "bg-success/12 text-success"
      : status === "Blocked"
        ? "bg-destructive/12 text-destructive"
        : status === "In progress"
          ? "bg-primary/12 text-primary"
          : "bg-secondary text-secondary-foreground";
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", cls)}>
      {status}
    </span>
  );
}

export function DueCell({ date, closed }: { date: string | null; closed: boolean }) {
  const tone = dueTone(date, closed);
  const diff = daysFromToday(date);
  const cls =
    tone === "overdue"
      ? "text-destructive font-medium"
      : tone === "soon"
        ? "text-warning font-medium"
        : "text-foreground";
  return (
    <span className={cls}>
      {formatDate(date)}
      {tone === "overdue" && diff !== null ? (
        <span className="ml-1 text-xs">({diff}d overdue)</span>
      ) : null}
      {tone === "soon" && diff !== null ? (
        <span className="ml-1 text-xs">({Math.abs(diff)}d left)</span>
      ) : null}
    </span>
  );
}

export function StageTrack({ stage }: { stage: Stage }) {
  const current = stageIndex(stage);
  return (
    <ol className="flex flex-wrap gap-1.5">
      {STAGES.map((s, i) => (
        <li
          key={s}
          className={cn(
            "rounded px-2 py-1 text-[11px]",
            i < current && "bg-primary/10 text-primary",
            i === current && "bg-primary text-primary-foreground font-medium",
            i > current && "bg-muted text-muted-foreground",
          )}
        >
          {s}
        </li>
      ))}
    </ol>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center text-sm text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

export function Th({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <th className={cn("whitespace-nowrap px-4 py-2.5 text-left field-label", className)}>
      {children}
    </th>
  );
}

export function Td({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={cn("px-4 py-3 align-middle text-sm", className)}>{children}</td>;
}

export function DataTable({ children }: { children: ReactNode }) {
  return (
    <div className="data-panel overflow-x-auto">
      <table className="w-full border-collapse bg-card">{children}</table>
    </div>
  );
}

