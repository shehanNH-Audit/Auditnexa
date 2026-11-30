import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";
import { useFindings, useSchedules } from "@/lib/enhancement.queries";
import { useProfiles, useAllocations, type Audit } from "@/lib/queries";
import { saveFinding, saveSchedule, saveRiskPlan } from "@/lib/enhancements.functions";
import { FINDING_STATUSES, RATINGS, type Finding, type Schedule } from "@/lib/enhancements";
import { STAGES } from "@/lib/domain";
import { daysFromToday, formatDate } from "@/lib/tz";
const selectClass = "mt-1 w-full rounded border bg-background px-2 py-2 text-sm";
const emptyFinding = {
  title: "",
  description: "",
  risk_rating: "Medium" as (typeof RATINGS)[number],
  category: "Observation",
  department: "",
  repeat_finding: false,
  action_owner: "",
  assignee_profile_id: null as string | null,
  management_response: "",
  agreed_action: "",
  due_date: null as string | null,
  status: "Open" as (typeof FINDING_STATUSES)[number],
  closure_evidence: "",
};
export function AuditEnhancements({ audit, onSaved }: { audit: Audit; onSaved: () => void }) {
  const { profile } = useSession();
  const editable = profile.isAdmin || audit.lead_profile_id === profile.id;
  const findings = useFindings(audit.id);
  const schedules = useSchedules(audit.id);
  const profiles = useProfiles();
  const allocations = useAllocations();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Finding | null | undefined>();
  const [stage, setStage] = useState<(typeof STAGES)[number]>("Planning");
  const fnFinding = useServerFn(saveFinding);
  const fnSchedule = useServerFn(saveSchedule);
  const fnPlan = useServerFn(saveRiskPlan);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["findings"] });
    void qc.invalidateQueries({ queryKey: ["schedules"] });
    onSaved();
  };
  const findingMutation = useMutation({
    mutationFn: (v: typeof emptyFinding) =>
      fnFinding({ data: { ...v, id: editing?.id ?? null, audit_id: audit.id } }),
    onSuccess: () => {
      setEditing(undefined);
      refresh();
      toast.success("Finding saved.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const scheduleMutation = useMutation({
    mutationFn: (v: Omit<Schedule, "id">) => fnSchedule({ data: v }),
    onSuccess: () => {
      refresh();
      toast.success("Stage schedule saved.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const planMutation = useMutation({
    mutationFn: (v: {
      risk_score: number;
      frequency_months: number;
      estimated_staff_days: number;
      report_issued_date: string | null;
    }) => fnPlan({ data: { ...v, audit_id: audit.id } }),
    onSuccess: () => {
      refresh();
      toast.success("Plan saved.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const members = (profiles.data ?? []).filter(
    (p) =>
      !p.revoked_at &&
      (allocations.data ?? []).some(
        (a) => a.company_id === audit.company_id && a.profile_id === p.id,
      ),
  );
  return (
    <div className="mt-5 space-y-5">
      <section className="data-panel p-5">
        <div className="flex justify-between">
          <h2 className="font-semibold">Findings and corrective actions</h2>
          {editable && (
            <Button size="sm" onClick={() => setEditing(null)}>
              Add finding
            </Button>
          )}
        </div>
        {findings.isError && <p className="mt-3 text-destructive">{findings.error.message}</p>}
        <div className="mt-3 space-y-3">
          {(findings.data ?? []).map((f) => (
            <div key={f.id} className="rounded border p-3">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{f.title}</strong>
                <span>
                  {f.risk_rating} · {f.status}
                  {f.repeat_finding ? " · Repeat" : ""}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {f.department} · {f.action_owner || "Owner not recorded"} · Due{" "}
                {formatDate(f.due_date)}
                {f.status !== "Closed" && (daysFromToday(f.due_date) ?? 0) > 0
                  ? ` · ${daysFromToday(f.due_date)} days overdue`
                  : ""}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{f.agreed_action}</p>
              {(editable || f.assignee_profile_id === profile.id) && (
                <Button className="mt-2" size="sm" variant="outline" onClick={() => setEditing(f)}>
                  View / update
                </Button>
              )}
            </div>
          ))}
          {findings.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">No findings recorded.</p>
          )}
        </div>
        {editing !== undefined && (
          <FindingForm
            key={editing?.id ?? "new"}
            initial={editing}
            editable={editable}
            admin={profile.isAdmin}
            members={members}
            saving={findingMutation.isPending}
            onCancel={() => setEditing(undefined)}
            onSubmit={(v) => findingMutation.mutate(v)}
          />
        )}
      </section>
      <section className="data-panel p-5">
        <h2 className="font-semibold">Stage deadlines and actual dates</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th>Stage</th>
                <th>Planned start</th>
                <th>Target</th>
                <th>Actual start</th>
                <th>Actual end</th>
                <th>Delay</th>
              </tr>
            </thead>
            <tbody>
              {(schedules.data ?? []).map((s) => (
                <tr key={s.id} className="border-t">
                  <td className="py-2">{s.stage}</td>
                  <td>{formatDate(s.planned_start)}</td>
                  <td>{formatDate(s.target_date)}</td>
                  <td>{formatDate(s.actual_start)}</td>
                  <td>{formatDate(s.actual_end)}</td>
                  <td>
                    {s.actual_end && s.target_date
                      ? Math.max(
                          0,
                          Math.round(
                            (Date.parse(s.actual_end) - Date.parse(s.target_date)) / 86400000,
                          ),
                        ) + " days"
                      : Math.max(0, daysFromToday(s.target_date) ?? 0) + " days"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {schedules.isError && <p className="text-destructive">{schedules.error.message}</p>}
        {editable && (
          <div className="mt-4">
            <label className="text-sm">
              Edit stage
              <select
                className={selectClass}
                value={stage}
                onChange={(e) => setStage(e.target.value as typeof stage)}
              >
                {STAGES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <ScheduleForm
              key={stage + JSON.stringify(schedules.data)}
              initial={(schedules.data ?? []).find((s) => s.stage === stage)}
              saving={scheduleMutation.isPending}
              onSubmit={(v) => scheduleMutation.mutate({ audit_id: audit.id, stage, ...v })}
            />
          </div>
        )}
      </section>
      <section className="data-panel p-5">
        <h2 className="font-semibold">Risk-based planning and report completion</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Risk{" "}
          {!audit.risk_assessed || audit.risk_score === null
            ? "Not assessed"
            : `${audit.risk_score}/25`}{" "}
          · Frequency {audit.frequency_months} months · Budget {audit.estimated_staff_days} staff
          days · Report issued {formatDate(audit.report_issued_date)}
        </p>
        <p className="mt-2 text-sm">
          Report completion is recorded separately from closure of corrective actions.
        </p>
        {profile.isAdmin && (
          <RiskForm
            key={JSON.stringify([
              audit.risk_score,
              audit.frequency_months,
              audit.estimated_staff_days,
              audit.report_issued_date,
            ])}
            audit={audit}
            saving={planMutation.isPending}
            onSubmit={(v) => planMutation.mutate(v)}
          />
        )}
      </section>
    </div>
  );
}
function FindingForm({
  initial,
  editable,
  admin,
  members,
  saving,
  onCancel,
  onSubmit,
}: {
  initial: Finding | null;
  editable: boolean;
  admin: boolean;
  members: { id: string; full_name: string }[];
  saving: boolean;
  onCancel: () => void;
  onSubmit: (v: typeof emptyFinding) => void;
}) {
  const [v, setV] = useState({
    ...emptyFinding,
    ...initial,
    risk_rating: (initial?.risk_rating ?? "Medium") as (typeof RATINGS)[number],
    status: (initial?.status ?? "Open") as (typeof FINDING_STATUSES)[number],
  });
  const field = (
    key:
      | "title"
      | "description"
      | "category"
      | "department"
      | "action_owner"
      | "management_response"
      | "agreed_action"
      | "closure_evidence",
    label: string,
    locked = false,
  ) => (
    <label className="text-sm">
      {label}
      <textarea
        className={selectClass}
        required={key === "title"}
        disabled={locked || saving}
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <form
      className="mt-4 rounded border bg-secondary/20 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(v);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {field("title", "Finding title", !editable)}
        {field("description", "Description", !editable)}
        <label className="text-sm">
          Risk rating
          <select
            className={selectClass}
            disabled={!editable}
            value={v.risk_rating}
            onChange={(e) => setV({ ...v, risk_rating: e.target.value as typeof v.risk_rating })}
          >
            {RATINGS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {field("category", "Category", !editable)}
        {field("department", "Department", !editable)}
        {field("action_owner", "Management action owner", !editable)}
        <label className="text-sm">
          Responsible auditor
          <select
            className={selectClass}
            disabled={!editable}
            value={v.assignee_profile_id ?? ""}
            onChange={(e) => setV({ ...v, assignee_profile_id: e.target.value || null })}
          >
            <option value="">Unassigned</option>
            {members.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Action due date
          <Input
            type="date"
            disabled={!editable}
            value={v.due_date ?? ""}
            onChange={(e) => setV({ ...v, due_date: e.target.value || null })}
          />
        </label>
        {field("management_response", "Management response")}
        {field("agreed_action", "Agreed corrective action")}
        {field("closure_evidence", "Closure evidence / document reference")}
        <label className="text-sm">
          Status
          <select
            className={selectClass}
            value={v.status}
            onChange={(e) => setV({ ...v, status: e.target.value as typeof v.status })}
          >
            {FINDING_STATUSES.filter((x) => admin || x !== "Closed").map((x) => (
              <option key={x}>{x}</option>
            ))}
            {!admin && v.status === "Closed" && <option>Closed</option>}
          </select>
        </label>
        <label className="text-sm">
          <input
            type="checkbox"
            disabled={!editable}
            checked={v.repeat_finding}
            onChange={(e) => setV({ ...v, repeat_finding: e.target.checked })}
          />{" "}
          Repeat finding
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <Button disabled={saving}>Save finding</Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
function ScheduleForm({
  initial,
  saving,
  onSubmit,
}: {
  initial: Schedule | undefined;
  saving: boolean;
  onSubmit: (v: {
    planned_start: string | null;
    target_date: string | null;
    actual_start: string | null;
    actual_end: string | null;
  }) => void;
}) {
  const [v, setV] = useState({
    planned_start: initial?.planned_start ?? null,
    target_date: initial?.target_date ?? null,
    actual_start: initial?.actual_start ?? null,
    actual_end: initial?.actual_end ?? null,
  });
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(v);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-4">
        {(["planned_start", "target_date", "actual_start", "actual_end"] as const).map((k) => (
          <label key={k} className="text-sm">
            {k.replace(/_/g, " ")}
            <Input
              type="date"
              value={v[k] ?? ""}
              onChange={(e) => setV({ ...v, [k]: e.target.value || null })}
            />
          </label>
        ))}
      </div>
      <Button className="mt-3" disabled={saving}>
        Save stage dates
      </Button>
    </form>
  );
}
function RiskForm({
  audit,
  saving,
  onSubmit,
}: {
  audit: Audit;
  saving: boolean;
  onSubmit: (v: {
    risk_score: number;
    frequency_months: number;
    estimated_staff_days: number;
    report_issued_date: string | null;
  }) => void;
}) {
  const [v, setV] = useState({
    risk_score: audit.risk_score ?? 9,
    frequency_months: audit.frequency_months,
    estimated_staff_days: audit.estimated_staff_days,
    report_issued_date: audit.report_issued_date,
  });
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(v);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-4">
        {(["risk_score", "frequency_months", "estimated_staff_days"] as const).map((k) => (
          <label key={k} className="text-sm">
            {k.replace(/_/g, " ")}
            <Input
              type="number"
              min={k === "estimated_staff_days" ? 0 : 1}
              max={k === "risk_score" ? 25 : k === "frequency_months" ? 120 : 100000}
              step={k === "estimated_staff_days" ? "0.5" : "1"}
              value={v[k]}
              onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
        <label className="text-sm">
          Report issued date
          <Input
            type="date"
            value={v.report_issued_date ?? ""}
            onChange={(e) => setV({ ...v, report_issued_date: e.target.value || null })}
          />
        </label>
      </div>
      <Button className="mt-3" disabled={saving}>
        Save risk plan
      </Button>
    </form>
  );
}
