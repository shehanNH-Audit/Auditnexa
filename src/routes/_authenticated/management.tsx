import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/bits";
import { BackupButton } from "@/components/BackupButton";
import { useAudits, useCompanies, useProfiles, useTasks } from "@/lib/queries";
import {
  useFindings,
  useSchedules,
  useNotifications,
  useSystemEvents,
} from "@/lib/enhancement.queries";
import { useSession } from "@/lib/session";
import { daysFromToday, formatDate, formatDateTime } from "@/lib/tz";
import { STAGES } from "@/lib/domain";
import { exportRows, RATINGS } from "@/lib/enhancements";
import { exportExcel } from "@/lib/excel";
import { markNotificationRead } from "@/lib/enhancements.functions";
import { toast } from "sonner";
export const Route = createFileRoute("/_authenticated/management")({ component: Management });
function Management() {
  const { profile } = useSession();
  const audits = useAudits();
  const companies = useCompanies();
  const profiles = useProfiles();
  const tasks = useTasks();
  const findings = useFindings();
  const schedules = useSchedules();
  const notifications = useNotifications();
  const systemEvents = useSystemEvents();
  const qc = useQueryClient();
  const markRead = useServerFn(markNotificationRead);
  const [tab, setTab] = useState("findings");
  const [company, setCompany] = useState("all");
  const [year, setYear] = useState("all");
  const [member, setMember] = useState("all");
  const [stage, setStage] = useState("all");
  const [risk, setRisk] = useState("all");
  const [status, setStatus] = useState("all");
  const rows = (audits.data ?? []).filter(
    (a) =>
      (company === "all" || a.company_id === company) &&
      (year === "all" || String(a.year) === year) &&
      (stage === "all" || a.stage === stage) &&
      (member === "all" ||
        a.lead_profile_id === member ||
        (tasks.data ?? []).some((t) => t.audit_id === a.id && t.assignee_profile_id === member) ||
        (findings.data ?? []).some((f) => f.audit_id === a.id && f.assignee_profile_id === member)),
  );
  const ids = new Set(rows.map((a) => a.id));
  const fs = (findings.data ?? []).filter(
    (f) =>
      ids.has(f.audit_id) &&
      (tab !== "findings" || risk === "all" || f.risk_rating === risk) &&
      (tab !== "findings" || status === "all" || f.status === status) &&
      (member === "all" || f.assignee_profile_id === member),
  );
  const ss = (schedules.data ?? []).filter((s) => ids.has(s.audit_id));
  const ts = (tasks.data ?? []).filter((t) => ids.has(t.audit_id));
  const companyName = (id: string) => (companies.data ?? []).find((c) => c.id === id)?.name ?? "";
  const memberName = (id: string | null) =>
    (profiles.data ?? []).find((p) => p.id === id)?.full_name ?? "";
  const workload = (profiles.data ?? [])
    .filter(
      (p) =>
        !p.revoked_at &&
        (profile.isAdmin || p.id === profile.id) &&
        (member === "all" || p.id === member),
    )
    .map((p) => {
      const owned = ts.filter((t) => t.assignee_profile_id === p.id);
      const done = owned.filter((t) => t.status === "Completed").length;
      return {
        Member: p.full_name,
        "Lead audits": rows.filter((a) => a.lead_profile_id === p.id && a.stage !== "Closed")
          .length,
        "Open tasks": owned.length - done,
        "Overdue tasks": owned.filter(
          (t) => t.status !== "Completed" && (daysFromToday(t.due_date) ?? 0) > 0,
        ).length,
        "Open findings": fs.filter((f) => f.assignee_profile_id === p.id && f.status !== "Closed")
          .length,
        "Task completion %": owned.length ? Math.round((done / owned.length) * 100) : 0,
        "Budget staff days": rows
          .filter((a) => a.lead_profile_id === p.id)
          .reduce((n, a) => n + Number(a.estimated_staff_days), 0),
      };
    });
  const reportRows = rows.map((a) => ({
    Company: companyName(a.company_id),
    Year: a.year,
    Quarter: a.quarter,
    Code: a.code,
    Audit: a.title,
    Area: a.area,
    Lead: memberName(a.lead_profile_id),
    Stage: a.stage,
    "Risk score": a.risk_assessed ? a.risk_score : null,
    "Frequency months": a.frequency_months,
    "Budget staff days": a.estimated_staff_days,
    "Planned start": a.planned_start,
    "Target date": a.target_date,
    "Reviewed date": a.reviewed_date,
    "Comments received date": a.comments_received_date,
    "Follow up date": a.follow_up_date,
    "Closure meeting date": a.closure_meeting_date,
    "Report issued date": a.report_issued_date,
    "BAC presentation date": a.bac_presented_date,
    "Actual closure": a.closed_at,
    "Open findings": fs.filter((f) => f.audit_id === a.id && f.status !== "Closed").length,
  }));
  const findingRows = fs.map((f) => ({
    Company: companyName(rows.find((a) => a.id === f.audit_id)!.company_id),
    Audit: rows.find((a) => a.id === f.audit_id)!.code,
    Title: f.title,
    Description: f.description,
    Risk: f.risk_rating,
    Category: f.category,
    Department: f.department,
    Repeat: f.repeat_finding,
    Owner: f.action_owner,
    Auditor: memberName(f.assignee_profile_id),
    Response: f.management_response,
    Action: f.agreed_action,
    Due: f.due_date,
    Status: f.status,
    Evidence: f.closure_evidence,
    Closed: f.closed_at,
  }));
  const scheduleRows = ss.map((s) => ({
    Audit: rows.find((a) => a.id === s.audit_id)?.code,
    Stage: s.stage,
    "Planned start": s.planned_start,
    Target: s.target_date,
    "Actual start": s.actual_start,
    "Actual end": s.actual_end,
    "Overdue days": s.actual_end ? 0 : Math.max(0, daysFromToday(s.target_date) ?? 0),
  }));
  const exported =
    tab === "findings"
      ? findingRows
      : tab === "workload"
        ? workload
        : tab === "deadlines"
          ? scheduleRows
          : reportRows;
  const loading = audits.isPending || findings.isPending || tasks.isPending;
  const error = [audits, findings, tasks, schedules].find((q) => q.isError)?.error;
  const tabs = profile.isAdmin
    ? ["findings", "deadlines", "workload", "risk plan", "BAC", "reminders", "history & backup"]
    : ["findings", "deadlines", "workload", "reminders"];
  const filter = (
    label: string,
    value: string,
    set: (s: string) => void,
    options: { value: string; label: string }[],
  ) => (
    <label className="text-xs">
      {label}
      <select
        className="mt-1 block rounded border bg-background p-2 text-sm"
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        <option value="all">All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <AppShell
      title="Audit management"
      subtitle="Findings, deadlines, workload, reporting and backup."
      actions={
        !["reminders", "history & backup"].includes(tab) ? (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={loading || !!error || !exported.length}
              onClick={() => exportRows(exported, "audit-" + tab.replace(/ /g, "-"))}
            >
              CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={loading || !!error || !exported.length}
              onClick={() =>
                void exportExcel(exported, "audit-" + tab.replace(/ /g, "-")).catch((e) =>
                  toast.error(e.message),
                )
              }
            >
              Excel
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="mb-5 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t}
            size="sm"
            variant={tab === t ? "default" : "outline"}
            onClick={() => setTab(t)}
          >
            {t === "BAC" ? "BAC dashboard" : t.charAt(0).toUpperCase() + t.slice(1)}
          </Button>
        ))}
      </div>
      {!["reminders", "history & backup"].includes(tab) && (
        <div className="mb-5 flex flex-wrap gap-3">
          {filter(
            "Company",
            company,
            setCompany,
            (companies.data ?? []).map((c) => ({ value: c.id, label: c.name })),
          )}
          {filter(
            "Year",
            year,
            setYear,
            [...new Set((audits.data ?? []).map((a) => a.year))]
              .sort()
              .map((y) => ({ value: String(y), label: String(y) })),
          )}
          {filter(
            "Member",
            member,
            setMember,
            (profiles.data ?? []).map((p) => ({ value: p.id, label: p.full_name })),
          )}
          {filter(
            "Stage",
            stage,
            setStage,
            STAGES.map((s) => ({ value: s, label: s })),
          )}
          {tab === "findings" && (
            <>
              {filter(
                "Risk",
                risk,
                setRisk,
                RATINGS.map((r) => ({ value: r, label: r })),
              )}
              {filter(
                "Finding status",
                status,
                setStatus,
                ["Open", "In progress", "Pending verification", "Closed"].map((s) => ({
                  value: s,
                  label: s,
                })),
              )}
            </>
          )}
        </div>
      )}
      {error && <p className="mb-4 text-destructive">Unable to load reports: {error.message}</p>}
      {loading && <p>Loading…</p>}
      {tab === "findings" && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <StatCard label="Total findings" value={fs.length} />
            <StatCard
              label="Open findings"
              value={fs.filter((f) => f.status !== "Closed").length}
            />
            <StatCard
              label="Verified closure"
              value={`${fs.length ? Math.round((fs.filter((f) => f.status === "Closed").length / fs.length) * 100) : 0}%`}
            />
          </div>
          <ReportTable rows={findingRows} />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Distribution
              title="Findings by risk"
              values={RATINGS.map((r) => [r, fs.filter((f) => f.risk_rating === r).length])}
            />
            <Distribution
              title="Findings by department"
              values={[...new Set(fs.map((f) => f.department || "Unspecified"))].map((d) => [
                d,
                fs.filter((f) => (f.department || "Unspecified") === d).length,
              ])}
            />
          </div>
          <p className="mt-4 text-sm">Open an audit below to add or update findings.</p>
        </>
      )}
      {tab === "deadlines" && <ReportTable rows={scheduleRows} />}
      {tab === "workload" && <ReportTable rows={workload} />}
      {tab === "risk plan" && (
        <>
          <p className="mb-3 text-sm">
            Set risk scores, audit frequency and staff-day budgets in each audit. Scores currently
            use a 1–25 scale.
          </p>
          <ReportTable
            rows={[...reportRows].sort(
              (a, b) => Number(b["Risk score"] ?? 0) - Number(a["Risk score"] ?? 0),
            )}
          />
        </>
      )}
      {tab === "BAC" && (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            <StatCard
              label="Reports issued"
              value={rows.filter((a) => a.report_issued_date).length}
            />
            <StatCard
              label="Presented to BAC"
              value={rows.filter((a) => a.bac_presented_date).length}
            />
            <StatCard
              label="Significant open findings"
              value={
                fs.filter(
                  (f) => ["High", "Critical"].includes(f.risk_rating) && f.status !== "Closed",
                ).length
              }
            />
            <StatCard label="Repeat findings" value={fs.filter((f) => f.repeat_finding).length} />
          </div>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <StatCard
              label="Overdue corrective actions"
              tone="danger"
              value={
                fs.filter((f) => f.status !== "Closed" && (daysFromToday(f.due_date) ?? 0) > 0)
                  .length
              }
            />
            <StatCard
              label="Reports awaiting BAC"
              value={rows.filter((a) => a.report_issued_date && !a.bac_presented_date).length}
            />
          </div>
          <ReportTable rows={reportRows} />
        </>
      )}
      {tab === "reminders" && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Daily in-app reminders at 8:00 a.m. Sri Lanka time. Due within seven days; overdue items
            escalate to administrators.
          </p>
          {notifications.isError && (
            <p className="text-destructive">{notifications.error.message}</p>
          )}
          {(notifications.data ?? []).map((n) => (
            <div key={n.id} className="data-panel flex flex-wrap justify-between gap-3 p-4">
              <div>
                <p>{n.message}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(n.created_at)}
                  {n.read_at ? " · Read" : ""}
                </p>
                {n.audit_id && (
                  <Link
                    className="text-sm text-primary underline"
                    to="/audits/$auditId"
                    params={{ auditId: n.audit_id }}
                  >
                    Open audit
                  </Link>
                )}
              </div>
              {!n.read_at && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void markRead({ data: { id: n.id } })
                      .then(() => qc.invalidateQueries({ queryKey: ["notifications"] }))
                      .catch((e) => toast.error(e.message))
                  }
                >
                  Mark read
                </Button>
              )}
            </div>
          ))}
          {notifications.data?.length === 0 && <p>No reminders yet.</p>}
        </div>
      )}
      {tab === "history & backup" && profile.isAdmin && (
        <div className="space-y-4">
          <div className="data-panel p-5">
            <h2 className="mb-3 font-semibold">Complete audit backup</h2>
            <p className="mb-4 text-sm">
              Download all audit programs, working papers, draft and final reports, every registered
              version, records and history in one ZIP. Keep the app quiet while exporting.
            </p>
            <BackupButton />
            <p className="mt-3 text-xs text-muted-foreground">
              Includes JSON, CSV and file checksums. Save the archive securely. This is an export;
              restoring it requires a controlled administrator import.
            </p>
          </div>
          <h2 className="font-semibold">System and backup history</h2>
          {systemEvents.isError && <p className="text-destructive">{systemEvents.error.message}</p>}
          <ReportTable
            rows={(systemEvents.data ?? []).map((e) => ({
              Date: formatDateTime(e.created_at),
              Actor: memberName(e.actor_profile_id) || "System",
              Event: e.event_type,
              Details: JSON.stringify(e.details),
            }))}
          />
          <p className="text-sm">
            Audit-specific history appears in each audit’s History tab and is included in backups.
          </p>
        </div>
      )}
      {!["reminders", "history & backup"].includes(tab) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {rows.map((a) => (
            <Link
              key={a.id}
              to="/audits/$auditId"
              params={{ auditId: a.id }}
              className="rounded border px-3 py-2 text-sm text-primary hover:underline"
            >
              {a.code} · {a.title}
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
function ReportTable({ rows }: { rows: Record<string, unknown>[] }) {
  const keys = useMemo(() => [...new Set(rows.flatMap((r) => Object.keys(r)))], [rows]);
  if (!rows.length)
    return (
      <p className="data-panel p-5 text-sm text-muted-foreground">
        No records match this selection.
      </p>
    );
  return (
    <div className="data-panel overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k} className="whitespace-nowrap border-b p-3 text-left">
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {keys.map((k) => (
                <td key={k} className="max-w-xs border-b p-3">
                  {r[k] == null ? "—" : String(r[k])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Distribution({ title, values }: { title: string; values: [string, number][] }) {
  const total = values.reduce((n, [, v]) => n + v, 0);
  return (
    <div className="data-panel p-5">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {values.map(([label, count]) => (
        <div key={label} className="mt-2">
          <div className="flex justify-between text-sm">
            <span>{label}</span>
            <span>{count}</span>
          </div>
          <div className="mt-1 h-3 rounded bg-secondary">
            <div
              className="h-3 rounded bg-primary"
              style={{ width: `${total ? (count / total) * 100 : 0}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
