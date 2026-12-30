import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { scoreKpis, type Task, type Approval, type Catalog, type Manual } from './ia27-measure';
import { offlineEntry } from './ia27-offline';
import { rosterMonthDates } from './ia27-rosters';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const uuid=z.string().uuid();
const period=z.string().regex(/^2027-(0[1-9]|1[0-2])$/);
const day=z.string().regex(/^2027-(0[1-9]|1[0-2])-([0-2][0-9]|3[01])$/);
const kind=z.enum(['activity','finance','register','strategic','manager','kpi','compliance','implementation','dashboard','clarification','role']);
const line=z.object({kind,ref:z.string().trim().min(1).max(180),title:z.string().trim().min(1).max(1000),basis:z.string().max(4000),details:z.record(z.string(),z.union([z.string().max(10000),z.number(),z.boolean(),z.null()]))});
const common=z.object({company_id:uuid,period_key:period});
const action=z.discriminatedUnion('op',[
 common.extend({op:z.literal('import'),items:z.array(line).min(1).max(650)}),
 common.extend({op:z.literal('activity_map'),activity_id:uuid,catalog_id:uuid,priority:z.enum(['P1','P2','P3','P4'])}),
 common.extend({op:z.literal('sync_rosters')}),
 common.extend({op:z.literal('map'),profile_id:uuid,role_ref:z.string().min(1).max(180),supervisor_id:uuid.nullable()}),
 common.extend({op:z.literal('assign'),catalog_id:uuid,assigned_to:uuid,due_at:z.string().datetime({offset:true}),priority:z.enum(['P1','P2','P3','P4'])}),
 common.extend({op:z.literal('link'),catalog_id:uuid,roster_id:uuid,shift_date:day.optional(),priority:z.enum(['P1','P2','P3','P4'])}),
 common.extend({op:z.literal('submit'),id:uuid,revision:z.number().int().min(0),status:z.enum(['In progress','Submitted','N/A requested']),evidence:z.string().trim().max(4000),result:z.string().trim().max(10000),offline_reason:z.string().trim().max(1000).optional(),reported_at:z.string().datetime({offset:true}).nullable().optional()}),
 common.extend({op:z.literal('review'),id:uuid,revision:z.number().int().min(0),decision:z.enum(['Verified','Rework','N/A approved']),accuracy:z.boolean(),confirm_offline_time:z.boolean().optional(),note:z.string().trim().min(5).max(4000)}),
 common.extend({op:z.literal('approve'),profile_id:uuid,catalog_id:uuid,target:z.number().gt(0).lte(1),weight:z.number().gt(0).lte(1),measure:z.enum(['completion','timeliness','accuracy','documentation','manual']),scope_kind:z.union([kind,z.literal('')]),scope_ref:z.string().max(180)}),
 common.extend({op:z.literal('snapshot'),profile_id:uuid,note:z.string().trim().min(5).max(4000)}),
 common.extend({op:z.literal('reassign'),id:uuid,revision:z.number().int().min(0),assigned_to:uuid,note:z.string().trim().min(5).max(4000)}),
 common.extend({op:z.literal('manual'),profile_id:uuid,catalog_id:uuid,numerator:z.number().min(0),denominator:z.number().min(0),evidence:z.string().trim().min(5).max(4000)}),
]);
async function setup(userId:string,claims:unknown,company:string){
 const {requireActor}=await import('@/lib/authz.server');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const actor=await requireActor(userId,(claims as {email?:string}|null)?.email);
 const db=supabaseAdmin as unknown as SupabaseClient;
 const c=await db.from('companies').select('id').eq('id',company).maybeSingle();
 if(c.error||!c.data)throw Error('Company not available.');
 const allocations=await db.from('member_company_allocations').select('profile_id').eq('company_id',company);
 if(allocations.error)throw Error(allocations.error.message);
 const members=new Set((allocations.data??[]).map(x=>x.profile_id as string));
 if(!actor.isAdmin&&!members.has(actor.profileId))throw Error('Company access required.');
 return {db,actor,members};
}
function ensure<T>(r:{data:T,error:{message:string}|null}):T{if(r.error)throw Error(r.error.message);return r.data;}
async function rows(db:SupabaseClient,table:string,company:string,periodKey?:string){
 const out:Record<string,unknown>[]=[];
 for(let page=0;page<20;page++){
  let q=db.from(table).select('*').eq('company_id',company);
  if(periodKey)q=q.eq('period_key',periodKey);
  const res=ensure(await q.order(table==='ia27_role_map'||table==='ia27_kpi_approvals'||table==='ia27_manual_measurements'?'profile_id':'id').range(page*1000,page*1000+999))??[];
  out.push(...res);if(res.length<1000)return out;
 }
 throw Error('Report too large; narrow the period.');
}
async function getLive(db:SupabaseClient,task:{source:string;roster_id:string;shift_date:string;assigned_to:string}){
 if(task.source!=='v53')return null;
 const r=ensure(await db.from('v53_duty_records').select('status,submitted_at,updated_at,evidence_reference,summary,staff_id,offline_entry').eq('roster_id',task.roster_id).eq('shift_date',task.shift_date).maybeSingle());
 return r&&r.staff_id===task.assigned_to?r:null;
}
async function workspace(db:SupabaseClient,actor:{profileId:string;isAdmin:boolean},members:Set<string>,data:{company_id:string;period_key:string}){
 const [catalog,mappings,allTasks,approvals,manual,people,rosters,activities,activityLinks]=await Promise.all([
  rows(db,'ia27_catalog',data.company_id),rows(db,'ia27_role_map',data.company_id),
  rows(db,'ia27_tasks',data.company_id,data.period_key),rows(db,'ia27_kpi_approvals',data.company_id,data.period_key),rows(db,'ia27_manual_measurements',data.company_id,data.period_key),
  db.from('profiles').select('id,full_name,job_title').is('revoked_at',null),
  db.from('v53_duty_rosters').select('id,activity_id,staff_id,weekday,shift_start,shift_end,effective_from,effective_to,active').eq('company_id',data.company_id).eq('active',true),
  actor.isAdmin?db.from('routine_activities').select('id,title').eq('active',true):Promise.resolve({data:[],error:null}),
  actor.isAdmin?db.from('ia27_activity_links').select('activity_id,catalog_id,priority,approved_at').eq('company_id',data.company_id):Promise.resolve({data:[],error:null})
 ]);
 const permitted=new Set([actor.profileId,...mappings.filter(m=>m.supervisor_id===actor.profileId&&members.has(String(m.profile_id))).map(m=>String(m.profile_id))]);
 const canSee=(id:unknown)=>actor.isAdmin||permitted.has(String(id));
 const visible=allTasks.filter(t=>canSee(t.assigned_to));
 // Fetch only linked duty submissions in the requested period/company; never ask staff to re-enter.
 const linked=visible.filter(t=>t.source==='v53');
 const liveMap=new Map<string,Record<string,unknown>>();
 for(let i=0;i<linked.length;i+=50){
  await Promise.all(linked.slice(i,i+50).map(async t=>{const live=await getLive(db,t as never);if(live)liveMap.set(String(t.id),live)}));
 }
 const unlinkedByEmployee:Record<string,number>={};
 for(const r of ensure(rosters)??[]){if(!canSee(r.staff_id))continue;const missing=rosterMonthDates(r,data.period_key).filter(day=>!visible.some(t=>t.roster_id===r.id&&t.shift_date===day&&t.assigned_to===r.staff_id&&!t.withdrawn_at)).length;if(missing)unlinkedByEmployee[r.staff_id]=(unlinkedByEmployee[r.staff_id]??0)+missing;}
 const tasks=visible.map(t=>{if(t.withdrawn_at)return {...t,status:'Withdrawn'};if(t.source!=='v53')return t;const r=liveMap.get(String(t.id));const valid=r&&t.source_version===r.updated_at;const status=valid?t.status:r?.status==='Not applicable'&&r.submitted_at?'N/A requested':r?.submitted_at&&['Completed','Exception noted'].includes(String(r.status))?'Submitted':r?'In progress':'Assigned';return {...t,status,live_version:r?.updated_at??null,submitted_at:r?.submitted_at??null,offline_entry:r?.offline_entry??null,offline_time_confirmed:valid?t.offline_time_confirmed:false,evidence:r?.evidence_reference??'',result:r?.summary??'',reviewed_at:valid?t.reviewed_at:null,reviewer_id:valid?t.reviewer_id:null,accuracy:valid?t.accuracy:null};});
 return {catalog,mappings:mappings.filter(m=>canSee(m.profile_id)),tasks,approvals:approvals.filter(a=>canSee(a.profile_id)),manual:manual.filter(m=>canSee(m.profile_id)),people:(ensure(people)??[]).filter(p=>actor.isAdmin?members.has(p.id)||p.id===actor.profileId:canSee(p.id)),rosters:actor.isAdmin?(ensure(rosters)??[]).filter(r=>rosterMonthDates(r,data.period_key).length>0&&(members.has(r.staff_id)||r.staff_id===actor.profileId)&&(ensure(people)??[]).some(p=>p.id===r.staff_id)):[],unlinkedByEmployee,rosterActivities:ensure(activities)??[],activityLinks:ensure(activityLinks)??[],actorId:actor.profileId,isAdmin:actor.isAdmin};
}
export const loadIA27=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((x:unknown)=>common.parse(x)).handler(async({data,context})=>{
 const {db,actor,members}=await setup(context.userId,context.claims,data.company_id);
 const result=await workspace(db,actor,members,data);
 const snapshots=ensure(await db.from('ia27_kpi_snapshots').select('id,profile_id,period_key,revision,score,source_fingerprint,calculation,approved_by,note,approved_at').eq('company_id',data.company_id).eq('period_key',data.period_key).order('revision',{ascending:false}))??[];
 const visible=new Set([actor.profileId,...result.mappings.filter(m=>m.supervisor_id===actor.profileId).map(m=>String(m.profile_id))]);
 return {...result,snapshots:snapshots.filter(s=>actor.isAdmin||visible.has(s.profile_id))};
});
export const changeIA27=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:unknown)=>action.parse(x)).handler(async({data:d,context})=>{
 const {db,actor,members}=await setup(context.userId,context.claims,d.company_id);
 const company=d.company_id, base={company_id:company}, me=actor.profileId;
 const admin=()=>{if(!actor.isAdmin)throw Error('Administrator only.');};
 const member=async(id:string)=>{const p=ensure(await db.from('profiles').select('id').eq('id',id).is('revoked_at',null).maybeSingle());if(!p||(!members.has(id)&&id!==me))throw Error('Select an active company member.');};
 const catalog=async(id:string)=>{const c=ensure(await db.from('ia27_catalog').select('*').eq('company_id',company).eq('id',id).single());return c;};
 const independent=async(id:string)=>{if(id===me)throw Error('Self approval is not permitted.');await member(id);if(actor.isAdmin)return;const m=ensure(await db.from('ia27_role_map').select('supervisor_id').eq('company_id',company).eq('profile_id',id).maybeSingle());if(m?.supervisor_id!==me)throw Error('Assigned supervisor or administrator only.');};
 const audit=async(event:string,details:Record<string,string|number|boolean|null>)=>{const {logSystemEvent}=await import('@/lib/authz.server');await logSystemEvent(me,event,details);};
 if(d.op==='activity_map'||d.op==='sync_rosters'){
  admin();
  if(d.op==='activity_map'){
   const c=await catalog(d.catalog_id);
   if(!['activity','finance'].includes(c.kind))throw Error('Select a daily SOP activity or finance verification.');
   const a=ensure(await db.from('routine_activities').select('id').eq('id',d.activity_id).eq('active',true).maybeSingle());if(!a)throw Error('Select an active routine activity.');
   const prior=ensure(await db.from('ia27_activity_links').select('catalog_id,priority').eq('company_id',company).eq('activity_id',d.activity_id).maybeSingle());
   if(prior&&(prior.catalog_id!==d.catalog_id||prior.priority!==d.priority))throw Error('An approved mapping already exists. Historical links are protected; request a reviewed mapping change.');
   if(!prior)ensure(await db.from('ia27_activity_links').insert({...base,activity_id:d.activity_id,catalog_id:d.catalog_id,priority:d.priority,approved_by:me}));
   await audit('IA27 activity mapping approved',{company,activityId:d.activity_id,catalogId:d.catalog_id,priority:d.priority});
  }
  let q=db.from('v53_duty_rosters').select('id').eq('company_id',company).lte('effective_from','2027-12-31').or('effective_to.is.null,effective_to.gte.2027-01-01');
  if(d.op==='activity_map')q=q.eq('activity_id',d.activity_id);
  const rr=ensure(await q.limit(500))??[];
  const results:Record<string,number>={linked:0,unmapped:0,conflict:0,failed:0,other:0};
  for(const r of rr){const res=await db.rpc('ia27_sync_roster',{p_roster:r.id,p_actor:me});if(res.error){results.failed++;continue;}const v=res.data as {status:string;linked:number};results.linked+=v.linked??0;if(v.status==='unmapped')results.unmapped++;else if(v.status==='conflict')results.conflict++;else if(v.status!=='linked'&&v.status!=='inactive')results.other++;}
  return {ok:true,sync:results};
 }
 if(d.op==='snapshot'){
  await independent(d.profile_id);
  const r=await workspace(db,actor,members,d);
  const role=r.mappings.find(m=>m.profile_id===d.profile_id)?.role_ref;
  const definitions=r.catalog.filter(c=>c.kind==='kpi'&&(c.details as Record<string,unknown>)?.role_ref===role);
  const approvals=r.approvals.filter(a=>a.profile_id===d.profile_id),tasks=(r.tasks as Record<string,unknown>[]).filter(t=>t.assigned_to===d.profile_id),manual=r.manual.filter(m=>m.profile_id===d.profile_id);
  if(r.unlinkedByEmployee[d.profile_id])throw Error('Unlinked daily duty occurrences must be reconciled before signing the KPI score.');
  const calc=scoreKpis(tasks as unknown as Task[],r.catalog as unknown as Catalog[],approvals as unknown as Approval[],manual as unknown as Manual[],d.profile_id,d.period_key,Date.now());
  if(!definitions.length||definitions.length!==approvals.length||approvals.some(a=>!definitions.some(c=>c.id===a.catalog_id))||calc.score===null)throw Error('Month must be closed, every role KPI approved, weights complete and all eligible work resolved before signing.');
  const normalized={role,task_versions:tasks.map(t=>({id:t.id,revision:t.revision,live_version:t.live_version??null})).sort((a,b)=>String(a.id).localeCompare(String(b.id))),plans:approvals.slice().sort((a,b)=>String(a.catalog_id).localeCompare(String(b.catalog_id))),manual:manual.slice().sort((a,b)=>String(a.catalog_id).localeCompare(String(b.catalog_id))),calculation:calc};
  const {createHash}=await import('node:crypto');const source_fingerprint=createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  const prior=ensure(await db.from('ia27_kpi_snapshots').select('revision,source_fingerprint').eq('company_id',company).eq('profile_id',d.profile_id).eq('period_key',d.period_key).order('revision',{ascending:false}).limit(1))??[];
  if(prior[0]?.source_fingerprint===source_fingerprint)throw Error('This exact calculation has already been signed.');
  ensure(await db.from('ia27_kpi_snapshots').insert({...base,profile_id:d.profile_id,period_key:d.period_key,revision:(prior[0]?.revision??0)+1,score:calc.score,source_fingerprint,calculation:normalized,approved_by:me,note:d.note}));
  return {ok:true};
 }
 if(d.op==='reassign'){
  admin();await member(d.assigned_to);
  const t=ensure(await db.from('ia27_tasks').select('*').eq('company_id',company).eq('period_key',d.period_key).eq('id',d.id).single());
  if(t.revision!==d.revision||t.source!=='planned'||t.status!=='Assigned'||t.assigned_to===d.assigned_to)throw Error('Only unstarted planned work can be reassigned. Use the existing roster workflow for daily duties.');
  const linked=ensure(await db.from('ia27_entries').select('id').eq('company_id',company).eq('task_id',t.id).limit(1))??[];
  if(linked.length)throw Error('Task has linked register records; review manually rather than changing ownership.');
  const saved=ensure(await db.from('ia27_tasks').update({assigned_to:d.assigned_to,review_note:'Reassignment: '+d.note,revision:t.revision+1}).eq('company_id',company).eq('id',t.id).eq('revision',t.revision).select('id').maybeSingle());
  if(!saved)throw Error('Concurrent change, refresh.');
  await audit('IA27 task reassigned',{company,taskId:t.id,formerAssignee:t.assigned_to,newAssignee:d.assigned_to});return {ok:true};
 }
 if(d.op==='import'){admin();const unique=new Map(d.items.map(r=>[r.kind+'|'+r.ref,r]));ensure(await db.from('ia27_catalog').upsert([...unique.values()].map(r=>({...base,...r,created_by:me})),{onConflict:'company_id,kind,ref',ignoreDuplicates:true}));return {ok:true};}
 if(d.op==='map'){admin();await member(d.profile_id);if(d.supervisor_id)await member(d.supervisor_id);const role=ensure(await db.from('ia27_catalog').select('id').eq('company_id',company).eq('kind','role').eq('ref',d.role_ref).single());if(!role)throw Error('Role not found.');ensure(await db.from('ia27_role_map').upsert({...base,profile_id:d.profile_id,role_ref:d.role_ref,supervisor_id:d.supervisor_id,updated_by:me,updated_at:new Date().toISOString()}));await audit('IA27 role mapped',{profileId:d.profile_id,company});return {ok:true};}
 if(d.op==='assign'||d.op==='link'){
  admin();const c=await catalog(d.catalog_id);if(['role','kpi'].includes(c.kind))throw Error('Select an operational catalog entry.');
  let fields:Record<string,unknown>;
  if(d.op==='assign'){await member(d.assigned_to);const linked=ensure(await db.from('ia27_tasks').select('id').eq('company_id',company).eq('catalog_id',c.id).eq('assigned_to',d.assigned_to).eq('period_key',d.period_key).eq('source','v53').is('withdrawn_at',null).limit(1))??[];if(linked.length)throw Error('Reference already linked to existing daily duty for this employee; do not duplicate.');const local=new Date(Date.parse(d.due_at)+19800000).toISOString().slice(0,7);if(local!==d.period_key)throw Error('Deadline must be within the selected reporting month in Sri Lanka.');fields={assigned_to:d.assigned_to,due_at:d.due_at,source:'planned'};}
  else{
   const r=ensure(await db.from('v53_duty_rosters').select('*').eq('company_id',company).eq('id',d.roster_id).single());await member(r.staff_id);
   if(!r.active)throw Error('Roster is inactive.');
   const approvedMap=ensure(await db.from('ia27_activity_links').select('catalog_id').eq('company_id',company).eq('activity_id',r.activity_id).maybeSingle());if(approvedMap&&approvedMap.catalog_id!==c.id)throw Error('This roster has an approved automatic SOP mapping. Use its matching reference.');
   const planned=ensure(await db.from('ia27_tasks').select('id').eq('company_id',company).eq('catalog_id',c.id).eq('assigned_to',r.staff_id).eq('period_key',d.period_key).eq('source','planned').limit(1))??[];if(planned.length)throw Error('Existing planned work for this reference must be reconciled before linking daily duties.');
   const valid=rosterMonthDates(r,d.period_key).filter(x=>!d.shift_date||x===d.shift_date);
   if(!valid.length)throw Error('No roster occurrences in this period.');
   const records=valid.map(x=>{const start=Date.parse(x+'T'+r.shift_start.slice(0,5)+':00+05:30');let end=Date.parse(x+'T'+r.shift_end.slice(0,5)+':00+05:30');if(end<=start)end+=86400000;return {...base,assigned_to:r.staff_id,due_at:new Date(end).toISOString(),source:'v53',roster_id:d.roster_id,shift_date:x,catalog_id:d.catalog_id,priority:d.priority,period_key:d.period_key,created_by:me};});
   const existing=ensure(await db.from('ia27_tasks').select('shift_date').eq('company_id',company).eq('roster_id',d.roster_id).in('shift_date',valid))??[];
   const missing=records.filter(x=>!existing.some(e=>e.shift_date===x.shift_date));
   if(missing.length)ensure(await db.from('ia27_tasks').insert(missing));
   return {ok:true};
  }
  ensure(await db.from('ia27_tasks').insert({...base,...fields,catalog_id:d.catalog_id,priority:d.priority,period_key:d.period_key,created_by:me}));return {ok:true};
 }
 if(d.op==='approve'||d.op==='manual'){
  await independent(d.profile_id);const c=await catalog(d.catalog_id);const map=ensure(await db.from('ia27_role_map').select('role_ref').eq('company_id',company).eq('profile_id',d.profile_id).single());if(c.kind!=='kpi'||c.details?.role_ref!==map.role_ref)throw Error('KPI not assigned to this employee role.');
  if(d.op==='approve'){if(['kpi','role'].includes(d.scope_kind))throw Error('Invalid measurement scope.');ensure(await db.from('ia27_kpi_approvals').upsert({...base,profile_id:d.profile_id,catalog_id:d.catalog_id,period_key:d.period_key,target:d.target,weight:d.weight,measure:d.measure,scope_kind:d.scope_kind,scope_ref:d.scope_ref,approved_by:me,approved_at:new Date().toISOString()}));}
  else{const a=ensure(await db.from('ia27_kpi_approvals').select('measure').eq('company_id',company).eq('profile_id',d.profile_id).eq('catalog_id',d.catalog_id).eq('period_key',d.period_key).single());if(a.measure!=='manual'||d.numerator>d.denominator)throw Error('Invalid manual measure.');ensure(await db.from('ia27_manual_measurements').upsert({...base,profile_id:d.profile_id,catalog_id:d.catalog_id,period_key:d.period_key,numerator:d.numerator,denominator:d.denominator,evidence:d.evidence,reviewed_by:me,reviewed_at:new Date().toISOString()}));}
  await audit('IA27 KPI '+d.op,{profileId:d.profile_id,company,catalogId:d.catalog_id});return {ok:true};
 }
 const t=ensure(await db.from('ia27_tasks').select('*').eq('company_id',company).eq('period_key',d.period_key).eq('id',d.id).single());
 if(t.withdrawn_at)throw Error('This future assignment was withdrawn; historical record retained.');
 if(t.revision!==d.revision)throw Error('Record changed. Refresh before retrying.');
 let changes:Record<string,unknown>;
 if(d.op==='submit'){
  if(t.source!=='planned'||!['Assigned','In progress','Rework'].includes(t.status))throw Error('Only open planned tasks can be submitted here. Linked duty records are entered in Daily Duty Management.');
  const proxy=t.assigned_to!==me;if(proxy){admin();await member(t.assigned_to);}
  if(!proxy&&(d.offline_reason||d.reported_at))throw Error('Offline entry applies only to another employee.');
  const provenance=proxy?offlineEntry(me,t.assigned_to,actor.isAdmin,d.offline_reason??'',d.reported_at??null,Date.now(),Date.parse(t.created_at)):null;
  if(d.status!=='In progress'&&(!d.evidence||!d.result))throw Error('Evidence and result/reason are required.');
  changes={status:d.status,result:d.result,evidence:d.evidence,submitted_at:d.status==='In progress'?null:new Date().toISOString(),reviewed_at:null,reviewer_id:null,accuracy:null,review_note:'',offline_entry:provenance,offline_time_confirmed:false};
 }else{
  await independent(t.assigned_to);
  const live=await getLive(db,t);
  const changed=t.source==='v53'&&live?.updated_at!==t.source_version;
  const effectiveStatus=t.source==='v53'&&changed?(live?.status==='Not applicable'&&live.submitted_at?'N/A requested':live?.submitted_at&&['Completed','Exception noted'].includes(live.status)?'Submitted':'Assigned'):t.status;
  if(!['Submitted','N/A requested'].includes(effectiveStatus)|| (d.decision==='N/A approved'&&effectiveStatus!=='N/A requested')||(d.decision==='Verified'&&effectiveStatus!=='Submitted'))throw Error('Review decision does not match task status.');
  const evidence=t.source==='v53'?live?.evidence_reference:t.evidence;
  if(d.decision!=='Rework'&&!evidence?.trim())throw Error('Approval requires evidence.');
  const provenance=t.source==='v53'?live?.offline_entry:t.offline_entry;
  if(d.confirm_offline_time&&(!provenance?.reported_at||d.decision!=='Verified'))throw Error('Offline timestamp can only be confirmed with a verified submission.');
  changes={status:d.decision,offline_time_confirmed:!!d.confirm_offline_time,review_note:d.note,reviewer_id:me,reviewed_at:new Date().toISOString(),accuracy:d.decision==='Verified'?d.accuracy:null,source_version:live?.updated_at??null};
 }
 const saved=ensure(await db.from('ia27_tasks').update({...changes,revision:t.revision+1}).eq('id',t.id).eq('company_id',company).eq('revision',t.revision).select('id').maybeSingle());
 if(!saved)throw Error('Concurrent change: refresh before retrying.');
 return {ok:true};
});
