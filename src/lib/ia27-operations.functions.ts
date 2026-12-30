import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {offlineEntry} from './ia27-offline';
import {fieldsFor,measures,validatePayload,dateValid,scheduleDates} from './ia27-operations';
const uuid=z.string().uuid(),month=z.string().regex(/^2027-(0[1-9]|1[0-2])$/),date=z.string().refine(dateValid),base=z.object({company_id:uuid,period_key:month});
const payload=z.record(z.string(),z.union([z.string().max(4000),z.number(),z.null()]));
const ops=z.discriminatedUnion('op',[
 base.extend({op:z.literal('entry'),catalog_id:uuid,task_id:uuid.nullable(),measure_id:z.string().max(180),record_key:z.string().trim().min(1).max(180),record_date:date,payload,evidence:z.string().trim().max(4000),submit:z.boolean(),owner_id:uuid.optional(),offline_reason:z.string().trim().max(1000).optional()}),
 base.extend({op:z.literal('edit'),id:uuid,revision:z.number().int().min(0),payload,evidence:z.string().trim().max(4000),submit:z.boolean(),offline_reason:z.string().trim().max(1000).optional()}),
 base.extend({op:z.literal('review'),id:uuid,revision:z.number().int().min(0),decision:z.enum(['Verified','Rework']),note:z.string().trim().min(5).max(4000)}),
 base.extend({op:z.literal('amend'),id:uuid,revision:z.number().int().min(0),note:z.string().trim().min(5).max(4000)}),
 base.extend({op:z.literal('schedule'),catalog_id:uuid,assigned_to:uuid,start:date,end:date,cadence:z.enum(['Daily','Weekly','Monthly','Quarterly','Half-yearly','Annual']),weekdays:z.array(z.number().int().min(0).max(6)).max(7),time:z.string(),excluded:z.array(date).max(365),priority:z.enum(['P1','P2','P3','P4'])}),
]);
function checked<T>(r:{data:T,error:{message:string}|null}):T{if(r.error)throw Error(r.error.message);return r.data}
async function access(userId:string,claims:unknown,company:string){
 const {requireActor}=await import('@/lib/authz.server');const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const actor=await requireActor(userId,(claims as {email?:string}|null)?.email);const db=supabaseAdmin as unknown as SupabaseClient;
 const exists=checked(await db.from('companies').select('id').eq('id',company).maybeSingle());if(!exists)throw Error('Company unavailable.');
 const allocations=checked(await db.from('member_company_allocations').select('profile_id').eq('company_id',company))??[];
 const members=new Set(allocations.map(a=>String(a.profile_id)));
 if(!actor.isAdmin&&!members.has(actor.profileId))throw Error('Company access required.');
 const mappings=checked(await db.from('ia27_role_map').select('profile_id,supervisor_id').eq('company_id',company))??[];
 const me=actor.profileId;
 const permitted=new Set([me,...mappings.filter(m=>m.supervisor_id===me&&members.has(String(m.profile_id))).map(m=>String(m.profile_id))]);
 const visible=(id:string)=>actor.isAdmin||permitted.has(id);
 const independent=(id:string)=>id!==me&&visible(id);
 return {actor,db,members,me,visible,independent};
}
export const loadIA27Operations=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((x:unknown)=>base.parse(x)).handler(async({data,context})=>{
 const {db,actor,visible}=await access(context.userId,context.claims,data.company_id);
 // Year-to-date read supports older outstanding items, gate passes and historical trends.
 const entries:Record<string,unknown>[]=[];
 for(let p=0;p<20;p++){
  const page=checked(await db.from('ia27_entries').select('*').eq('company_id',data.company_id).lte('period_key',data.period_key).order('id').range(p*1000,p*1000+999))??[];
  entries.push(...page.filter(r=>visible(r.owner_id)));
  if(page.length<1000)return {entries,isAdmin:actor.isAdmin};
 }
 throw Error('Register is too large; use a narrower report.');
});
export const changeIA27Operations=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:unknown)=>ops.parse(x)).handler(async({data:d,context})=>{
 const {db,actor,members,me,independent}=await access(context.userId,context.claims,d.company_id);
 const company=d.company_id,now=new Date().toISOString();
 const onBehalf=async(owner:string,reason:string|undefined)=>{
  if(owner===me){if(reason)throw Error('Offline entry is only for another employee.');return null;}
  if(!actor.isAdmin||!members.has(owner))throw Error('Administrator and active company member required.');
  const p=checked(await db.from('profiles').select('id').eq('id',owner).is('revoked_at',null).maybeSingle());if(!p)throw Error('Employee inactive.');
  return offlineEntry(me,owner,actor.isAdmin,reason??'',null);
 };
 const cat=async(id:string)=>checked(await db.from('ia27_catalog').select('*').eq('company_id',company).eq('id',id).single());
 if(d.op==='schedule'){
  if(!actor.isAdmin)throw Error('Administrator only.');
  if(!members.has(d.assigned_to)&&d.assigned_to!==me)throw Error('Employee is outside this company.');
  const p=checked(await db.from('profiles').select('id').eq('id',d.assigned_to).is('revoked_at',null).maybeSingle());if(!p)throw Error('Employee inactive.');
  const c=await cat(d.catalog_id);if(!['activity','finance','manager','compliance','implementation'].includes(c.kind))throw Error('Select an operational activity, not a reporting/dashboard definition.');
  // Existing recurring daily duty must remain the single source.
  const linked=checked(await db.from('ia27_tasks').select('id').eq('company_id',company).eq('catalog_id',c.id).eq('source','v53').limit(1))??[];
  if(linked.length)throw Error('This reference already uses existing daily duty records. Link the roster instead.');
  const dates=scheduleDates(d.start,d.end,d.cadence,d.weekdays,d.time,d.excluded);
  if(!dates.length)throw Error('No eligible dates.');
  const due=dates.map(v=>new Date(v).toISOString());
  const existing=checked(await db.from('ia27_tasks').select('due_at').eq('company_id',company).eq('catalog_id',c.id).eq('assigned_to',d.assigned_to).eq('source','planned').in('due_at',due))??[];
  const missing=dates.filter(v=>!existing.some(x=>Date.parse(x.due_at)===Date.parse(v)));
  if(missing.length)checked(await db.from('ia27_tasks').insert(missing.map(v=>({company_id:company,catalog_id:c.id,assigned_to:d.assigned_to,due_at:v,period_key:v.slice(0,7),priority:d.priority,source:'planned',created_by:me}))));
  return {ok:true,count:missing.length,skipped:dates.length-missing.length};
 }
 if(d.op==='entry'){
  const owner=d.owner_id??me,provenance=await onBehalf(owner,d.offline_reason);
  if(provenance&&d.record_date>new Date(Date.now()+19800000).toISOString().slice(0,10))throw Error('Cannot record future offline work.');
  const c=await cat(d.catalog_id);
  if(!d.record_date.startsWith(d.period_key))throw Error('Record date must match selected month.');
  if(c.kind==='strategic'&&!d.measure_id)throw Error('Select a strategic measure.');
  if(c.kind!=='strategic'&&d.measure_id)throw Error('Invalid measure.');
  if(c.kind==='register'&&['IA-R01','IA-R07','IA-R11'].includes(c.ref))throw Error('Use original duty records, finance verification or roster workflow; do not duplicate records.');
  if(d.task_id){
   const t=checked(await db.from('ia27_tasks').select('id,assigned_to,period_key,catalog_id').eq('company_id',company).eq('id',d.task_id).single());
   if(t.assigned_to!==owner||t.period_key!==d.period_key)throw Error('Linked task must belong to the selected employee and reporting period.');
   if(c.kind==='finance'&&t.catalog_id!==c.id)throw Error('Finance verification must link its matching procedure.');
  }
  const m=measures(c.details??{}).find(x=>x.id===d.measure_id);
  const value=validatePayload(fieldsFor(c.kind,c.ref,m),d.payload,d.submit);
  if(d.submit&&!d.evidence)throw Error('Evidence reference required.');
  const inserted=checked(await db.from('ia27_entries').insert({company_id:company,catalog_id:c.id,owner_id:owner,offline_entry:provenance,task_id:d.task_id,period_key:d.period_key,record_key:d.record_key,record_date:d.record_date,measure_id:d.measure_id,payload:value,evidence:d.evidence,status:d.submit?'Submitted':'Draft',submitted_at:d.submit?now:null}).select('id').single());
  return {ok:true,id:inserted.id};
 }
 const row=checked(await db.from('ia27_entries').select('*').eq('company_id',company).eq('id',d.id).single());
 if(row.revision!==d.revision)throw Error('Record changed. Refresh before editing.');
 if(row.period_key>d.period_key)throw Error('Select the correct reporting month.');
 let patch:Record<string,unknown>;
 if(d.op==='review'){
  if(!independent(row.owner_id)||row.status!=='Submitted')throw Error('Independent supervisor review of a submitted record required.');
  const c=await cat(row.catalog_id);validatePayload(fieldsFor(c.kind,c.ref,measures(c.details??{}).find(x=>x.id===row.measure_id)),row.payload,true);
  if(!row.evidence.trim())throw Error('Evidence required.');
  patch={status:d.decision,reviewed_by:me,reviewed_at:now,review_note:d.note};
 }else if(d.op==='amend'){
  if(row.owner_id!==me||row.status!=='Verified')throw Error('Only the owner can request an amendment to a verified entry.');
  patch={status:'Draft',reviewed_by:null,reviewed_at:null,submitted_at:null,review_note:'Amendment: '+d.note};
 }else{
  if(!['Draft','Rework'].includes(row.status))throw Error('Only draft or returned records may be edited.');
  const provenance=await onBehalf(row.owner_id,d.offline_reason);
  const c=await cat(row.catalog_id);
  const value=validatePayload(fieldsFor(c.kind,c.ref,measures(c.details??{}).find(x=>x.id===row.measure_id)),d.payload,d.submit);
  if(d.submit&&!d.evidence)throw Error('Evidence reference required.');
  patch={offline_entry:provenance,payload:value,evidence:d.evidence,status:d.submit?'Submitted':'Draft',submitted_at:d.submit?now:null,reviewed_by:null,reviewed_at:null};
 }
 const saved=checked(await db.from('ia27_entries').update({...patch,revision:row.revision+1,updated_at:now}).eq('id',row.id).eq('company_id',company).eq('revision',row.revision).select('id').maybeSingle());
 if(!saved)throw Error('Concurrent update; refresh.');
 return {ok:true};
});
