import type { Catalog, Task } from './ia27-measure';

export type PlanPerson = {id:string;full_name:string;job_title?:string};
type PlanTask = Task & {priority:string;roster_id:string|null;shift_date?:string|null};
type PlanRoster = {id:string;activity_id:string;staff_id:string;shift_start:string;shift_end:string;dates:string[]};
export type AnnualAudit={id:string;company_id:string;year:number;quarter:number;code:string;title:string;priority:string;lead_profile_id:string|null;planned_start:string|null;target_date:string|null;stage:string};
export type AnnualTask={id:string;audit_id:string;title:string;assignee_profile_id:string|null;status:string;due_date:string|null};
export type AnnualSupport={audit_id:string;profile_id:string};
type AnnualPlan={companyId:string;audits:AnnualAudit[];tasks:AnnualTask[];supports:AnnualSupport[];profiles:PlanPerson[]};
type TimingIssue={reference:string;activity:string;employee:string;reason:string;quarter:string;start:string;deadline:string};
type PlanRow = {employeeId:string;employee:string;designation:string;date:string;start:string;deadline:string;type:string;reference:string;activity:string;priority:string;status:string;link:string};
const local = (iso:string) => {
 const ms=Date.parse(iso);
 return Number.isFinite(ms)?new Date(ms+19800000).toISOString().slice(0,16).replace('T',' '):'';
};
const finish=(date:string,start:string,end:string)=>{
 const day=Date.parse(date+'T00:00:00Z')+(end<=start?86400000:0);
 return new Date(day).toISOString().slice(0,10)+' '+end.slice(0,5);
};
// Only allocation metadata is returned: no evidence, results, review notes, or KPI scores.
export function monthlyPlan(input:{period:string;people:PlanPerson[];tasks:PlanTask[];catalog:Catalog[];rosters:PlanRoster[];activities:{id:string;title:string}[];links:{activity_id:string;catalog_id:string;priority:string}[];employeeId?:string;annual?:AnnualPlan}){
 const {period,people,tasks,catalog,rosters,activities,links,employeeId,annual}=input;
 const [year,month]=period.split('-').map(Number),end=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10),start=period+'-01';
 const quarter=Math.ceil(month/3),inMonth=(v:string|null)=>!!v&&v>=start&&v<=end;
 const annualAudits=(annual?.audits??[]).filter(a=>a.company_id===annual?.companyId);
 const auditIds=new Set(annualAudits.map(a=>a.id));
 const annualTasks=(annual?.tasks??[]).filter(t=>auditIds.has(t.audit_id));
 const support=(annual?.supports??[]).filter(x=>auditIds.has(x.audit_id));
 const overlaps=(a:AnnualAudit)=>a.planned_start&&a.target_date?a.planned_start<=end&&a.target_date>=start&&a.planned_start<=a.target_date:inMonth(a.planned_start)||inMonth(a.target_date);
 const quarterUnconfirmed=(a:AnnualAudit)=>a.year===year&&a.quarter===quarter&&!a.planned_start&&!a.target_date;
 const assigned=new Set<string>();
 for(const a of annualAudits.filter(a=>overlaps(a)||quarterUnconfirmed(a))){
  if(a.lead_profile_id)assigned.add(a.lead_profile_id);
  for(const x of support.filter(x=>x.audit_id===a.id))assigned.add(x.profile_id);
 }
 for(const t of annualTasks.filter(t=>inMonth(t.due_date)||(!t.due_date&&annualAudits.some(a=>a.id===t.audit_id&&overlaps(a)))))if(t.assignee_profile_id)assigned.add(t.assignee_profile_id);
 const directory=new Map(people.map(p=>[p.id,p]));
 for(const p of annual?.profiles??[])if(assigned.has(p.id)&&!directory.has(p.id))directory.set(p.id,p);
 const staff=[...directory.values()].filter(p=>!employeeId||p.id===employeeId).sort((a,b)=>a.full_name.localeCompare(b.full_name)||a.id.localeCompare(b.id));
 const included=new Map(staff.map(p=>[p.id,p]));
 const rosterById=new Map(rosters.map(r=>[r.id,r]));
 const cat=new Map(catalog.map(c=>[c.id,c]));
 const act=new Map(activities.map(a=>[a.id,a.title]));
 const mapping=new Map(links.map(l=>[l.activity_id,l]));
 const rows:PlanRow[]=[];
 const seen=new Set<string>();
 const timingIssues:TimingIssue[]=[];
 const personCols=(id:string)=>({employeeId:id,employee:included.get(id)?.full_name??'',designation:included.get(id)?.job_title??''});
 for(const t of tasks){
  if(t.period_key!==period||!included.has(t.assigned_to)||t.withdrawn_at||t.status==='Withdrawn')continue;
  const r=t.roster_id?rosterById.get(t.roster_id):undefined;
  const c=cat.get(t.catalog_id);
  const key=t.roster_id&&t.shift_date?t.roster_id+'|'+t.shift_date+'|'+t.assigned_to:'';
  if(key){if(seen.has(key))continue;seen.add(key)}
  const due=local(t.due_at),daily=t.source==='v53';
  rows.push({...personCols(t.assigned_to),date:daily&&t.shift_date?t.shift_date:due.slice(0,10),start:daily&&r?r.shift_start.slice(0,5):'',deadline:due,type:daily?'Daily duty':'Planned work',reference:c?.ref??'',activity:(daily&&r?act.get(r.activity_id):undefined)??c?.title??'Activity unavailable',priority:t.priority,status:t.status,link:daily?'Linked':'Not applicable'});
 }
 for(const r of rosters){
  if(!included.has(r.staff_id))continue;
  const m=mapping.get(r.activity_id),c=m&&cat.get(m.catalog_id);
  for(const date of r.dates){
   if(!date.startsWith(period+'-'))continue;
   const key=r.id+'|'+date+'|'+r.staff_id;
   if(seen.has(key))continue;seen.add(key);
   rows.push({...personCols(r.staff_id),date,start:r.shift_start.slice(0,5),deadline:finish(date,r.shift_start,r.shift_end),type:'Daily duty',reference:c?.ref??'',activity:act.get(r.activity_id)??c?.title??'Routine activity unavailable',priority:m?.priority??'',status:'Not linked – check Daily Duty Management',link:m?'Mapping approved; link pending':'Mapping pending'});
  }
 }
 // Existing annual plan and task records remain separate sources. Engagement responsibility
 // is shown separately from its discrete tasks; neither is duplicated as an SOP duty.
 const auditMap=new Map(annualAudits.map(a=>[a.id,a]));
 const issue=(a:AnnualAudit,activity:string,owner:string|null,reason:string,deadline?:string|null)=>{
  if(employeeId&&owner!==employeeId)return;
  timingIssues.push({reference:a.code,activity,employee:owner?(directory.get(owner)?.full_name??'Employee unavailable'):'Unassigned',reason,quarter:a.year+' Q'+a.quarter,start:a.planned_start??'',deadline:deadline??a.target_date??''});
 };
 for(const a of annualAudits){
  const owners=new Map<string,string>();
  if(a.lead_profile_id)owners.set(a.lead_profile_id,'Lead auditor');
  for(const x of support.filter(x=>x.audit_id===a.id))if(!owners.has(x.profile_id))owners.set(x.profile_id,'Supporting auditor');
  if(!overlaps(a)){
   if(quarterUnconfirmed(a)||a.year===year&&a.quarter===quarter&&a.planned_start&&a.target_date&&a.planned_start>a.target_date){
    const reason='Quarter only / inconsistent dates – monthly timing not confirmed';
    if(!owners.size)issue(a,a.title,null,reason);
    else for(const id of owners.keys())issue(a,a.title,id,reason);
   }
   continue;
  }
  if(!owners.size)issue(a,a.title,null,'Monthly engagement has no assigned audit team');
  for(const [id,role] of owners){
   if(!directory.has(id)){issue(a,a.title,id,'Assigned employee unavailable');continue;}
   if(!included.has(id))continue;
   const key='audit|'+a.id+'|'+id;if(seen.has(key))continue;seen.add(key);
   rows.push({...personCols(id),date:a.planned_start??'',start:'',deadline:a.target_date??'',type:'Annual audit engagement',reference:a.code,activity:a.title,priority:a.priority,status:a.stage,link:role});
  }
 }
 for(const t of annualTasks){
  const a=auditMap.get(t.audit_id)!;
  if(!inMonth(t.due_date)){
   if(!t.due_date&&overlaps(a))issue(a,t.title,t.assignee_profile_id,'Audit task has no confirmed due date','');
   continue;
  }
  if(!t.assignee_profile_id||!directory.has(t.assignee_profile_id)){issue(a,t.title,t.assignee_profile_id,'Monthly audit task has no available assignee',t.due_date);continue;}
  if(!included.has(t.assignee_profile_id))continue;
  const key='audit-task|'+t.id;if(seen.has(key))continue;seen.add(key);
  rows.push({...personCols(t.assignee_profile_id),date:t.due_date??'',start:'',deadline:t.due_date??'',type:'Annual audit task',reference:a.code,activity:t.title+' · '+a.title,priority:a.priority,status:t.status,link:'Assigned audit task'});
 }
 rows.sort((a,b)=>a.employee.localeCompare(b.employee)||a.employeeId.localeCompare(b.employeeId)||a.date.localeCompare(b.date)||a.deadline.localeCompare(b.deadline)||a.activity.localeCompare(b.activity));
 const summary=staff.map(p=>{
  const own=rows.filter(r=>r.employeeId===p.id);
  const daily=own.filter(r=>r.type==='Daily duty').length;
  return {employee:p.full_name,designation:p.job_title??'',daily,planned:own.filter(r=>r.type==='Planned work').length,annualEngagements:own.filter(r=>r.type==='Annual audit engagement').length,annualTasks:own.filter(r=>r.type==='Annual audit task').length,total:own.length,unlinked:own.filter(r=>r.type==='Daily duty'&&r.link!=='Linked').length};
 });
 return {rows,summary,timingIssues,staff};
}
export function monthlyPlanTables(plan:ReturnType<typeof monthlyPlan>,company:string,period:string){
 const title='Monthly audit work allocation | '+company+' | '+period;
 const instructions=[
 [title],['Source: AuditNexa selected company and reporting month. All times are Sri Lanka time.'],
 ['Staff: complete only the last four feedback columns and return to the Internal Audit Manager.'],
 ['Routine, SOP planned work and Annual Audit Plan assignments; engagements and audit tasks are separate responsibilities.'],
 ['Status is a snapshot. Engagements spanning the month use original dates; undated/unassigned items are flagged separately. No KPI or records change.'],
 ];
 const summary=[...instructions,['Employee','Designation','Daily duties','SOP planned work','Total assignment rows','Unlinked daily duties','Annual engagement roles','Annual audit tasks'],...plan.summary.map(s=>[s.employee,s.designation,s.daily,s.planned,s.total,s.unlinked,s.annualEngagements,s.annualTasks])];
 const detail=[...instructions,['Employee','Designation','Work / start date','Shift start','Deadline (SL time)','Work type','SOP / audit ref','Assigned activity','Priority','System status','Linkage / responsibility','Staff completion status','Actual completion date/time','Staff remarks / exceptions','Evidence reference (no confidential details)'],...plan.rows.map(r=>[r.employee,r.designation,r.date,r.start,r.deadline,r.type,r.reference,r.activity,r.priority,r.status,r.link,'','','',''])];
 const timing=[...instructions,['Audit ref','Activity','Employee','Timing / allocation issue','Plan quarter','Planned start','Target / due date'],...plan.timingIssues.map(i=>[i.reference,i.activity,i.employee,i.reason,i.quarter,i.start,i.deadline])];
 return {summary,detail,timing};
}
