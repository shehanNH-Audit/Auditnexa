import { supabase } from "@/integrations/supabase/client";
import { AuditUniverseV52 } from "@/components/AuditUniverseV52";
import { MILESTONES } from "@/lib/milestones";
import { daysFromToday } from "@/lib/tz";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { DataTable, DueCell, EmptyRow, StageBadge, Td, Th } from "@/components/bits";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAudits, useCompanies, useProfiles } from "@/lib/queries";
import { formatDate } from "@/lib/tz";

export const Route = createFileRoute("/_authenticated/plan")({
  head: () => ({
    meta: [
      { title: "Annual audit plan — AuditNexa" },
      {
        name: "description",
        content:
          "Filter the annual internal audit plan by company and year and export it as a CSV file.",
      },
      { property: "og:title", content: "Annual audit plan — AuditNexa" },
      {
        property: "og:description",
        content: "Filter the annual internal audit plan by company and year and export to CSV.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    overdue: search["overdue"] === true || search["overdue"] === "true",
    company: typeof search["company"] === "string" ? search["company"] : "all",
  }),
  component: PlanPage,
});

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const text = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${text.replace(/"/g, '""')}"`;
}

function PlanPage() {
  const companies = useCompanies();
  const audits = useAudits();
  const profiles = useProfiles();

  const search = Route.useSearch();
  const [companyId, setCompanyId] = useState(search["company"]);
  const [overdueOnly, setOverdueOnly] = useState(search["overdue"]);
  const [year, setYear] = useState("all");
  const [coverageFilter, setCoverageFilter] = useState("all");
  const [universeItems, setUniverseItems] = useState<Array<{id:string;company_id:string;code:string;title:string;residual_likelihood:number;residual_impact:number}>>([]);
  const [universeLinks, setUniverseLinks] = useState<Array<{audit_id:string;universe_id:string}>>([]);
  const [coverageLoading, setCoverageLoading] = useState(true);
  const [coverageError, setCoverageError] = useState<string | null>(null);
  const [coverageVersion, setCoverageVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setCoverageLoading(true);
    Promise.all([
      supabase.from("v52_audit_universe").select("id,company_id,code,title,residual_likelihood,residual_impact"),
      supabase.from("v52_universe_audit_links").select("audit_id,universe_id"),
    ]).then(([items, links]) => {
      if (!active) return;
      if (items.error || links.error) {
        setCoverageError(items.error?.message || links.error?.message || "Unable to load coverage");
        setUniverseItems([]); setUniverseLinks([]);
      } else {
        setCoverageError(null);
        setUniverseItems(items.data ?? []);
        setUniverseLinks(links.data ?? []);
      }
      setCoverageLoading(false);
    });
    return () => { active = false; };
  }, [coverageVersion]);
  const coverageByAudit = useMemo(() => {
    const byId = new Map(universeItems.map(item => [item.id, item]));
    const result = new Map<string, typeof universeItems>();
    for (const link of universeLinks) {
      const item = byId.get(link.universe_id);
      if (item) result.set(link.audit_id, [...(result.get(link.audit_id) ?? []), item]);
    }
    for (const values of result.values()) values.sort((a,b) => a.code.localeCompare(b.code));
    return result;
  }, [universeItems, universeLinks]);

  const auditList = audits.data ?? [];
  const companyList = companies.data ?? [];

  const years = useMemo(
    () => Array.from(new Set(auditList.map((a) => a.year))).sort((a, b) => b - a),
    [auditList],
  );

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of profiles.data ?? []) map.set(p.id, p.full_name);
    return map;
  }, [profiles.data]);

  const rows = useMemo(
    () =>
      auditList
        .filter((a) => companyId === "all" || a.company_id === companyId)
        .filter((a) => year === "all" || String(a.year) === year)
        .filter((a) => coverageFilter === "all" || (coverageFilter === "linked" ? (coverageByAudit.get(a.id)?.length ?? 0) > 0 : (coverageByAudit.get(a.id)?.length ?? 0) === 0))
        .filter(
          (a) => !overdueOnly || (a.stage !== "Closed" && (daysFromToday(a.target_date) ?? -1) > 0),
        )
        .sort((a, b) => b.year - a.year || a.quarter - b.quarter || a.code.localeCompare(b.code)),
    [auditList, companyId, year, overdueOnly, coverageFilter, coverageByAudit],
  );

  function exportCsv() {
    const header = [
      "Company",
      "Company code",
      "Year",
      "Quarter",
      "Audit code",
      "Title",
      "Area",
      "Linked universe codes",
      "Linked universe titles",
      "Linked residual risk scores",
      "Priority",
      "Lead",
      "Stage",
      "Planned start",
      "Target date",
      "Actual closure date",
      ...MILESTONES.map(([, label]) => label),
    ];
    const lines = [header.map(csvCell).join(",")];
    for (const a of rows) {
      const company = companyList.find((c) => c.id === a.company_id);
      lines.push(
        [
          company?.name ?? "",
          company?.code ?? "",
          a.year,
          `Q${a.quarter}`,
          a.code,
          a.title,
          a.area ?? "",
          (coverageByAudit.get(a.id) ?? []).map(i => i.code).join("; "),
          (coverageByAudit.get(a.id) ?? []).map(i => i.title).join("; "),
          (coverageByAudit.get(a.id) ?? []).map(i => `${i.code}: ${i.residual_likelihood * i.residual_impact}/25`).join("; "),
          a.priority,
          a.lead_profile_id ? (nameById.get(a.lead_profile_id) ?? "") : "",
          a.stage,
          a.planned_start ?? "",
          a.target_date ?? "",
          a.closed_at ? a.closed_at.slice(0, 10) : "",
          ...MILESTONES.map(([key]) => a[key] ?? ""),
        ]
          .map(csvCell)
          .join(","),
      );
    }
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-plan-${companyId === "all" ? "group" : (companyList.find((c) => c.id === companyId)?.code ?? "company")}-${year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell
      title={overdueOnly ? "Overdue audit reports" : "Annual audit plan"}
      subtitle="Planned coverage by company, year and quarter."
      actions={
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={rows.length === 0 || coverageLoading || !!coverageError}>
          Export CSV
        </Button>
      }
    >
      <div className="mb-5 flex flex-wrap gap-3">
        <div className="w-56">
          <label className="field-label">Company</label>
          <Select value={companyId} onValueChange={setCompanyId}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All companies</SelectItem>
              {companyList.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <label className="field-label">Year</label>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All years</SelectItem>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-52">
          <label className="field-label">Universe coverage</label>
          <Select value={coverageFilter} onValueChange={setCoverageFilter}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All engagements</SelectItem>
              <SelectItem value="linked">Linked universe</SelectItem>
              <SelectItem value="unlinked">Not linked</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {coverageError && <p role="alert" className="mb-4 text-sm text-destructive">Universe coverage could not be loaded: {coverageError}. Check access permissions before exporting.</p>}
      {!coverageError && !coverageLoading && <p className="mb-4 text-sm text-muted-foreground">Universe coverage: {auditList.filter(a => (coverageByAudit.get(a.id)?.length ?? 0) > 0).length} of {auditList.length} engagements linked · {new Set(universeLinks.map(l => l.universe_id)).size} auditable areas covered of {universeItems.length}.</p>}

      <AuditUniverseV52 companyId={companyId} audits={auditList.map(a => ({ id: a.id, company_id: a.company_id, code: a.code, title: a.title }))} onCoverageChanged={() => setCoverageVersion(v => v + 1)} />

      <label className="mb-4 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={overdueOnly}
          onChange={(e) => setOverdueOnly(e.target.checked)}
        />
        Overdue audits only (open audits past target date)
      </label>
      <DataTable>
        <thead className="border-b border-border bg-secondary/40">
          <tr>
            <Th>Year / Qtr</Th>
            <Th>Code</Th>
            <Th>Audit</Th>
            <Th>Company</Th>
            <Th>Area</Th>
            <Th>Linked Audit Universe</Th>
            <Th>Priority</Th>
            <Th>Lead</Th>
            <Th>Stage</Th>
            <Th>Planned start</Th>
            <Th>Target date</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {audits.isPending ? (
            <EmptyRow colSpan={11}>Loading…</EmptyRow>
          ) : rows.length === 0 ? (
            <EmptyRow colSpan={11}>No audits match this filter.</EmptyRow>
          ) : (
            rows.map((a) => (
              <tr key={a.id} className="hover:bg-secondary/30">
                <Td className="whitespace-nowrap">
                  {a.year} · Q{a.quarter}
                </Td>
                <Td className="font-mono text-xs text-primary">{a.code}</Td>
                <Td>
                  <Link
                    to="/audits/$auditId"
                    params={{ auditId: a.id }}
                    className="font-medium hover:underline"
                  >
                    {a.title}
                  </Link>
                </Td>
                <Td>{companyList.find((c) => c.id === a.company_id)?.name ?? "—"}</Td>
                <Td>{a.area ?? "—"}</Td>
                <Td className="min-w-64">
                  {coverageLoading ? "Loading…" : coverageError ? "Unavailable" : (coverageByAudit.get(a.id)?.length ?? 0) === 0 ? <span className="text-amber-700">Not linked</span> :
                    <div className="space-y-1">{(coverageByAudit.get(a.id) ?? []).map(item => <div key={item.id} className="text-xs"><span className="font-semibold text-primary">{item.code}</span> · {item.title} <span className="text-muted-foreground">(Residual {item.residual_likelihood * item.residual_impact}/25)</span></div>)}</div>}
                </Td>
                <Td>{a.priority}</Td>
                <Td>{a.lead_profile_id ? (nameById.get(a.lead_profile_id) ?? "Assigned") : "—"}</Td>
                <Td>
                  <StageBadge stage={a.stage} />
                </Td>
                <Td>{formatDate(a.planned_start)}</Td>
                <Td>
                  <DueCell date={a.target_date} closed={a.stage === "Closed"} />
                </Td>
              </tr>
            ))
          )}
        </tbody>
      </DataTable>
    </AppShell>
  );
}
