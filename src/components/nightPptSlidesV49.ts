import type {SupabaseClient} from '@supabase/supabase-js';
import type {PptSlide,PptShape} from './pptxWriterV48';
export type NightSnapshot={register:string;createdAt:string;count:number;total:number;exceptions:number;details:Record<string,unknown>};
const NAVY='#10283F',TEAL='#0D9488',LIGHT='#F0F6FA',WHITE='#FFFFFF',MUTED='#64748B',AMBER='#D97706';
const num=(v:unknown)=>Number(v)||0;
const fmt=(v:number)=>new Intl.NumberFormat('en-LK',{maximumFractionDigits:1}).format(v);
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export async function loadNightSnapshots(supabase:SupabaseClient,companyId:string):Promise<NightSnapshot[]>{
 const {data,error}=await supabase.from('ca_saved_dashboards').select('report_type,created_at,record_count,metric_total,breakdown').eq('company_id',companyId).eq('report_type','Night Auditor Operations').order('created_at',{ascending:false}).limit(1000);
 if(error)throw error;
 return (data||[]).map(row=>{const d=(row.breakdown&&typeof row.breakdown==='object'&&!Array.isArray(row.breakdown)?row.breakdown:{}) as Record<string,unknown>;return {register:String(d.register||''),createdAt:String(row.created_at),count:num(d.count??row.record_count),total:num(d.total??row.metric_total),exceptions:num(d.exceptions),details:d};}).filter(r=>r.register);
}
function add(s:PptSlide,x:number,y:number,w:number,h:number,text?:string,size=12,color=NAVY,fill?:string,bold=false){s.shapes.push({x,y,w,h,text,size,color,fill,bold});}
function standard(title:string,subtitle:string):PptSlide{const s:PptSlide={title,shapes:[]};add(s,0,0,13.333,0.12,undefined,12,NAVY,TEAL);add(s,.55,.38,12,.55,title,25,NAVY,undefined,true);add(s,.55,1.02,12,.35,subtitle,11,MUTED);add(s,.55,7.1,12,.19,'NAWALOKA HOSPITALS PLC   •   INTERNAL AUDIT   •   CONFIDENTIAL',8,MUTED);return s;}
function card(s:PptSlide,x:number,y:number,w:number,label:string,value:string,accent=TEAL){add(s,x,y,w,1.08,undefined,12,NAVY,LIGHT);add(s,x,y,.065,1.08,undefined,12,NAVY,accent);add(s,x+.18,y+.12,w-.32,.28,label,11,MUTED);add(s,x+.18,y+.48,w-.32,.44,value,19,NAVY,undefined,true);}
const specs:[string,string,(s:NightSnapshot)=>string][]=[
 ['STAFF MEAL VERIFICATION','Average meals / recorded day',s=>{const d=s.details.daily;return Array.isArray(d)&&d.length?fmt(s.total/d.length):'Not available';}],
 ['MO AVAILABILITY STATUS','MO unavailability rate',s=>s.total?fmt(s.exceptions/s.total*100)+'%':'Not available'],
 ['EXCESS DRUGS COLLECTION','Excess drugs collected',s=>num(s.details.drugFound)?fmt(num(s.details.drugCollected)/num(s.details.drugFound)*100)+'%':'Not available'],
 ['SURPRISE CASH COUNT','Cash counts with differences',s=>fmt(num(s.details.cashDifferenceCount))],
 ['PHARMACY STOCK AUDIT','Stock variance occurrence',s=>s.count?fmt(num(s.details.stockVarianceCount)/s.count*100)+'%':'Not available'],
 ['ROOM OCCUPANCY STATUS','Room occupancy rate',s=>num(s.details.roomTotal)?fmt(num(s.details.roomOccupied)/num(s.details.roomTotal)*100)+'%':'Not available'],
 ['PENDING BHT DETAILS','Pending BHT rate',s=>num(s.details.bhtTotal??s.total)?fmt(num(s.details.bhtPending??s.exceptions)/num(s.details.bhtTotal??s.total)*100)+'%':'Not available'],
 ['NIGHT AUDITOR HANDOVER REPORT','Handover records',s=>fmt(s.count)],
 ['NIGHT TIME ROUNDS – OBSERVATION & COMPLIANCE','Rounds action-not-taken rate',s=>s.count?fmt(num(s.details.roundsActionNotTaken)/s.count*100)+'%':'Not available'],
];
export function buildNightSlides(rows:NightSnapshot[],period:string):PptSlide[]{
 const latest=new Map<string,NightSnapshot>();for(const r of rows){const key=norm(r.register);if(!latest.has(key))latest.set(key,r);}
 const cover:PptSlide={title:'Night audit | Operations assurance',shapes:[]};add(cover,0,0,13.333,7.5,undefined,12,WHITE,NAVY);add(cover,.72,.8,.14,5.6,undefined,12,WHITE,TEAL);add(cover,1.14,1.12,10,.34,'NAWALOKA HOSPITALS PLC  /  INTERNAL AUDIT',13,'#8FC9CC');add(cover,1.14,1.85,11,1.3,'NIGHT AUDIT\nOPERATIONS ASSURANCE',32,WHITE,undefined,true);add(cover,1.14,4.18,10,.45,'Executive operating pulse • Saved night-auditor registers',16,'#C5D7E4');add(cover,1.14,5.7,10,.35,`Selection: ${period}  |  Latest matching snapshots`,12,'#8FC9CC');
 const s=standard('Night audit | KPI scorecard','Latest matching saved snapshot per register; not a source-date reconstruction');
 specs.forEach(([key,label,calc],i)=>{const row=latest.get(norm(key));const x=.64+(i%3)*4.23,y=1.62+Math.floor(i/3)*1.52;card(s,x,y,3.96,label,row?calc(row):'No saved snapshot',row?TEAL:AMBER);});
 const coverage=standard('Night audit | Register coverage','Saved operational registers and source-data freshness');card(coverage,.68,1.65,3.8,'Distinct saved registers',String(latest.size));card(coverage,4.76,1.65,3.8,'Registers in KPI scorecard',String(specs.length));card(coverage,8.84,1.65,3.8,'Registers with snapshots',String(specs.filter(([k])=>latest.has(norm(k))).length));
 const recent=[...latest.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,9);recent.forEach((r,i)=>{const y=3.06+i*.38;add(coverage,.76,y,8.6,.3,r.register,11,NAVY);add(coverage,9.43,y,3.1,.3,r.createdAt.slice(0,10),10,MUTED);});
 const issues=standard('Night audit | Exceptions and follow-up','Exception counts are sourced from saved register summaries, not verified closure evidence');const flagged=[...latest.values()].filter(r=>r.exceptions>0).sort((a,b)=>b.exceptions-a.exceptions).slice(0,8);card(issues,.7,1.62,3.75,'Registers with exceptions',String([...latest.values()].filter(r=>r.exceptions>0).length),AMBER);card(issues,4.86,1.62,3.75,'Saved registers',String(latest.size));card(issues,9.02,1.62,3.5,'Exceptions (summed)',fmt([...latest.values()].reduce((a,b)=>a+b.exceptions,0)),AMBER);flagged.forEach((r,i)=>{const y=3.0+i*.41;add(issues,.75,y,9.7,.31,r.register,11,NAVY);add(issues,10.5,y,1.8,.31,fmt(r.exceptions),11,AMBER,undefined,true);});if(!flagged.length)add(issues,.75,3.2,11,.5,'No positive exception counts in the latest saved summaries; confirm completeness before reliance.',12,MUTED);
 const scope=standard('Night audit | Reporting interpretation','Data lineage and management-use limitations');[
 'Operational indicators are based on latest matching saved Night Auditor Operations snapshots.',
 'Night audit selection filters snapshot save timestamps, NOT underlying transaction dates.',
 'A saved snapshot may reflect a different source reporting period; inspect source dates.',
 'No absence of exceptions should be inferred where source fields are incomplete.',
 'Exception counts do not demonstrate that corrective actions have been completed.',
 'Use detailed Night Auditor dashboards to investigate register-level variances.',
 ].forEach((t,i)=>add(scope,.72,1.65+i*.69,11.8,.42,t,12,NAVY));
 return [cover,s,coverage,issues,scope];
}
