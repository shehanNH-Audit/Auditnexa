import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type MetricRow = {category:string;metric_name:string;value:number;period_date:string|null;import_id:string;dimension:string|null};
type ImportRow = {id:string;category:string;imported_at:string};
type ExceptionRow = {status:string;severity:string};
const GROUPS = [
 {id:"cancellations",label:"Billing cancellations",icon:"↩",tone:"rose"},
 {id:"discounts",label:"Discounts",icon:"%",tone:"amber"},
 {id:"cashier",label:"Cashier collections",icon:"₨",tone:"emerald"},
 {id:"occupancy",label:"Hospital occupancy",icon:"▦",tone:"sky"},
 {id:"discharges",label:"Discharged BHTs",icon:"▤",tone:"violet"},
 {id:"pharmacy",label:"Pharmacy sales",icon:"✚",tone:"teal"},
 {id:"car_park",label:"Car park",icon:"P",tone:"indigo"},
] as const;
const colors:Record<string,string> = {
 rose:"border-rose-200 bg-rose-50 text-rose-700",
 amber:"border-amber-200 bg-amber-50 text-amber-700",
 emerald:"border-emerald-200 bg-emerald-50 text-emerald-700",
 sky:"border-sky-200 bg-sky-50 text-sky-700",
 violet:"border-violet-200 bg-violet-50 text-violet-700",
 teal:"border-teal-200 bg-teal-50 text-teal-700",
 indigo:"border-indigo-200 bg-indigo-50 text-indigo-700"
};
const fmt=(n:number)=>new Intl.NumberFormat("en-LK",{maximumFractionDigits:2}).format(n);
export default function RiskMonitoringKpiOverview({supabase,companyId}:{supabase:SupabaseClient;companyId:string}) {
 const [imports,setImports]=useState<ImportRow[]>([]);
 const [metrics,setMetrics]=useState<MetricRow[]>([]);
 const [exceptions,setExceptions]=useState<ExceptionRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 useEffect(()=>{
  let cancelled=false;
  async function load(){
   setLoading(true);setError("");
   try{
    const imp=await supabase.from("ca_imports").select("id,category,imported_at").eq("company_id",companyId).order("imported_at",{ascending:false}).limit(1000);
    if(imp.error)throw imp.error;
    const records=(imp.data||[]) as ImportRow[];
    const latest=new Map<string,ImportRow>();
    records.forEach(r=>{if(!latest.has(r.category))latest.set(r.category,r)});
    const ids=[...latest.values()].map(r=>r.id);
    // Supabase/PostgREST commonly caps each response at 1,000 rows regardless of .limit(10000).
    // Fetch every page so categories late in the result order are not silently excluded.
    const allMetrics:MetricRow[]=[];
    for(const id of ids){
     let start=0;
     while(true){
      const page=await supabase.from("ca_metrics").select("category,metric_name,value,period_date,import_id,dimension")
       .eq("company_id",companyId).eq("import_id",id).order("id",{ascending:true}).range(start,start+999);
      if(page.error)throw page.error;
      const rows=(page.data||[]) as MetricRow[];
      allMetrics.push(...rows);
      if(rows.length<1000)break;
      start+=1000;
     }
    }
    const exc=await supabase.from("ca_exceptions").select("status,severity").eq("company_id",companyId).limit(1000);
    if(exc.error)throw exc.error;
    if(!cancelled){setImports([...latest.values()]);setMetrics(allMetrics);setExceptions((exc.data||[]) as ExceptionRow[]);}
   }catch(e){if(!cancelled)setError(e instanceof Error?e.message:String(e));}
   finally{if(!cancelled)setLoading(false);}
  }
  if(companyId)void load();
  return ()=>{cancelled=true};
 },[companyId,supabase]);
 const latestIds=useMemo(()=>new Map(imports.map(r=>[r.category,r.id])),[imports]);
 const cards=useMemo(()=>GROUPS.map(g=>{
  const rows=metrics.filter(r=>r.category===g.id&&r.import_id===latestIds.get(g.id));
  const names=[...new Set(rows.map(r=>r.metric_name))];
  const preferred:Record<string,string>={pharmacy:"Pharmacy sales amount",occupancy:"Ward monthly admission count",car_park:"Car park | settlement | Settled amount"};
  const main=(preferred[g.id]&&names.includes(preferred[g.id])?preferred[g.id]:names[0])||"No metric uploaded";
  // Car park settlement imports contain four parallel views of the same amounts:
  // All, Property, User, and EPF number. Only the All view is additive
  // for an unfiltered executive total; summing all views quadruples revenue.
  const matching=rows.filter(r=>r.metric_name===main);
  const chosen=g.id==="car_park"&&main==="Car park | settlement | Settled amount"
   ?matching.filter(r=>String(r.dimension||"").trim().toLowerCase()==="all")
   :matching;
  const total=chosen.reduce((sum,r)=>sum+(Number(r.value)||0),0);
  const dates=chosen.map(r=>r.period_date).filter((x):x is string=>!!x).sort();
  const latest=imports.find(i=>i.category===g.id);
  const excludedViews=matching.length-chosen.length;
  return {...g,hasData:chosen.length>0,main,total,records:chosen.length,excludedViews,period:dates.length?`${dates[0]} – ${dates[dates.length-1]}`:latest?.imported_at?.slice(0,10)||"",};
 }),[metrics,latestIds,imports]);
 const open=exceptions.filter(e=>!["resolved","dismissed","closed"].includes(String(e.status||"").toLowerCase())).length;
 return <section className="mb-6 space-y-3" aria-label="Risk monitoring KPI overview">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 className="text-xl font-bold tracking-tight">Operational Risk Pulse</h2><p className="text-sm text-muted-foreground">Latest saved import for each monitoring area · figures update when new reports are imported</p></div>
   <span className="rounded-full border bg-background px-3 py-1 text-xs font-semibold">{loading?"Loading indicators…":`${open} active exception${open===1?"":"s"}`}</span>
  </div>
  {error&&<p role="alert" className="text-sm text-red-600">Could not load KPI overview: {error}</p>}
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
   {cards.map(card=><article key={card.id} className={`rounded-xl border p-4 shadow-sm ${colors[card.tone]}`}>
    <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{card.label}</h3><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/75 text-xl font-bold" aria-hidden="true">{card.icon}</span></div>
    <div className="mt-3 text-2xl font-bold tabular-nums">{card.hasData?fmt(card.total):"—"}</div>
    <p className="mt-1 text-xs font-medium">{card.hasData?`${card.main} · latest import`:"No matching metrics found"}</p>
    <div className="mt-3 border-t border-current/15 pt-2 text-xs opacity-80">{card.hasData?`${fmt(card.records)} metric entries${card.excludedViews?` · ${fmt(card.excludedViews)} overlapping breakdown entries excluded`:""}${card.period?` · ${card.period}`:""}`:"Check latest import and data access"}</div>
   </article>)}
  </div>
  <p className="text-xs text-muted-foreground">Values reflect the selected metric from the latest import; Car Park settlement totals use only the All dimension to avoid counting Property, User and EPF breakdowns again. Other categories may require additional reconciliation and are not universal risk scores. Different units (LKR, counts and percentages) are never combined. Review each report for full measures and exception details.</p>
 </section>;
}
