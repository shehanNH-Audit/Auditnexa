import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DataTable, DueCell, EmptyRow, StageBadge, Td, Th } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AuditForm } from "@/components/AuditForm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { saveAudit } from "@/lib/app.functions";
import { useAllocations, useAuditSupports, useAudits, useCompanies, useProfiles, useTasks } from "@/lib/queries";
import { useSession } from "@/lib/session";
import { STAGES } from "@/lib/domain";

export const Route = createFileRoute("/_authenticated/audits/")({
  head: () => ({
    meta: [
      { title: "Audits — AuditNexa" },
      {
        name: "description",
        content:
          "Search and manage every internal audit engagement, its stage, lead, target date and open items.",
      },
      { property: "og:title", content: "Audits — AuditNexa" },
      {
        property: "og:description",
        content: "Search and manage internal audit engagements and their progress.",
      },
    ],
  }),
  component: AuditsPage,
});

function AuditsPage() {
  const { profile } = useSession();
  const navigate = useNavigate();
  const companies = useCompanies();
  const audits = useAudits();
  const tasks = useTasks();
  const profiles = useProfiles();
  const allocations = useAllocations();
  const supports = useAuditSupports();
  const queryClient = useQueryClient();
  const save = useServerFn(saveAudit);

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");
  const [companyId, setCompanyId] = useState("all");
  const [auditorId, setAuditorId] = useState("all");
  const [assignmentRole, setAssignmentRole] = useState("all");

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of profiles.data ?? []) map.set(p.id, p.full_name);
    return map;
  }, [profiles.data]);

  const createMutation = useMutation({
    mutationFn: (values: Parameters<typeof save>[0]) => save(values),
    onSuccess: (result) => {
      toast.success("Audit created.");
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["audits"] });
      void queryClient.invalidateQueries({ queryKey: ["audit-supports"] });
      navigate({ to: "/audits/$auditId", params: { auditId: result.id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = (audits.data ?? [])
    .filter((a) => companyId === "all" || a.company_id === companyId)
    .filter((a) => stage === "all" || a.stage === stage)
    .filter((a) => {
      if (auditorId === "all") return true;
      const lead = a.lead_profile_id === auditorId;
      const support = (supports.data ?? []).some((x) => x.audit_id === a.id && x.profile_id === auditorId);
      return assignmentRole === "lead" ? lead : assignmentRole === "support" ? support : lead || support;
    })
    .filter((a) =>
      search.trim() === ""
        ? true
        : `${a.code} ${a.title} ${a.area ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()),
    );

  function exportAssignments() {
    const quote = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const data = [["Code", "Audit", "Company", "Lead", "Support auditors", "Stage", "Priority", "Planned start", "Target date"],
      ...rows.map((a) => [a.code, a.title, (companies.data ?? []).find((c) => c.id === a.company_id)?.name ?? "",
        nameById.get(a.lead_profile_id ?? "") ?? "",
        (supports.data ?? []).filter((x) => x.audit_id === a.id).map((x) => nameById.get(x.profile_id) ?? "").join("; "),
        a.stage, a.priority, a.planned_start ?? "", a.target_date ?? ""])];
    const csv = "\uFEFF" + data.map((r) => r.map(quote).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "AuditNexa_Audit_Assignments.csv";
    link.click(); URL.revokeObjectURL(url);
  }

  return (
    <AppShell
      title="Audits"
      subtitle={profile.isAdmin ? "Every engagement in the group." : "Engagements you are involved in."}
      actions={
        profile.isAdmin ? (
          <Button size="sm" onClick={() => setOpen(true)}>
            New audit
          </Button>
        ) : null
      }
    >
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="w-64">
          <label className="field-label">Search</label>
          <Input
            className="mt-1"
            placeholder="Code, title or area"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-52">
          <label className="field-label">Company</label>
          <Select value={companyId} onValueChange={setCompanyId}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All companies</SelectItem>
              {(companies.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-52">
          <label className="field-label">Stage</label>
          <Select value={stage} onValueChange={setStage}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              {STAGES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
              <div className="w-52">
          <label className="field-label">Auditor</label>
          <Select value={auditorId} onValueChange={setAuditorId}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All auditors</SelectItem>
              {(profiles.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <label className="field-label">Assignment role</label>
          <Select value={assignmentRole} onValueChange={setAssignmentRole}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Any role</SelectItem><SelectItem value="lead">Lead</SelectItem><SelectItem value="support">Support</SelectItem></SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={exportAssignments} disabled={audits.isPending || supports.isPending}>Export assignments (CSV)</Button>
      </div>

      <DataTable>
        <thead className="border-b border-border bg-secondary/40">
          <tr>
            <Th>Code</Th>
            <Th>Audit</Th>
            <Th>Company</Th>
            <Th>Stage</Th>
            <Th>Lead</Th>
            <Th>Support auditors</Th>
            <Th>Target date</Th>
            <Th>Open items</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {audits.isPending ? (
            <EmptyRow colSpan={8}>Loading…</EmptyRow>
          ) : rows.length === 0 ? (
            <EmptyRow colSpan={8}>No audits match this filter.</EmptyRow>
          ) : (
            rows.map((a) => {
              const open = (tasks.data ?? []).filter(
                (t) => t.audit_id === a.id && t.status !== "Completed",
              ).length;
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
                  <Td>{(companies.data ?? []).find((c) => c.id === a.company_id)?.name ?? "—"}</Td>
                  <Td>
                    <StageBadge stage={a.stage} />
                  </Td>
                  <Td>{a.lead_profile_id ? (nameById.get(a.lead_profile_id) ?? "Assigned") : "—"}</Td>
                  <Td>{(supports.data ?? []).filter((x) => x.audit_id === a.id).map((x) => nameById.get(x.profile_id) ?? "Assigned").join(", ") || "—"}</Td>
                  <Td>
                    <DueCell date={a.target_date} closed={a.stage === "Closed"} />
                  </Td>
                  <Td>{open}</Td>
                </tr>
              );
            })
          )}
        </tbody>
      </DataTable>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New audit</DialogTitle>
          </DialogHeader>
          <AuditForm
            companies={companies.data ?? []}
            profiles={profiles.data ?? []}
            allocations={allocations.data ?? []}
            submitting={createMutation.isPending}
            onSubmit={(values) => createMutation.mutate({ data: values })}
          />
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

