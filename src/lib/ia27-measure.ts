import type {OfflineEntry} from './ia27-offline';
export type Measure = 'completion'|'timeliness'|'accuracy'|'documentation'|'manual';
export type Task = {id:string;assigned_to:string;catalog_id:string;due_at:string;period_key:string;status:string;submitted_at:string|null;reviewed_at:string|null;reviewer_id:string|null;accuracy:boolean|null;evidence:string;source?:string;source_version?:string|null;live_version?:string|null;withdrawn_at?:string|null;offline_entry?:OfflineEntry|null;offline_time_confirmed?:boolean};
export type Catalog = {id:string;kind:string;ref:string;title:string;basis:string;details:Record<string,unknown>};
export type Approval = {profile_id:string;catalog_id:string;period_key:string;target:number;weight:number;measure:Measure;scope_kind:string;scope_ref:string};
export type Manual = {profile_id:string;catalog_id:string;period_key:string;numerator:number;denominator:number;evidence:string;reviewed_by:string};
export function verified(t:Task){return t.status==='Verified' && !!t.reviewed_at && !!t.reviewer_id && t.reviewer_id!==t.assigned_to && (t.source!=='v53'||(!!t.live_version&&t.source_version===t.live_version))}
export function excluded(t:Task){return t.status==='N/A approved' && !!t.reviewed_at && !!t.reviewer_id && t.reviewer_id!==t.assigned_to && (t.source!=='v53'||(!!t.live_version&&t.source_version===t.live_version))}
export function scoreKpis(tasks:Task[],catalog:Catalog[],approvals:Approval[],manual:Manual[],profile:string,period:string,asOf:number){
 const plan=approvals.filter(a=>a.profile_id===profile&&a.period_key===period);
 const rows=plan.map(a=>{
  const candidates=tasks.filter(t=>!t.withdrawn_at&&t.assigned_to===profile&&t.period_key===period&&Date.parse(t.due_at)<=asOf)
   .filter(t=>{const c=catalog.find(x=>x.id===t.catalog_id);return !!c&&(!a.scope_kind||c.kind===a.scope_kind)&&(!a.scope_ref||c.ref===a.scope_ref)})
   ;
  const due=candidates.filter(t=>!excluded(t));
  const reviewed=due.filter(verified);
  let n=0,d=due.length,pending=due.filter(t=>!verified(t)).length;
  if(candidates.length===0)pending++;
  if(a.measure==='completion')n=reviewed.length;
  if(a.measure==='timeliness')n=reviewed.filter(t=>!!t.submitted_at&&Date.parse(t.offline_time_confirmed&&t.offline_entry?.reported_at?t.offline_entry.reported_at:t.submitted_at)<=Date.parse(t.due_at)).length;
  if(a.measure==='accuracy'){d=reviewed.length;n=reviewed.filter(t=>t.accuracy===true).length;pending+=reviewed.filter(t=>t.accuracy===null).length}
  if(a.measure==='documentation'){n=reviewed.filter(t=>!!t.evidence.trim()).length;}
  if(a.measure==='manual'){const m=manual.find(x=>x.profile_id===profile&&x.catalog_id===a.catalog_id&&x.period_key===period&&x.reviewed_by!==profile&&x.evidence.trim());n=m?Number(m.numerator):0;d=m?Number(m.denominator):0;pending=m?0:1;}
  const actual=d>0?n/d:null;
  return {...a,numerator:n,denominator:d,pending,actual,weighted:actual===null||pending?null:Math.min(actual/Number(a.target),1)*Number(a.weight)};
 });
 const weight=rows.reduce((s,r)=>s+Number(r.weight),0);
 const eligible=rows.filter(r=>r.actual!==null);
 const eligibleWeight=eligible.reduce((s,r)=>s+Number(r.weight),0);
 const [year,month]=period.split('-').map(Number);
 const next=Date.UTC(year,month,1)-19800000;
 const complete=asOf>=next&&rows.length>0&&Math.abs(weight-1)<0.000001&&rows.every(r=>r.pending===0)&&eligibleWeight>0;
 return {rows,weight,score:complete?eligible.reduce((s,r)=>s+(r.weighted??0),0)/eligibleWeight:null};
}
