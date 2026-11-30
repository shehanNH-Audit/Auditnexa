import {useEffect,useMemo,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
type Snapshot={report_type:string;created_at:string;record_count:number|null;metric_total:number|null;breakdown:unknown};
type Saved={register:string;date:string;count:number;total:number;exceptions:number;details:Record<string,unknown>};
const REPORTS=[
 ['STAFF MEAL VERIFICATION','Average meals per recorded day','avgMeals','🍽️','sky'],
 ['MO AVAILABILITY STATUS','MO unavailability rate','moRate','🩺','rose'],
 ['EXCESS DRUGS COLLECTION','Excess drugs collection rate','drugRate','💊','amber'],
 ['SURPRISE CASH COUNT','Cash counts with differences','cashCount','💰','violet'],
 ['PHARMACY STOCK AUDIT','Stock variance occurrence rate','stockRate','📦','rose'],
 ['ROOM OCCUPANCY STATUS','Room occupancy rate','roomRate','🛏️','emerald'],
 ['PENDING BHT DETAILS','Pending BHT rate','bhtRate','📋','amber'],
 ['NIGHT AUDITOR HANDOVER REPORT','Handover coverage','handover','🤝','sky'],
 ['NIGHT TIME ROUNDS – OBSERVATION & COMPLIANCE','Action not taken rate','roundsRate','🔎','rose'],
] as const;
const tone:Record<string,string>={sky:'border-sky-200 bg-sky-50 text-sky-900',rose:'border-rose-200 bg-rose-50 text-rose-900',amber:'border-amber-200 bg-amber-50 text-amber-900',violet:'border-violet-200 bg-violet-50 text-violet-900',emerald:'border-emerald-200 bg-emerald-50 text-emerald-900'};
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:Number(v)||0;
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const normalize=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const fmt=(n:number)=>new Intl.NumberFormat('en-LK',{maximumFractionDigits:1}).format(n);
function calculate(kind:string,s:Saved):string{
 const d=s.details, c=s.count, total=s.total, ex=s.exceptions;
 const percent=(n:number,den:number)=>den>0?`${fmt(100*n/den)}%`:'—';
 switch(kind){
  case 'avgMeals': {const daily=d.daily;const dates=Array.isArray(daily)?daily.length:0;return dates?fmt(total/dates):'—';}
  case 'moRate':return percent(ex,total);
  case 'drugRate':return percent(num(d.drugCollected),num(d.drugFound));
  case 'cashCount':return fmt(num(d.cashDifferenceCount));
  case 'stockRate':return percent(num(d.stockVarianceCount),c);
  case 'roomRate':return percent(num(d.roomOccupied),num(d.roomTotal));
  case 'bhtRate':return percent(num(d.bhtPending??d.exceptions??ex),num(d.bhtTotal??d.total??total));
  case 'handover':return fmt(c);
  case 'roundsRate':return percent(num(d.roundsActionNotTaken),c);
  default:return '—';
 }
}
export default function NightAuditorKpiOverview({supabase,companyId}:{supabase:SupabaseClient;companyId:string}){
 const [saved,setSaved]=useState<Saved[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 useEffect(()=>{let cancelled=false;async function load(){setLoading(true);setError('');try{
  const {data,error:dbError}=await supabase.from('ca_saved_dashboards').select('report_type,created_at,record_count,metric_total,breakdown').eq('company_id',companyId).eq('report_type','Night Auditor Operations').order('created_at',{ascending:false}).limit(1000);
  if(dbError)throw dbError;
  const rows=(data||[]).map((s:Snapshot)=>{const d=obj(s.breakdown);return {register:String(d.register||''),date:s.created_at,count:num(d.count??s.record_count),total:num(d.total??s.metric_total),exceptions:num(d.exceptions),details:d}}).filter(s=>s.register);
  if(!cancelled)setSaved(rows);
 }catch(e){if(!cancelled)setError(e instanceof Error?e.message:String(e));}finally{if(!cancelled)setLoading(false);}}
 if(companyId)void load();return()=>{cancelled=true};},[supabase,companyId]);
 const latest=useMemo(()=>{const m=new Map<string,Saved>();for(const s of saved){const key=normalize(s.register);if(!m.has(key))m.set(key,s);}return m;},[saved]);
 return <section className="mb-6 space-y-3" aria-label="Night Auditor executive KPI overview">
  <div><h2 className="text-xl font-bold tracking-tight">Night Audit Operations Pulse</h2><p className="text-sm text-muted-foreground">Latest saved snapshot per register · values update after saving and refreshing the page</p></div>
  {error&&<p role="alert" className="text-sm text-red-600">Unable to load Night Auditor KPIs: {error}</p>}
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
   {REPORTS.map(([register,label,kind,icon,color])=>{const s=latest.get(normalize(register));return <article key={register} className={`rounded-xl border p-4 shadow-sm ${tone[color]}`}>
    <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold">{label}</h3><span className="text-2xl" aria-hidden="true">{icon}</span></div>
    <div className="mt-3 text-3xl font-bold tabular-nums">{s?calculate(kind,s):'—'}</div>
    <div className="mt-2 text-xs opacity-80">{s?`${register} · saved ${s.date.slice(0,10)}`:loading?'Loading…':'No saved snapshot'}</div>
   </article>;})}
  </div>
  <p className="text-xs text-muted-foreground">Each indicator uses its own source register and denominator. These cards summarize saved snapshots, not unsaved uploads or live operational records. Check the detailed report for definitions and exceptions.</p>
 </section>;
}
