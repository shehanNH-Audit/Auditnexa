import type { Catalog, Task } from './ia27-measure';

export type PlanPerson = {id:string;full_name:string;job_title?:string};
type PlanTask = Task & {priority:string;roster_id:string|null;shift_date?:string|null};
type PlanRoster = {id:string;activity_id:string;staff_id:string;shift_start:string;shift_end:string;dates:string[]};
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
export function monthlyPlan(input:{period:string;people:PlanPerson[];tasks:PlanTask[];catalog:Catalog[];rosters:PlanRoster[];activities:{id:string;title:string}[];links:{activity_id:string;catalog_id:string;priority:string}[];employeeId?:string}){
 const {period,people,tasks,catalog,rosters,activities,links,employeeId}=input;
 const staff=people.filter(p=>!employeeId||p.id===employeeId).sort((a,b)=>a.full_name.localeCompare(b.full_name)||a.id.localeCompare(b.id));
 const included=new Map(staff.map(p=>[p.id,p]));
 const rosterById=new Map(rosters.map(r=>[r.id,r]));
 const cat=new Map(catalog.map(c=>[c.id,c]));
 const act=new Map(activities.map(a=>[a.id,a.title]));
 const mapping=new Map(links.map(l=>[l.activity_id,l]));
 const rows:PlanRow[]=[];
 const seen=new Set<string>();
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
 rows.sort((a,b)=>a.employee.localeCompare(b.employee)||a.employeeId.localeCompare(b.employeeId)||a.date.localeCompare(b.date)||a.deadline.localeCompare(b.deadline)||a.activity.localeCompare(b.activity));
 const summary=staff.map(p=>{
  const own=rows.filter(r=>r.employeeId===p.id);
  const daily=own.filter(r=>r.type==='Daily duty').length;
  return {employee:p.full_name,designation:p.job_title??'',daily,planned:own.length-daily,total:own.length,unlinked:own.filter(r=>r.type==='Daily duty'&&r.link!=='Linked').length};
 });
 return {rows,summary};
}
export function monthlyPlanTables(plan:ReturnType<typeof monthlyPlan>,company:string,period:string){
 const title='Monthly audit work allocation | '+company+' | '+period;
 const instructions=[
 [title],['Source: AuditNexa selected company and reporting month. All times are Sri Lanka time.'],
 ['Staff: complete only the last four feedback columns and return to the Internal Audit Manager.'],
 ['System status is a snapshot. Unlinked daily duties must be checked in Daily Duty Management; no completion status is assumed.'],
 ['This workbook is for offline coordination only. It does not approve work, change AuditNexa or calculate individual KPI scores.'],
 ];
 const summary=[...instructions,['Employee','Designation','Daily duties','Planned work','Total allocated','Unlinked daily duties'],...plan.summary.map(s=>[s.employee,s.designation,s.daily,s.planned,s.total,s.unlinked])];
 const detail=[...instructions,['Employee','Designation','Work / shift date','Shift start','Deadline (SL time)','Work type','SOP ref','Assigned activity','Priority','System status','SOP linkage','Staff completion status','Actual completion date/time','Staff remarks / exceptions','Evidence reference (no confidential details)'],...plan.rows.map(r=>[r.employee,r.designation,r.date,r.start,r.deadline,r.type,r.reference,r.activity,r.priority,r.status,r.link,'','','',''])];
 return {summary,detail};
}
