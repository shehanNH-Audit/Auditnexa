import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const uuid=z.string().uuid();
const period=z.string().regex(/^2027-(0[1-9]|1[0-2])$/);
const day=z.string().regex(/^2027-(0[1-9]|1[0-2])-([0-2][0-9]|3[01])$/);
const kind=z.enum(['activity','finance','register','strategic','manager','kpi','compliance','implementation','dashboard','clarification','role']);
const line=z.object({kind,ref:z.string().trim().min(1).max(180),title:z.string().trim().min(1).max(1000),basis:z.string().max(4000),details:z.record(z.string(),z.union([z.string().max(10000),z.number(),z.boolean(),z.null()]))});
const common=z.object({company_id:uuid,period_key:period});
const action=z.discriminatedUnion('op',[
 common.extend({op:z.literal('import'),items:z.array(line).min(1).max(650)}),
 common.extend({op:z.literal('map'),profile_id:uuid,role_ref:z.string().min(1).max(180),supervisor_id:uuid.nullable()}),
 common.extend({op:z.literal('assign'),catalog_id:uuid,assigned_to:uuid,due_at:z.string().datetime({offset:true}),priority:z.enum(['P1','P2','P3','P4'])}),
 common.extend({op:z.literal('link'),catalog_id:uuid,roster_id:uuid,shift_date:day.optional(),priority:z.enum(['P1','P2','P3','P4'])}),
 common.extend({op:z.literal('submit'),id:uuid,revision:z.number().int().min(0),status:z.enum(['In progress','Submitted','N/A requested']),evidence:z.string().trim().max(4000),result:z.string().trim().max(10000)}),
 common.extend({op:z.literal('review'),id:uuid,revision:z.number().int().min(0),decision:z.enum(['Verified','Rework','N/A approved']),accuracy:z.boolean(),note:z.string().trim().min(5).max(4000)}),
 common.extend({op:z.literal('approve'),profile_id:uuid,catalog_id:uuid,target:z.number().gt(0).lte(1),weight:z.number().gt(0).lte(1),measure:z.enum(['completion','timeliness','accuracy','documentation','manual']),scope_kind:z.union([kind,z.literal('')]),scope_ref:z.string().max(180)}),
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
 const r=ensure(await db.from('v53_duty_records').select('status,submitted_at,updated_at,evidence_reference,summary,staff_id').eq('roster_id',task.roster_id).eq('shift_date',task.shift_date).maybeSingle());
 return r&&r.staff_id===task.assigned_to?r:null;
}
export const loadIA27=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((x:unknown)=>common.parse(x)).handler(async({data,context})=>{
 const {db,actor,members}=await setup(context.userId,context.claims,data.company_id);
 const [catalog,mappings,allTasks,approvals,manual,people,rosters]=await Promise.all([
  rows(db,'ia27_catalog',data.company_id),rows(db,'ia27_role_map',data.company_id),
  rows(db,'ia27_tasks',data.company_id,data.period_key),rows(db,'ia27_kpi_approvals',data.company_id,data.period_key),rows(db,'ia27_manual_measurements',data.company_id,data.period_key),
  db.from('profiles').select('id,full_name,job_title').is('revoked_at',null),
  actor.isAdmin?db.from('v53_duty_rosters').select('id,activity_id,staff_id,weekday,shift_start,shift_end,effective_from,effective_to,active').eq('company_id',data.company_id):Promise.resolve({data:[],error:null})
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
 const tasks=visible.map(t=>{if(t.source!=='v53')return t;const r=liveMap.get(String(t.id));const valid=r&&t.source_version===r.updated_at;const status=valid?t.status:r?.status==='Not applicable'&&r.submitted_at?'N/A requested':r?.submitted_at&&['Completed','Exception noted'].includes(String(r.status))?'Submitted':r?'In progress':'Assigned';return {...t,status,live_version:r?.updated_at??null,submitted_at:r?.submitted_at??null,evidence:r?.evidence_reference??'',result:r?.summary??'',reviewed_at:valid?t.reviewed_at:null,reviewer_id:valid?t.reviewer_id:null,accuracy:valid?t.accuracy:null};});
 return {catalog,mappings:mappings.filter(m=>canSee(m.profile_id)),tasks,approvals:approvals.filter(a=>canSee(a.profile_id)),manual:manual.filter(m=>canSee(m.profile_id)),people:(ensure(people)??[]).filter(p=>actor.isAdmin?members.has(p.id)||p.id===actor.profileId:canSee(p.id)),rosters:ensure(rosters)??[],actorId:actor.profileId,isAdmin:actor.isAdmin};
});
export const changeIA27=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:unknown)=>action.parse(x)).handler(async({data:d,context})=>{
 const {db,actor,members}=await setup(context.userId,context.claims,d.company_id);
 const company=d.company_id, base={company_id:company}, me=actor.profileId;
 const admin=()=>{if(!actor.isAdmin)throw Error('Administrator only.');};
 const member=async(id:string)=>{const p=ensure(await db.from('profiles').select('id').eq('id',id).is('revoked_at',null).maybeSingle());if(!p||(!members.has(id)&&id!==me))throw Error('Select an active company member.');};
 const catalog=async(id:string)=>{const c=ensure(await db.from('ia27_catalog').select('*').eq('company_id',company).eq('id',id).single());return c;};
 const independent=async(id:string)=>{if(id===me)throw Error('Self approval is not permitted.');await member(id);if(actor.isAdmin)return;const m=ensure(await db.from('ia27_role_map').select('supervisor_id').eq('company_id',company).eq('profile_id',id).maybeSingle());if(m?.supervisor_id!==me)throw Error('Assigned supervisor or administrator only.');};
 const audit=async(event:string,details:Record<string,string|number|boolean|null>)=>{const {logSystemEvent}=await import('@/lib/authz.server');await logSystemEvent(me,event,details);};
 if(d.op==='import'){admin();const unique=new Map(d.items.map(r=>[r.kind+'|'+r.ref,r]));ensure(await db.from('ia27_catalog').upsert([...unique.values()].map(r=>({...base,...r,created_by:me})),{onConflict:'company_id,kind,ref',ignoreDuplicates:true}));return {ok:true};}
 if(d.op==='map'){admin();await member(d.profile_id);if(d.supervisor_id)await member(d.supervisor_id);const role=ensure(await db.from('ia27_catalog').select('id').eq('company_id',company).eq('kind','role').eq('ref',d.role_ref).single());if(!role)throw Error('Role not found.');ensure(await db.from('ia27_role_map').upsert({...base,profile_id:d.profile_id,role_ref:d.role_ref,supervisor_id:d.supervisor_id,updated_by:me,updated_at:new Date().toISOString()}));await audit('IA27 role mapped',{profileId:d.profile_id,company});return {ok:true};}
 if(d.op==='assign'||d.op==='link'){
  admin();const c=await catalog(d.catalog_id);if(['role','kpi'].includes(c.kind))throw Error('Select an operational catalog entry.');
  let fields:Record<string,unknown>;
  if(d.op==='assign'){await member(d.assigned_to);const local=new Date(Date.parse(d.due_at)+19800000).toISOString().slice(0,7);if(local!==d.period_key)throw Error('Deadline must be within the selected reporting month in Sri Lanka.');fields={assigned_to:d.assigned_to,due_at:d.due_at,source:'planned'};}
  else{
   const r=ensure(await db.from('v53_duty_rosters').select('*').eq('company_id',company).eq('id',d.roster_id).single());await member(r.staff_id);
   if(!r.active)throw Error('Roster is inactive.');
   const [y,m]=d.period_key.split('-').map(Number);const last=new Date(Date.UTC(y,m,0)).getUTCDate();
   const dates=d.shift_date?[d.shift_date]:Array.from({length:last},(_,i)=>d.period_key+'-'+String(i+1).padStart(2,'0'));
   const valid=dates.filter(x=>x.startsWith(d.period_key)&&x>=r.effective_from&&(!r.effective_to||x<=r.effective_to)&&new Date(x+'T12:00:00Z').getUTCDay()===r.weekday);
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
 if(t.revision!==d.revision)throw Error('Record changed. Refresh before retrying.');
 let changes:Record<string,unknown>;
 if(d.op==='submit'){
  if(t.assigned_to!==me||t.source!=='planned'||!['Assigned','In progress','Rework'].includes(t.status))throw Error('Only the assigned employee can submit an open planned task. Linked duty records are entered in Daily Duty Management.');
  if(d.status!=='In progress'&&(!d.evidence||!d.result))throw Error('Evidence and result/reason are required.');
  changes={status:d.status,result:d.result,evidence:d.evidence,submitted_at:d.status==='In progress'?null:new Date().toISOString(),reviewed_at:null,reviewer_id:null,accuracy:null,review_note:''};
 }else{
  await independent(t.assigned_to);
  const live=await getLive(db,t);
  const changed=t.source==='v53'&&live?.updated_at!==t.source_version;
  const effectiveStatus=t.source==='v53'&&changed?(live?.status==='Not applicable'&&live.submitted_at?'N/A requested':live?.submitted_at&&['Completed','Exception noted'].includes(live.status)?'Submitted':'Assigned'):t.status;
  if(!['Submitted','N/A requested'].includes(effectiveStatus)|| (d.decision==='N/A approved'&&effectiveStatus!=='N/A requested')||(d.decision==='Verified'&&effectiveStatus!=='Submitted'))throw Error('Review decision does not match task status.');
  const evidence=t.source==='v53'?live?.evidence_reference:t.evidence;
  if(d.decision!=='Rework'&&!evidence?.trim())throw Error('Approval requires evidence.');
  changes={status:d.decision,review_note:d.note,reviewer_id:me,reviewed_at:new Date().toISOString(),accuracy:d.decision==='Verified'?d.accuracy:null,source_version:live?.updated_at??null};
 }
 const saved=ensure(await db.from('ia27_tasks').update({...changes,revision:t.revision+1}).eq('id',t.id).eq('company_id',company).eq('revision',t.revision).select('id').maybeSingle());
 if(!saved)throw Error('Concurrent change: refresh before retrying.');
 return {ok:true};
});
