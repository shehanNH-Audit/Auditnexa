import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PRIORITIES, type Priority } from "@/lib/domain";
import type { Allocation, Audit, Company, Profile } from "@/lib/queries";

export type AuditFormValues = {
  id: string | null;
  companyId: string;
  year: number;
  quarter: number;
  code: string;
  title: string;
  area: string;
  priority: Priority;
  leadProfileId: string | null;
  supportProfileIds: string[];
  scope: string;
  plannedStart: string | null;
  targetDate: string | null;
};

export function AuditForm({
  companies,
  profiles,
  allocations,
  supportProfileIds = [],
  initial,
  submitting,
  onSubmit,
}: {
  companies: Company[];
  profiles: Profile[];
  allocations: Allocation[];
  supportProfileIds?: string[];
  initial?: Audit | null;
  submitting: boolean;
  onSubmit: (values: AuditFormValues) => void;
}) {
  const currentYear = new Date().getFullYear();
  const [companyId, setCompanyId] = useState(initial?.company_id ?? companies[0]?.id ?? "");
  const [year, setYear] = useState(String(initial?.year ?? currentYear));
  const [quarter, setQuarter] = useState(String(initial?.quarter ?? 1));
  const [code, setCode] = useState(initial?.code ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [area, setArea] = useState(initial?.area ?? "");
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? "Medium");
  const [leadProfileId, setLeadProfileId] = useState(initial?.lead_profile_id ?? "none");
  const [supportIds, setSupportIds] = useState<string[]>(supportProfileIds);
  const [scope, setScope] = useState(initial?.scope ?? "");
  const [plannedStart, setPlannedStart] = useState(initial?.planned_start ?? "");
  const [targetDate, setTargetDate] = useState(initial?.target_date ?? "");

  const eligibleLeads = useMemo(() => {
    const allowed = new Set(
      allocations.filter((a) => a.company_id === companyId).map((a) => a.profile_id),
    );
    return profiles.filter((p) => allowed.has(p.id) && !p.revoked_at);
  }, [allocations, companyId, profiles]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (submitting) return;
        onSubmit({
          id: initial?.id ?? null,
          companyId,
          year: Number(year),
          quarter: Number(quarter),
          code,
          title,
          area,
          priority,
          leadProfileId: leadProfileId === "none" ? null : leadProfileId,
          supportProfileIds: supportIds.filter((id) => id !== leadProfileId && eligibleLeads.some((p) => p.id === id)),
          scope,
          plannedStart: plannedStart || null,
          targetDate: targetDate || null,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="field-label">Company</Label>
          <Select
            value={companyId}
            onValueChange={(v) => {
              setCompanyId(v);
              setLeadProfileId("none");
              setSupportIds([]);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select company" />
            </SelectTrigger>
            <SelectContent>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="field-label">Audit code</Label>
          <Input
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="AML-01"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="field-label">Year</Label>
          <Input
            required
            type="number"
            min={2000}
            max={2100}
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="field-label">Quarter</Label>
          <Select value={quarter} onValueChange={setQuarter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4].map((q) => (
                <SelectItem key={q} value={String(q)}>
                  Q{q}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="field-label">Audit title</Label>
        <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="field-label">Audit area</Label>
          <Input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Procurement" />
        </div>
        <div className="space-y-1.5">
          <Label className="field-label">Priority</Label>
          <Select value={priority} onValueChange={(v) => setPriority(v as Priority)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="field-label">Audit lead</Label>
          <Select value={leadProfileId} onValueChange={setLeadProfileId}>
            <SelectTrigger>
              <SelectValue placeholder="Unassigned" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Unassigned</SelectItem>
              {eligibleLeads.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Only members allocated to this company can lead it.
          </p>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label className="field-label">Support auditors (select multiple)</Label>
          <div className="max-h-40 overflow-y-auto rounded-md border p-3 grid gap-2 sm:grid-cols-2">
            {eligibleLeads.filter((p) => p.id !== leadProfileId).map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={supportIds.includes(p.id)}
                  onChange={(e) => setSupportIds((old) => e.target.checked ? [...old, p.id] : old.filter((id) => id !== p.id))} />
                {p.full_name}
              </label>
            ))}
            {eligibleLeads.length === 0 && <p className="text-sm text-muted-foreground">No allocated team members.</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="field-label">Planned start</Label>
            <Input type="date" value={plannedStart} onChange={(e) => setPlannedStart(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="field-label">Target date</Label>
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="field-label">Scope</Label>
        <Textarea rows={4} value={scope} onChange={(e) => setScope(e.target.value)} />
      </div>

      <Button type="submit" disabled={submitting || companyId === ""}>
        {submitting ? "Saving…" : initial ? "Save audit" : "Create audit"}
      </Button>
    </form>
  );
}

