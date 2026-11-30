import { BackupButton } from "@/components/BackupButton";
import { useFindings } from "@/lib/enhancement.queries";
import { STAGES } from "@/lib/domain";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getV53Duties } from "@/lib/app.functions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { DataTable, DueCell, EmptyRow, StageBadge, StatCard, Td, Th } from "@/components/bits";
import { useAllocations, useAudits, useCompanies, useProfiles, useTasks } from "@/lib/queries";
import { useSession } from "@/lib/session";
import { daysFromToday } from "@/lib/tz";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Portfolio dashboard — AuditNexa" },
      {
        name: "description",
        content:
          "Group Internal Audit portfolio dashboard: company coverage, active audits, overdue items and open tasks.",
      },
      { property: "og:title", content: "Portfolio dashboard — AuditNexa" },
      {
        property: "og:description",
        content: "Company coverage, active audits, overdue items and open tasks.",
      },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { profile } = useSession();
  const companies = useCompanies();
  const audits = useAudits();
  const tasks = useTasks();
  const findings = useFindings();
  const profiles = useProfiles();
  const allocations = useAllocations();
  const dutyPeriod = useMemo(() => {
    const date = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    return {today:date,from:`${date.slice(0,7)}-01`,to:`${date.slice(0,7)}-${new Date(Number(date.slice(0,4)),Number(date.slice(5,7)),0).getDate().toString().padStart(2,"0")}`};
  }, []);
  const routine = useQuery({queryKey:["v53-duties",dutyPeriod.from,dutyPeriod.to],queryFn:()=>getV53Duties({data:{from:dutyPeriod.from,to:dutyPeriod.to}}),retry:false});
  const [companyId, setCompanyId] = useState<string | "all">("all");

  const companyList = companies.data ?? [];
  const auditList = audits.data ?? [];
  const taskList = tasks.data ?? [];

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of profiles.data ?? []) map.set(p.id, p.full_name);
    return map;
  }, [profiles.data]);

  const filteredAudits = useMemo(
    () => (companyId === "all" ? auditList : auditList.filter((a) => a.company_id === companyId)),
    [auditList, companyId],
  );

  const auditIds = new Set(filteredAudits.map((a) => a.id));
  const filteredTasks = taskList.filter((t) => auditIds.has(t.audit_id));
  const filteredFindings = (findings.data ?? []).filter((f) => auditIds.has(f.audit_id));

  const stats = useMemo(() => {
    const open = filteredAudits.filter((a) => a.stage !== "Closed");
    const overdue = open.filter((a) => (daysFromToday(a.target_date) ?? -1) > 0);
    const memberIds = new Set(
      (allocations.data ?? [])
        .filter((a) => companyId === "all" || a.company_id === companyId)
        .map((a) => a.profile_id),
    );
    return {
      companies: companyId === "all" ? companyList.length : 1,
      members: memberIds.size,
      audits: filteredAudits.length,
      active: open.length,
      overdue: overdue.length,
      pending: filteredTasks.filter((t) => t.status === "Pending" || t.status === "In progress")
        .length,
      blocked: filteredTasks.filter((t) => t.status === "Blocked").length,
    };
  }, [filteredAudits, filteredTasks, allocations.data, companyId, companyList.length]);

  const rows = useMemo(
    () =>
      [...filteredAudits].sort((a, b) => {
        const da = daysFromToday(a.target_date) ?? -9999;
        const db = daysFromToday(b.target_date) ?? -9999;
        return db - da;
      }),
    [filteredAudits],
  );

  const loading = companies.isPending || audits.isPending || tasks.isPending;

  return (
    <AppShell
      title="Portfolio dashboard"
      subtitle={
        profile.isAdmin
          ? "Group-wide coverage across every company."
          : "Audits you lead and tasks assigned to you."
      }
      actions={
        <>
          {profile.isAdmin && <BackupButton />}
          <Button asChild variant="outline" size="sm">
            <Link to="/plan" search={{ overdue: false, company: "all" }}>
              Annual plan
            </Link>
          </Button>
        </>
      }
    >
      <div className="mb-5 flex flex-wrap gap-2">
        <button
          onClick={() => setCompanyId("all")}
          className={cn(
            "rounded-md border px-3 py-1.5 text-sm transition-colors",
            companyId === "all"
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          {profile.isAdmin ? "Whole group" : "All my companies"}
        </button>
        {companyList.map((c) => (
          <button
            key={c.id}
            onClick={() => setCompanyId(c.id)}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm transition-colors",
              companyId === c.id
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {c.name} <span className="text-xs opacity-70">({c.code})</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Companies" value={stats.companies} />
        <StatCard label="Members" value={stats.members} hint="Allocated" />
        <StatCard label="Audits" value={stats.audits} />
        <StatCard label="Active" value={stats.active} tone="success" hint="Not closed" />
        <Link
          to="/plan"
          search={{ overdue: true, company: companyId }}
          className="rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary hover:opacity-80"
        >
          <StatCard
            label="Overdue reports →"
            value={stats.overdue}
            tone="danger"
            hint="Click to view overdue audits"
          />
        </Link>
        <StatCard
          label="Open items"
          value={stats.pending + stats.blocked}
          tone={stats.blocked > 0 ? "warning" : "default"}
          hint={`${stats.blocked} blocked`}
        />
      </div>

      <section className="mt-6 rounded-lg border border-border bg-card p-5" aria-label="Daily duty management overview">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-semibold">Daily Duty Management overview</h2><p className="text-sm text-muted-foreground">V53 assigned duties, recorded work and exceptions · Sri Lanka time · selected company</p></div>
          <Button asChild variant="outline" size="sm"><Link to="/routine-work">Open Daily Duty Management</Link></Button>
        </div>
        {routine.isPending ? <p className="mt-3 text-sm text-muted-foreground">Loading daily duties…</p> : routine.isError ?
          <p className="mt-3 text-sm text-destructive">V53 duty data could not be loaded. Check the duty module and your access permissions.</p> : (() => {
            const rosters = (routine.data?.rosters ?? []).filter(r => r.active && (companyId === "all" || r.company_id === companyId));
            const activeRosterIds = new Set(rosters.map(r => r.id));
            const records = (routine.data?.records ?? []).filter(r => activeRosterIds.has(r.roster_id));
            const today = dutyPeriod.today;
            const from = dutyPeriod.from;
            const to = dutyPeriod.to;
            // A scheduled occurrence is one roster on one applicable weekday. One-time rosters have matching effective_from/to.
            let assignedMonth = 0;
            let assignedToday = 0;
            for (const r of rosters) {
              if (!r.active) continue;
              for (let day = new Date(`${from}T12:00:00Z`); day <= new Date(`${to}T12:00:00Z`); day.setUTCDate(day.getUTCDate()+1)) {
                const date = day.toISOString().slice(0,10);
                if (date < r.effective_from || (r.effective_to && date > r.effective_to) || day.getUTCDay() !== r.weekday) continue;
                assignedMonth++;
                if (date === today) assignedToday++;
              }
            }
            const completed = records.filter(r => r.submitted_at && r.status === "Completed");
            const exceptions = records.filter(r => r.status === "Exception noted" || Boolean(r.exceptions?.trim()));
            const minutes = records.filter(r => Boolean(r.submitted_at)).reduce((sum,r) => sum + (Number((r.details as Record<string,unknown> | null)?.duration_minutes) || 0),0);
            return <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <StatCard label="Assigned today" value={assignedToday} hint="Today's shifts" />
              <StatCard label="Completed today" value={completed.filter(r => r.shift_date === today).length} tone="success" hint="Submitted duties" />
              <StatCard label="Monthly assignments" value={assignedMonth} hint="Scheduled shifts" />
              <StatCard label="Completed this month" value={completed.length} tone="success" hint="Submitted duties" />
              <StatCard label="Exceptions" value={exceptions.length} tone="warning" hint="Current month" />
              <StatCard label="Hours recorded" value={(minutes/60).toFixed(2)} hint="Submitted duties · current month" />
            </div>;
          })()}
        {(routine.data?.rosters ?? []).some(r => !r.company_id) && <p className="mt-3 text-xs text-amber-700">Some historical duty assignments have not been mapped to a company. Administrators can map them in Daily Duty Management; unmapped records are excluded from company-specific KPIs.</p>}
      </section>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <CompletionRing
          label="Audits completed"
          completed={filteredAudits.filter((a) => a.stage === "Closed").length}
          total={filteredAudits.length}
        />
        <CompletionRing
          label="Tasks completed"
          completed={filteredTasks.filter((t) => t.status === "Completed").length}
          total={filteredTasks.length}
        />
        <div className="data-panel p-5">
          <h2 className="font-semibold">Audit stage distribution</h2>
          <div className="mt-3 space-y-2">
            {STAGES.filter((stage) => filteredAudits.some((a) => a.stage === stage)).map(
              (stage) => {
                const count = filteredAudits.filter((a) => a.stage === stage).length;
                return (
                  <div key={stage}>
                    <div className="flex justify-between text-xs">
                      <span>{stage}</span>
                      <span>{count}</span>
                    </div>
                    <div className="mt-1 h-2 rounded bg-secondary">
                      <div
                        className="h-2 rounded bg-primary"
                        style={{ width: `${(count / filteredAudits.length) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              },
            )}
            {filteredAudits.length === 0 && (
              <p className="text-sm text-muted-foreground">No audits in this selection.</p>
            )}
          </div>
        </div>
      </div>
      <div className="data-panel mt-4 p-5">
        <h2 className="mb-3 font-semibold">Completion by company</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {companyList
            .filter((c) => companyId === "all" || c.id === companyId)
            .map((c) => {
              const list = filteredAudits.filter((a) => a.company_id === c.id);
              const closed = list.filter((a) => a.stage === "Closed").length;
              const percent = list.length ? Math.round((closed / list.length) * 100) : 0;
              return (
                <div key={c.id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{c.name}</span>
                    <span>
                      {percent}% completed ({closed}/{list.length})
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${c.name} completion`}
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-3 rounded bg-secondary"
                  >
                    <div className="h-3 rounded bg-primary" style={{ width: `${percent}%` }} />
                  </div>
                </div>
              );
            })}
        </div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <CompletionRing
          label="Verified findings closed"
          completed={filteredFindings.filter((f) => f.status === "Closed").length}
          total={filteredFindings.length}
        />
        <StatCard
          label="Open findings"
          value={filteredFindings.filter((f) => f.status !== "Closed").length}
        />
        <StatCard
          label="Overdue actions"
          tone="danger"
          value={
            filteredFindings.filter(
              (f) => f.status !== "Closed" && (daysFromToday(f.due_date) ?? 0) > 0,
            ).length
          }
        />
      </div>
      <Link className="mt-4 inline-block text-sm text-primary underline" to="/management">
        Findings, workload and management reports →
      </Link>
      <h2 className="mb-3 mt-8 text-sm font-semibold">Audit status</h2>
      <DataTable>
        <thead className="border-b border-border bg-secondary/40">
          <tr>
            <Th>Code</Th>
            <Th>Audit</Th>
            <Th>Company</Th>
            <Th>Stage</Th>
            <Th>Lead</Th>
            <Th>Lifecycle progress</Th>
            <Th>Target date</Th>
            <Th>Open / blocked</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {loading ? (
            <EmptyRow colSpan={8}>Loading audits…</EmptyRow>
          ) : rows.length === 0 ? (
            <EmptyRow colSpan={8}>
              No audits yet.{" "}
              {profile.isAdmin ? (
                <Link to="/audits" className="text-primary underline">
                  Create the first audit
                </Link>
              ) : (
                "Nothing has been assigned to you."
              )}
            </EmptyRow>
          ) : (
            rows.map((a) => {
              const t = taskList.filter((x) => x.audit_id === a.id);
              const open = t.filter((x) => x.status !== "Completed").length;
              const blocked = t.filter((x) => x.status === "Blocked").length;
              const company = companyList.find((c) => c.id === a.company_id);
              return (
                <tr key={a.id} className="hover:bg-secondary/30">
                  <Td className="font-mono text-xs text-primary">{a.code}</Td>
                  <Td>
                    <Link
                      to="/audits/$auditId"
                      params={{ auditId: a.id }}
                      className="font-medium hover:underline"
                    >
                      {a.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {a.year} · Q{a.quarter} · {a.priority}
                    </p>
                  </Td>
                  <Td>{company?.name ?? "—"}</Td>
                  <Td>
                    <StageBadge stage={a.stage} />
                  </Td>
                  <Td>
                    {a.lead_profile_id ? (nameById.get(a.lead_profile_id) ?? "Assigned") : "—"}
                  </Td>
                  <Td>
                    <div className="min-w-32 text-xs">
                      {Math.round((STAGES.indexOf(a.stage) / (STAGES.length - 1)) * 100)}% completed
                    </div>
                    <div className="mt-1 h-2 rounded bg-secondary">
                      <div
                        className="h-2 rounded bg-primary"
                        style={{
                          width: `${(STAGES.indexOf(a.stage) / (STAGES.length - 1)) * 100}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Based on lifecycle stage</p>
                  </Td>
                  <Td>
                    <DueCell date={a.target_date} closed={a.stage === "Closed"} />
                  </Td>
                  <Td>
                    <span className={open > 0 ? "font-medium" : "text-muted-foreground"}>
                      {open}
                    </span>
                    {blocked > 0 ? (
                      <span className="ml-2 text-destructive">{blocked} blocked</span>
                    ) : null}
                  </Td>
                </tr>
              );
            })
          )}
        </tbody>
      </DataTable>
    </AppShell>
  );
}

function CompletionRing({
  label,
  completed,
  total,
}: {
  label: string;
  completed: number;
  total: number;
}) {
  const percent = total ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="data-panel flex flex-col items-center p-5">
      <h2 className="font-semibold">{label}</h2>
      <div className="relative my-4 h-36 w-36">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle
            cx="50"
            cy="50"
            r="42"
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            className="text-secondary"
          />
          <circle
            cx="50"
            cy="50"
            r="42"
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            pathLength="100"
            strokeDasharray={`${percent} 100`}
            className="text-primary"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-3xl font-semibold">
          {percent}%
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {completed} of {total} completed
      </p>
    </div>
  );
}
