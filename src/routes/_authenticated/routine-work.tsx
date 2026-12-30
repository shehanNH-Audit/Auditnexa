import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { DutyAccountabilityV53 } from "@/components/DutyAccountabilityV53";
import { IA2027Workspace } from "@/components/IA2027Workspace";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteRoutineLog, getRoutineWork, reviewRoutineLog, saveRoutineActivity, saveRoutineLog } from "@/lib/app.functions";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/_authenticated/routine-work")({
  head: () => ({ meta: [{ title: "Daily Duty Management — AuditNexa" }] }),
  component: RoutineWorkPage,
});

type Activity = {
  id: string; title: string; category: string; audit_linkage: string; responsible: string;
  frequency: string; treatment: string; source_status: string; active: boolean;
};
type WorkLog = {
  id: string; activity_id: string; work_date: string; assigned_to: string | null; status: string;
  duration_minutes: number; summary: string; exceptions: string; evidence_reference: string;
  reviewer_comment: string; reviewed_at: string | null;
};
const today = () => new Date().toLocaleDateString("en-CA");
const NEW_ACTIVITY = "__new_activity__";
const inputClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

function RoutineWorkPage() {
  const { profile } = useSession();
  const client = useQueryClient();
  const [tab, setTab] = useState("Daily Duty Management");
  const [rosterSetup,setRosterSetup]=useState<{companyId:string;month:string}>();
  const [restoreWorkAllocation,setRestoreWorkAllocation]=useState(false);
  const [dailyScope, setDailyScope] = useState<"Mine" | "Team">("Mine");
  const [search, setSearch] = useState("");
  const [activityId, setActivityId] = useState("");
  const [newActivityTitle, setNewActivityTitle] = useState("");
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [editingLog, setEditingLog] = useState<WorkLog | null>(null);
  const [showActivityForm, setShowActivityForm] = useState(false);
  const [showLogForm, setShowLogForm] = useState(false);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [filterMode, setFilterMode] = useState("Day");
  const [filterYear, setFilterYear] = useState(today().slice(0, 4));
  const [filterWeek, setFilterWeek] = useState(today());
  const [filterFrom, setFilterFrom] = useState(today());
  const [filterTo, setFilterTo] = useState(today());
  const [filterMember, setFilterMember] = useState("all");

  const query = useQuery({ queryKey: ["routine-work"], queryFn: () => getRoutineWork() });
  const saveActivity = useServerFn(saveRoutineActivity);
  const saveLog = useServerFn(saveRoutineLog);
  const reviewLog = useServerFn(reviewRoutineLog);
  const deleteLog = useServerFn(deleteRoutineLog);
  const refresh = () => client.invalidateQueries({ queryKey: ["routine-work"] });
  const activityMutation = useMutation({ mutationFn: (v: {id?:string;title:string;category:string;audit_linkage:string;responsible:string;frequency:"Daily"|"Monthly"|"As needed"|"Periodic"|"Annual"|"Risk-based"|"Night shift"|"Proposed";treatment:string;source_status:"Currently performed"|"Proposed / not verified"|"To be validated";active:boolean}) => saveActivity({ data: v }), onSuccess: () => { toast.success("Activity saved."); setShowActivityForm(false); setEditingActivity(null); void refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const logMutation = useMutation({ mutationFn: (v: {id?:string;activity_id:string;work_date:string;assigned_to:string|null;status:"Not started"|"In progress"|"Completed"|"Exception noted"|"Not applicable";duration_minutes:number;summary:string;exceptions:string;evidence_reference:string;reviewer_comment:string;new_activity_title?:string}) => saveRoutineLogWithActivity(v), onSuccess: () => { toast.success("Work log saved."); setShowLogForm(false); setEditingLog(null); void refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const reviewMutation = useMutation({ mutationFn: (v: {id:string; reviewer_comment:string}) => reviewLog({ data: v }), onSuccess: () => { toast.success("Review recorded."); void refresh(); }, onError: (e: Error) => toast.error(e.message) });

  const deleteMutation = useMutation({ mutationFn: (id: string) => deleteLog({ data: { id } }), onSuccess: () => { toast.success("Work log deleted. An audit event was recorded."); void refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const activities = (query.data?.activities ?? []) as Activity[];
  const logs = (query.data?.logs ?? []) as WorkLog[];
  const members = query.data?.profiles ?? [];
  const activeActivities = activities.filter(a => a.active);
  const filteredActivities = activities.filter(a => [a.title,a.category,a.responsible,a.audit_linkage].join(" ").toLowerCase().includes(search.toLowerCase()));
  const startOfWeek = (iso: string) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString("en-CA"); };
  const weekStart = startOfWeek(filterWeek);
  const weekEndDate = new Date(`${weekStart}T12:00:00`); weekEndDate.setDate(weekEndDate.getDate() + 6);
  const weekEnd = weekEndDate.toLocaleDateString("en-CA");
  const matchesPeriod = (d: string) => filterMode === "All dates" ||
    (filterMode === "Day" && d === filterFrom) ||
    (filterMode === "Week" && d >= weekStart && d <= weekEnd) ||
    (filterMode === "Month" && d.startsWith(month)) ||
    (filterMode === "Year" && d.startsWith(filterYear)) ||
    (filterMode === "Custom range" && d >= filterFrom && d <= filterTo);
  const visibleLogs = logs.filter(l =>
    (tab !== "Daily" || (dailyScope === "Team" && profile.isAdmin) || l.assigned_to === profile.id) &&
    matchesPeriod(l.work_date) && (filterMember === "all" || l.assigned_to === filterMember) &&
    [activities.find(a => a.id === l.activity_id)?.title, l.summary, l.exceptions, l.status, members.find(m => m.id === l.assigned_to)?.full_name].join(" ").toLowerCase().includes(search.toLowerCase())
  );
  const dashboardDays = [...new Set(visibleLogs.map(l => l.work_date))].sort().reverse().slice(0, 31);
  const stats = useMemo(() => ({
    today: logs.filter(l => l.work_date === today() && l.assigned_to === profile.id).length,
    done: logs.filter(l => l.status === "Completed").length,
    exceptions: logs.filter(l => l.status === "Exception noted").length,
    pendingReview: logs.filter(l => !l.reviewed_at && ["Completed","Exception noted"].includes(l.status)).length,
  }), [logs]);

  async function saveRoutineLogWithActivity(v: {id?:string;activity_id:string;work_date:string;assigned_to:string|null;status:"Not started"|"In progress"|"Completed"|"Exception noted"|"Not applicable";duration_minutes:number;summary:string;exceptions:string;evidence_reference:string;reviewer_comment:string;new_activity_title?:string}) {
    const { new_activity_title, ...log } = v;
    if (log.activity_id === NEW_ACTIVITY) {
      if (!profile.isAdmin) throw new Error("Only administrators can add activities.");
      const title = (new_activity_title ?? "").trim();
      if (title.length < 3) throw new Error("Enter an activity name with at least 3 characters.");
      const existing = activities.find(a => a.title.toLowerCase() === title.toLowerCase());
      if (existing && !existing.active) throw new Error("This activity is inactive. Activate it in Activity Master first.");
      const activity = existing ?? await saveActivity({ data: {
        title, category: "Other", audit_linkage: "", responsible: "", frequency: "As needed",
        treatment: "", source_status: "To be validated", active: true,
      }});
      log.activity_id = activity.id;
      // Retain the saved activity if the log fails, so a retry does not create it again.
      setActivityId(activity.id);
      await refresh();
    }
    return saveLog({ data: log });
  }

  function exportCsv() {
    const rows = [["Date","Activity","Category","Assigned to","Status","Minutes","Summary","Exceptions","Evidence","Reviewer comment"]];
    for (const log of visibleLogs) {
      const activity = activities.find(x => x.id === log.activity_id);
      const member = members.find(x => x.id === log.assigned_to);
      rows.push([log.work_date, activity?.title ?? "", activity?.category ?? "", member?.full_name ?? "", log.status, String(log.duration_minutes), log.summary, log.exceptions, log.evidence_reference, log.reviewer_comment]);
    }
    // UTF-8 BOM makes Excel recognize Unicode; CRLF separates records reliably.
    // Prefix formula-like cells to prevent spreadsheet formula injection.
    const escapeCell = (value: unknown) => {
      const raw = String(value ?? "");
      const safe = /^[\s]*[=+@-]/.test(raw) && !/^-?\d+(?:\.\d+)?$/.test(raw.trim()) ? "'" + raw : raw;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const csv = "\uFEFF" + rows.map(r => r.map(escapeCell).join(",")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `auditnexa-routine-work-${today()}.csv`; anchor.click(); URL.revokeObjectURL(url);
  }

  return <AppShell title="Daily Duty Management" subtitle="One connected place for daily, monthly, periodic and surprise assurance duties. Operational controls remain owned by management."
    actions={tab !== "Daily Duty Management" && tab !== "2027 Management" ? <Button size="sm" variant="outline" onClick={exportCsv}>Export legacy CSV</Button> : undefined}>
    {tab !== "Daily Duty Management" && tab !== "2027 Management" && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Metric label="Today's logs" value={stats.today} />
      <Metric label="Completed logs" value={stats.done} />
      <Metric label="Exceptions" value={stats.exceptions} />
      <Metric label="Awaiting review" value={stats.pendingReview} />
    </div>}
    <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-border pb-3">
      {["Daily Duty Management","Activity Master","2027 Management"].map(t => <button key={t} onClick={() => { setTab(t); setRosterSetup(undefined);setRestoreWorkAllocation(false); if (t === "Daily") setFilterMode("Day"); else if (t === "Monthly") setFilterMode("Month"); else setFilterMode("All dates"); }} className={`rounded-md px-3 py-2 text-sm ${tab===t ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>{t}</button>)}
      <div className="ml-auto flex gap-2">
        {tab !== "Activity Master" && tab !== "Daily Duty Management" && tab !== "2027 Management" && <Button size="sm" onClick={() => { setEditingLog(null); setActivityId(activeActivities[0]?.id ?? (profile.isAdmin ? NEW_ACTIVITY : "")); setNewActivityTitle(""); setShowLogForm(true); }}>+ Record my daily work</Button>}
        {tab === "Activity Master" && profile.isAdmin && <Button size="sm" onClick={() => { setEditingActivity(null); setShowActivityForm(true); }}>Add activity</Button>}
      </div>
    </div>

    {tab === "2027 Management" ? <IA2027Workspace initialCompany={rosterSetup?.companyId} initialMonth={rosterSetup?.month} initialTab={restoreWorkAllocation?"Work allocation":"Overview"} onCreateRoster={(companyId,month)=>{setRosterSetup({companyId,month});setRestoreWorkAllocation(true);setTab("Daily Duty Management")}} /> : tab === "Daily Duty Management" ? <DutyAccountabilityV53 setup={rosterSetup} onReturn={()=>setTab("2027 Management")} /> : tab === "Activity Master" ? <>
      <div className="my-4"><Input placeholder="Search activities..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
      <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-sm"><thead className="bg-secondary/60 text-left"><tr>{["Activity","Category / audit linkage","Responsible","Frequency","Status",""].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>
      {filteredActivities.map(a=><tr key={a.id} className="border-t border-border"><td className="p-3 font-medium">{a.title}<div className="text-xs text-muted-foreground">{a.treatment}</div></td><td className="p-3">{a.category}<div className="text-xs text-muted-foreground">{a.audit_linkage}</div></td><td className="p-3">{a.responsible}</td><td className="p-3">{a.frequency}</td><td className="p-3"><span className="rounded bg-secondary px-2 py-1 text-xs">{a.source_status}{!a.active ? " · Inactive" : ""}</span></td><td className="p-3">{profile.isAdmin && <Button size="sm" variant="outline" onClick={()=>{setEditingActivity(a);setShowActivityForm(true);}}>Edit</Button>}</td></tr>)}
      </tbody></table></div>
    </> : <>
      <div className="my-4 flex flex-wrap items-center gap-3">
        {tab === "Legacy Daily" && <div className="flex gap-1 rounded-md border border-border p-1"><Button size="sm" variant={dailyScope === "Mine" ? "default" : "ghost"} onClick={()=>setDailyScope("Mine")}>My entries</Button>{profile.isAdmin && <Button size="sm" variant={dailyScope === "Team" ? "default" : "ghost"} onClick={()=>setDailyScope("Team")}>Team entries</Button>}</div>}

        <select aria-label="Date filter" className={inputClass + " max-w-44"} value={filterMode} onChange={e=>setFilterMode(e.target.value)}>{["All dates","Day","Week","Month","Year","Custom range"].map(v=><option key={v}>{v}</option>)}</select>
        {filterMode === "Month" && <Input aria-label="Month" type="month" className="w-44" value={month} onChange={e=>setMonth(e.target.value)} />}
        {filterMode === "Year" && <Input aria-label="Year" type="number" min="2000" max="2100" className="w-28" value={filterYear} onChange={e=>setFilterYear(e.target.value)} />}
        {filterMode === "Week" && <Input aria-label="Any date in week" type="date" className="w-44" value={filterWeek} onChange={e=>setFilterWeek(e.target.value)} />}
        {(filterMode === "Day" || filterMode === "Custom range") && <Input aria-label="Start date" type="date" className="w-44" value={filterFrom} onChange={e=>setFilterFrom(e.target.value)} />}
        {filterMode === "Custom range" && <Input aria-label="End date" type="date" className="w-44" min={filterFrom} value={filterTo} onChange={e=>setFilterTo(e.target.value)} />}
        <select aria-label="Staff member" className={inputClass + " max-w-52"} value={filterMember} onChange={e=>setFilterMember(e.target.value)}><option value="all">All staff</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name}</option>)}</select>
        <Input className="max-w-sm" placeholder="Search work logs..." value={search} onChange={e=>setSearch(e.target.value)} />
        <span className="text-xs text-muted-foreground">{visibleLogs.length} record(s)</span>
      </div>
      <section className="mb-5 rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 font-semibold">Legacy work log dashboard</h3>
        <p className="mb-3 text-xs text-muted-foreground">Recorded work by date and staff member (not a forward duty roster). Displays up to 31 dates; filters apply.</p>
        <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Metric label="Filtered logs" value={visibleLogs.length}/>
          <Metric label="Active staff" value={new Set(visibleLogs.map(l=>l.assigned_to).filter(Boolean)).size}/>
          <Metric label="Completed" value={visibleLogs.filter(l=>l.status === "Completed").length}/>
          <Metric label="Exceptions" value={visibleLogs.filter(l=>l.status === "Exception noted").length}/>
        </div>
        <div className="mb-4 space-y-2">{["Completed","In progress","Not started","Exception noted","Not applicable"].map(status=>{const n=visibleLogs.filter(l=>l.status===status).length;return <div key={status} className="flex items-center gap-3 text-xs"><span className="w-28 shrink-0">{status}</span><div className="h-3 flex-1 overflow-hidden rounded bg-secondary"><div className="h-full rounded bg-primary" style={{width:`${visibleLogs.length ? n/visibleLogs.length*100 : 0}%`}}/></div><span className="w-8 text-right">{n}</span></div>})}</div>
        <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="bg-secondary/60"><th className="p-2">Date</th>{members.filter(m=>filterMember === "all" || m.id===filterMember).map(m=><th key={m.id} className="min-w-36 p-2">{m.full_name}</th>)}</tr></thead><tbody>{dashboardDays.map(day=><tr key={day} className="border-t border-border"><td className="whitespace-nowrap p-2">{day}</td>{members.filter(m=>filterMember === "all" || m.id===filterMember).map(m=><td key={m.id} className="p-2">{visibleLogs.filter(l=>l.work_date===day && l.assigned_to===m.id).map(l=><div key={l.id} className="mb-1 rounded bg-secondary px-2 py-1" title={l.status}>{activities.find(a=>a.id===l.activity_id)?.title ?? "Activity"}<span className="block text-muted-foreground">{l.status} · {l.duration_minutes} min</span></div>)}</td>)}</tr>)}</tbody></table>{dashboardDays.length===0 && <p className="p-3 text-muted-foreground">No recorded duties for the selected filters.</p>}</div>
      </section>
      <div className="space-y-3">
        {visibleLogs.filter(l=>{const a=activities.find(x=>x.id===l.activity_id);return [a?.title,l.summary,l.exceptions,l.status].join(" ").toLowerCase().includes(search.toLowerCase());}).map(l=>{
          const a=activities.find(x=>x.id===l.activity_id); const member=members.find(x=>x.id===l.assigned_to);
          return <div key={l.id} className="rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="font-medium">{a?.title ?? "Activity"}</div><div className="mt-1 text-xs text-muted-foreground">{l.work_date} · {member?.full_name ?? "Unassigned"} · {l.duration_minutes} min</div></div><span className="rounded bg-secondary px-2 py-1 text-xs">{l.status}</span></div>
            {l.summary && <p className="mt-3 text-sm">{l.summary}</p>}{l.exceptions && <p className="mt-2 text-sm text-destructive">Exception: {l.exceptions}</p>}
            {l.evidence_reference && <p className="mt-2 text-xs text-muted-foreground">Evidence: {l.evidence_reference}</p>}
            {l.reviewer_comment && <p className="mt-2 text-xs text-muted-foreground">Review: {l.reviewer_comment}</p>}
            <div className="mt-3 flex gap-2">{(profile.isAdmin || (l.assigned_to === profile.id && !l.reviewed_at)) && <Button size="sm" variant="outline" onClick={()=>{setEditingLog(l);setActivityId(l.activity_id);setShowLogForm(true);}}>Edit log</Button>}{profile.isAdmin && <Button size="sm" variant="destructive" disabled={deleteMutation.isPending} onClick={()=>{if(window.confirm(`Permanently delete this work log for ${l.work_date}? This action will be recorded in the system audit log.`)) deleteMutation.mutate(l.id);}}>Delete</Button>}{profile.isAdmin && <Button size="sm" variant="outline" onClick={()=>{const comment=window.prompt("Reviewer comment",l.reviewer_comment);if(comment!==null)reviewMutation.mutate({id:l.id,reviewer_comment:comment});}}>Review</Button>}</div>
          </div>;
        })}
        {!query.isPending && visibleLogs.length===0 && <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No work logs for this view yet. Add a log when an activity is performed or scheduled.</div>}
      </div>
    </>}


    {showActivityForm && <Modal title={editingActivity ? "Edit activity" : "Add activity"} onClose={()=>setShowActivityForm(false)}>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);activityMutation.mutate({...(editingActivity?{id:editingActivity.id}:{}),title:String(f.get("title")),category:String(f.get("category")),audit_linkage:String(f.get("audit_linkage")),responsible:String(f.get("responsible")),frequency:String(f.get("frequency")) as never,treatment:String(f.get("treatment")),source_status:String(f.get("source_status")) as never,active:f.get("active")==="on"});}}>
        <Field label="Activity name" name="title" required value={editingActivity?.title}/><Field label="Category" name="category" required value={editingActivity?.category}/><Field label="Audit linkage" name="audit_linkage" value={editingActivity?.audit_linkage}/><Field label="Responsible person / team" name="responsible" value={editingActivity?.responsible}/>
        <SelectField label="Frequency" name="frequency" value={editingActivity?.frequency ?? "Daily"} options={["Daily","Monthly","As needed","Periodic","Annual","Risk-based","Night shift","Proposed"]}/>
        <SelectField label="Implementation status" name="source_status" value={editingActivity?.source_status ?? "To be validated"} options={["Currently performed","Proposed / not verified","To be validated"]}/>
        <div><Label>Treatment / control boundary</Label><Textarea name="treatment" defaultValue={editingActivity?.treatment ?? ""}/></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={editingActivity?.active ?? true}/> Active activity</label>
        <Button type="submit" disabled={activityMutation.isPending}>Save activity</Button>
      </form>
    </Modal>}
    {showLogForm && <Modal title={editingLog ? "Edit work log" : "Record routine work"} onClose={()=>setShowLogForm(false)}>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);logMutation.mutate({...(editingLog?{id:editingLog.id}:{}),activity_id:String(f.get("activity_id")),...(activityId === NEW_ACTIVITY ? {new_activity_title:newActivityTitle} : {}),work_date:String(f.get("work_date")),assigned_to:String(f.get("assigned_to")||"")||null,status:String(f.get("status")) as never,duration_minutes:Number(f.get("duration_minutes")||0),summary:String(f.get("summary")),exceptions:String(f.get("exceptions")),evidence_reference:String(f.get("evidence_reference")),reviewer_comment:String(f.get("reviewer_comment"))});}}>
        <div><Label htmlFor="work_activity">Activity</Label><select id="work_activity" name="activity_id" required className={inputClass} value={activityId} onChange={e=>setActivityId(e.target.value)}><option value="" disabled>Select an activity</option>{activities.filter(a => a.active || a.id === editingLog?.activity_id || a.id === activityId).map(a=><option key={a.id} value={a.id}>{a.title}{!a.active ? " (Inactive)" : ""}</option>)}{profile.isAdmin && <option value={NEW_ACTIVITY}>Other / Add new activity</option>}</select></div>
        {activityId === NEW_ACTIVITY && <div className="space-y-1"><Label htmlFor="new_activity_title">Activity name</Label><Input id="new_activity_title" name="new_activity_title" placeholder="Enter your activity name" value={newActivityTitle} onChange={e=>setNewActivityTitle(e.target.value)} required minLength={3}/><p className="text-xs text-muted-foreground">Saved to the dropdown for future use under Other / As needed. You can edit its details in Activity Master.</p></div>}
        <Field label="Work date" name="work_date" type="date" required value={editingLog?.work_date ?? today()}/>
        <div><Label>Assigned to</Label>{profile.isAdmin ? <select name="assigned_to" className={inputClass} defaultValue={editingLog?.assigned_to ?? profile.id}><option value="">Unassigned</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name}</option>)}</select> : <><input type="hidden" name="assigned_to" value={profile.id}/><p className="rounded-md border border-input bg-secondary/40 px-3 py-2 text-sm">{members.find(m=>m.id===profile.id)?.full_name ?? "My account"}</p></>}</div>
        <SelectField label="Status" name="status" value={editingLog?.status ?? "Completed"} options={["Not started","In progress","Completed","Exception noted","Not applicable"]}/>
        <Field label="Time spent (minutes)" name="duration_minutes" type="number" value={String(editingLog?.duration_minutes ?? 0)}/>
        <div><Label>Work summary</Label><Textarea name="summary" defaultValue={editingLog?.summary ?? ""}/></div>
        <div><Label>Exceptions / observations</Label><Textarea name="exceptions" defaultValue={editingLog?.exceptions ?? ""}/></div>
        <Field label="Evidence reference (file name / link / reference)" name="evidence_reference" value={editingLog?.evidence_reference}/>
        <Button type="submit" disabled={logMutation.isPending || !activityId || (activityId === NEW_ACTIVITY && newActivityTitle.trim().length < 3)}>Save work log</Button>
        <p className="text-xs text-muted-foreground">Each person can record one log per activity per date. Select another activity for additional work. Add supporting evidence to the referenced approved repository; file upload is not enabled in this release.</p>
      </form>
    </Modal>}
    {query.isPending && <p className="mt-4 text-sm text-muted-foreground">Loading routine work...</p>}
    {query.isError && <p className="mt-4 text-sm text-destructive">Could not load routine work: {(query.error as Error).message}. Apply the database migration first.</p>}
  </AppShell>;
}

function Metric({label,value}:{label:string;value:number}) { return <div className="rounded-lg border border-border bg-card p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div></div>; }
function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}) { return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border bg-background p-5 shadow-xl"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">{title}</h2><Button variant="ghost" size="sm" type="button" onClick={onClose}>Close</Button></div>{children}</div></div>; }
function Field({label,name,value,type="text",required=false}:{label:string;name:string;value?:string;type?:string;required?:boolean}) { return <div className="space-y-1"><Label htmlFor={name}>{label}</Label><Input id={name} name={name} type={type} required={required} defaultValue={value ?? ""}/></div>; }
function SelectField({label,name,value,options}:{label:string;name:string;value:string;options:string[]}) { return <div className="space-y-1"><Label>{label}</Label><select name={name} className={inputClass} defaultValue={value}>{options.map(o=><option key={o}>{o}</option>)}</select></div>; }

