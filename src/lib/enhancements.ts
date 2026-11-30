import type { Database } from "@/integrations/supabase/types";
export type Finding = Database["public"]["Tables"]["findings"]["Row"];
export type Schedule = Database["public"]["Tables"]["stage_schedules"]["Row"];
export type Notification = Database["public"]["Tables"]["notifications"]["Row"];
export const FINDING_STATUSES = ["Open", "In progress", "Pending verification", "Closed"] as const;
export const RATINGS = ["Low", "Medium", "High", "Critical"] as const;
export const BACKUP_TABLES = [
  "companies",
  "profiles",
  "user_roles",
  "member_company_allocations",
  "audits",
  "tasks",
  "documents",
  "feedback",
  "audit_events",
  "findings",
  "stage_schedules",
  "notifications",
  "system_events",
] as const;
export function csvText(rows: Record<string, unknown>[], columns?: string[]) {
  const keys = columns ?? [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const cell = (v: unknown) => {
    const raw = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return '"' + (/^[=+@\-\t\r]/.test(raw) ? "'" + raw : raw).replace(/"/g, '""') + '"';
  };
  return (
    "\uFEFF" +
    [keys.map(cell).join(","), ...rows.map((row) => keys.map((k) => cell(row[k])).join(","))].join(
      "\r\n",
    )
  );
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function exportRows(rows: Record<string, unknown>[], name: string) {
  downloadBlob(new Blob([csvText(rows)], { type: "text/csv;charset=utf-8" }), name + ".csv");
}
