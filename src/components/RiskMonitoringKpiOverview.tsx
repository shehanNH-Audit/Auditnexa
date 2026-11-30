import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type MetricRow = {category:string;metric_name:string;value:number;period_date:string|null;import_id:string;dimension:string|null};
type ImportRow = {id:string;category:string;imported_at:string;filename:string;row_count:number|null};
type VerificationRow = {id:string;company_id:string;import_id:string;category:string;reporting_period:string;metric_name:string;dashboard_total:number;source_total:number;variance:number;status:string;reviewer_name:string;evidence_reference:string;notes:string;verified_at:string;verified_by:string};
type ExceptionRow = {status:string;severity:string};
const GROUPS = [
 {id:"cancellations",label:"Billing cancellations",icon:"↩",tone:"rose"},
 {id:"discounts",label:"Discounts",icon:"%",tone:"amber"},
 {id:"cashier",label:"Cashier collections",icon:"₨",tone:"emerald"},
 {id:"occupancy",label:"Total admissions",icon:"▦",tone:"sky"},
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
const MONTHS=["january","february","march","april","may","june","july","august","september","october","november","december"];
// Some legacy occupancy imports store their reporting month inside dimension JSON
// rather than period_date. Derive it for display/validation without changing saved data.
function reportingDate(row:MetricRow):string|null {
 if(row.period_date)return row.period_date;
 if(row.category!=="occupancy"||!row.dimension)return null;
 try {
  const data=JSON.parse(row.dimension) as {year?:unknown;month?:unknown};
  const year=String(data.year??"").trim();
  const month=String(data.month??"").trim().toLowerCase();
  const monthIndex=MONTHS.indexOf(month);
  if(!/^\d{4}$/.test(year)||monthIndex<0)return null;
  const y=Number(year);
  if(y<2000||y>2100)return null;
  return `${year}-${String(monthIndex+1).padStart(2,"0")}-01`;
 } catch {return null;}
}

export default function RiskMonitoringKpiOverview({supabase,companyId}:{supabase:SupabaseClient;companyId:string}) {
 const [imports,setImports]=useState<ImportRow[]>([]);
 const [metrics,setMetrics]=useState<MetricRow[]>([]);
 const [exceptions,setExceptions]=useState<ExceptionRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [showChecks,setShowChecks]=useState(false);
 const [period,setPeriod]=useState("all");
 const [reviewCategory,setReviewCategory]=useState("car_park");
 const [controlTotal,setControlTotal]=useState("");
 const [reviewer,setReviewer]=useState("");
 const [evidence,setEvidence]=useState("");
 const [reviewNotes,setReviewNotes]=useState("");
 const [reviews,setReviews]=useState<Array<{category:string;period:string;systemTotal:number;controlTotal:number;reviewer:string;evidence:string;notes:string;result:string;reviewedAt:string}>>([]);
 const [showReview,setShowReview]=useState(false);
 const [verifications,setVerifications]=useState<VerificationRow[]>([]);
 const [verificationAvailable,setVerificationAvailable]=useState(false);
 const [verificationError,setVerificationError]=useState("");
 const [savingVerification,setSavingVerification]=useState(false);
 useEffect(()=>{
  let cancelled=false;
  async function load(){
   setLoading(true);setError("");
   try{
    const imp=await supabase.from("ca_imports").select("id,category,imported_at,filename,row_count").eq("company_id",companyId).order("imported_at",{ascending:false}).limit(1000);
    if(imp.error)throw imp.error;
    const records=(imp.data||[]) as ImportRow[];
    const latest=new Map<string,ImportRow>();
    records.forEach(r=>{
     // The car park contains eight separate report types. Its executive settlement KPI
     // must follow the newest settlement import, not whichever car park file was uploaded last.
     if(r.category==="car_park"&&!/^\[CP:settlement\]/i.test(r.filename||""))return;
     if(!latest.has(r.category))latest.set(r.category,r);
    });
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
 useEffect(()=>{
  let cancelled=false;
  async function loadVerifications(){
   setVerificationError("");
   const result=await supabase.from("ca_kpi_verifications").select("id,company_id,import_id,category,reporting_period,metric_name,dashboard_total,source_total,variance,status,reviewer_name,evidence_reference,notes,verified_at,verified_by").eq("company_id",companyId).order("verified_at",{ascending:false}).limit(1000);
   if(cancelled)return;
   if(result.error){setVerificationAvailable(false);setVerifications([]);setVerificationError("Permanent verification storage is not yet enabled or your account lacks access. Apply the approved V47 database migration before recording sign-offs.");}
   else{setVerificationAvailable(true);setVerifications((result.data||[]) as VerificationRow[]);}
  }
  if(companyId)void loadVerifications();
  return ()=>{cancelled=true};
 },[supabase,companyId]);
 const latestIds=useMemo(()=>new Map(imports.map(r=>[r.category,r.id])),[imports]);
 const periods=useMemo(()=>Array.from(new Set(metrics.map(reportingDate).filter((d):d is string=>!!d).map(d=>d.slice(0,7)))).sort().reverse(),[metrics]);
 const filterByPeriod=(r:MetricRow)=>period==="all"||reportingDate(r)?.slice(0,7)===period;
 const cards=useMemo(()=>GROUPS.map(g=>{
  const rows=metrics.filter(r=>r.category===g.id&&r.import_id===latestIds.get(g.id));
  const byName=(name:string)=>rows.filter(r=>r.metric_name===name);
  const config:Record<string,{metric:string;unit:string;checks?:string[]}>= {
   cancellations:{metric:"Cancelled amount",unit:"LKR",checks:["Cashier cancelled amount","Department cancelled amount","Monthly cancelled amount"]},
   discounts:{metric:"Discount value",unit:"LKR"},
   cashier:{metric:"Collection amount",unit:"LKR",checks:["Cashier collection amount","Location collection amount","Monthly collection amount"]},
   occupancy:{metric:"Ward monthly admission count",unit:"admissions"},
   discharges:{metric:"Discharge BHT count",unit:"BHTs"},
   pharmacy:{metric:"Pharmacy sales amount",unit:"LKR"},
   car_park:{metric:"Car park | settlement | Settled amount",unit:"LKR"},
  };
  const cfg=config[g.id];
  const matching=byName(cfg.metric).filter(filterByPeriod);
  const chosen=g.id==="car_park"?matching.filter(r=>String(r.dimension||"").trim().toLowerCase()==="all"):matching;
  const total=chosen.reduce((sum,r)=>sum+(Number(r.value)||0),0);
  const checks=(cfg.checks||[]).map(name=>{
   const matches=byName(name).filter(filterByPeriod);
   return {name,available:matches.length>0,total:matches.reduce((sum,r)=>sum+(Number(r.value)||0),0)};
  });
  const tolerance=Math.max(0.02,Math.abs(total)*0.00000001);
  const mismatches=checks.filter(c=>c.available&&Math.abs(c.total-total)>tolerance);
  const missingChecks=checks.filter(c=>!c.available);
  const status=chosen.length===0?"No data":mismatches.length>0?"Mismatch":checks.length>0&&missingChecks.length===0?"Cross-checked":"Source verification needed";
  const invalidValues=chosen.filter(r=>r.value===null||r.value===undefined||!Number.isFinite(Number(r.value))).length;
  const missingDates=chosen.filter(r=>!reportingDate(r)).length;
  const recoveredDates=chosen.filter(r=>!r.period_date&&reportingDate(r)).length;
  const keyCounts=new Map<string,number>();
  chosen.forEach(r=>{const key=`${r.metric_name}|${reportingDate(r)||""}|${r.dimension||""}`;keyCounts.set(key,(keyCounts.get(key)||0)+1)});
  const duplicateKeys=[...keyCounts.values()].filter(n=>n>1).reduce((sum,n)=>sum+n-1,0);
  const latestImport=imports.find(i=>i.category===g.id);
  const importedRows=Number(latestImport?.row_count);
  const actualRows=rows.length;
  const countMismatch=latestImport?.row_count!=null&&Number.isFinite(importedRows)&&importedRows!==actualRows;
  // Import row_count is the number of saved metrics, not original Excel transactions.
  const validationIssues=[
   ...(countMismatch?[`Saved metric count ${fmt(actualRows)} differs from import record count ${fmt(importedRows)}`]:[]),
   ...(invalidValues?[`${invalidValues} non-numeric or missing metric values`]:[]),
   ...(missingDates?[`${missingDates} KPI metric entries without a reporting date`]:[]),
   ...(duplicateKeys?[`${duplicateKeys} repeated date/dimension/measure keys (investigate before treating as duplicates)`]:[]),
   ...(mismatches.length?[`${mismatches.length} breakdown totals do not agree`]:[]),
  ];
  const dates=chosen.map(reportingDate).filter((x):x is string=>!!x).sort();
  const latest=imports.find(i=>i.category===g.id);
  return {...g,main:cfg.metric,unit:cfg.unit,total,hasData:chosen.length>0,records:chosen.length,
   excludedViews:matching.length-chosen.length,status,checks,mismatches,missingChecks,validationIssues,
   importId:latestImport?.id||"",recoveredDates,importFilename:latestImport?.filename||"",importedAt:latestImport?.imported_at||"",actualRows,importedRows:latestImport?.row_count,
   period:dates.length?`${dates[0]} – ${dates[dates.length-1]}`:latest?.imported_at?.slice(0,10)||""};
 }),[metrics,latestIds,imports,period]);
 const reviewCard=cards.find(c=>c.id===reviewCategory);
 const verifiedFor=(card:(typeof cards)[number])=>verifications.find(v=>v.import_id===card.importId&&v.category===card.id&&v.reporting_period===period&&v.metric_name===card.main&&Math.abs(Number(v.dashboard_total)-card.total)<=Math.max(0.02,Math.abs(card.total)*0.00000001)&&v.status==="verified");
 const reviewNumber=controlTotal.trim()===""?NaN:Number(controlTotal);
 const reviewDifference=reviewCard&&Number.isFinite(reviewNumber)?reviewCard.total-reviewNumber:NaN;
 const reviewTolerance=reviewCard?Math.max(0.02,Math.abs(reviewCard.total)*0.00000001):0;
 const reviewResult=Number.isFinite(reviewDifference)?Math.abs(reviewDifference)<=reviewTolerance?"Matched":"Mismatch":"Not compared";
 const saveVerification=async()=>{
  if(!verificationAvailable||!reviewCard?.hasData||!reviewCard.importId||!Number.isFinite(reviewNumber)||!reviewer.trim()||!evidence.trim()||savingVerification)return;
  if(reviewResult!=="Matched"){setVerificationError("Mismatch: investigate and resolve the variance before signing off.");return;}
  setSavingVerification(true);setVerificationError("");
  try{
   const auth=await supabase.auth.getUser();
   if(auth.error||!auth.data.user)throw new Error("An authenticated reviewer is required.");
   const payload={company_id:companyId,import_id:reviewCard.importId,category:reviewCategory,reporting_period:period,metric_name:reviewCard.main,dashboard_total:reviewCard.total,source_total:reviewNumber,variance:reviewDifference,status:"verified",reviewer_name:reviewer.trim(),evidence_reference:evidence.trim(),notes:reviewNotes.trim(),verified_by:auth.data.user.id};
   const result=await supabase.from("ca_kpi_verifications").insert(payload).select("id,company_id,import_id,category,reporting_period,metric_name,dashboard_total,source_total,variance,status,reviewer_name,evidence_reference,notes,verified_at,verified_by").single();
   if(result.error)throw result.error;
   setVerifications(old=>[result.data as VerificationRow,...old]);setControlTotal("");setReviewNotes("");
  }catch(e){setVerificationError(e instanceof Error?e.message:String(e));}
  finally{setSavingVerification(false);}
 };
 const recordReview=()=>{
  if(!reviewCard?.hasData||!Number.isFinite(reviewNumber)||!reviewer.trim()||!evidence.trim())return;
  setReviews(old=>[...old,{category:reviewCategory,period,systemTotal:reviewCard.total,controlTotal:reviewNumber,reviewer:reviewer.trim(),evidence:evidence.trim(),notes:reviewNotes.trim(),result:reviewResult,reviewedAt:new Date().toISOString()}]);
  setControlTotal("");setReviewNotes("");
 };
 const exportReviews=()=>{
  const cols=["category","period","systemTotal","controlTotal","reviewer","evidence","notes","result","reviewedAt"] as const;
  const csv=[cols.join(","),...reviews.map(r=>cols.map(k=>`"${String(r[k]).replace(/"/g,'""')}"`).join(","))].join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="executive-kpi-reconciliation-v46.csv";a.click();URL.revokeObjectURL(url);
 };
 const open=exceptions.filter(e=>!["resolved","dismissed","closed"].includes(String(e.status||"").toLowerCase())).length;
 return <section className="mb-6 space-y-3" aria-label="Risk monitoring KPI overview">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 className="text-xl font-bold tracking-tight">Operational Risk Pulse</h2><p className="text-sm text-muted-foreground">Latest saved import per monitoring area · select a reporting month to compare matching periods</p></div>
   <span className="rounded-full border bg-background px-3 py-1 text-xs font-semibold">{loading?"Loading indicators…":`${open} active exception${open===1?"":"s"}`}</span>
  </div>
  <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background px-3 py-2 text-sm">
   <label htmlFor="risk-pulse-period" className="font-semibold">Reporting month</label>
   <select id="risk-pulse-period" value={period} onChange={e=>setPeriod(e.target.value)} className="rounded-md border bg-background px-3 py-2">
    <option value="all">All saved periods</option>
    {periods.map(m=><option key={m} value={m}>{m}</option>)}
   </select>
   <span className="text-xs text-muted-foreground">Only metrics with a known reporting month appear in a monthly selection. The figures represent each category's latest import, not necessarily the same source period.</span>
   <button type="button" className="ml-auto rounded-md border px-3 py-2 font-semibold hover:bg-muted" onClick={()=>setShowReview(v=>!v)}>{showReview?"Hide source reconciliation":"Source reconciliation worksheet"}</button>
  </div>
  {showReview&&<div className="rounded-xl border bg-background p-4 space-y-3 text-sm" aria-label="Source reconciliation worksheet">
   <h3 className="font-semibold">Source reconciliation worksheet</h3>
   <p className="text-xs text-muted-foreground">V47 source verification is tied to the exact saved import, KPI measure and reporting-period selection. Signed records are append-only. The session CSV option remains available as a fallback.</p>
   {verificationError&&<p className="text-xs text-amber-800" role="alert">{verificationError}</p>}
   <p className="text-xs font-semibold">Permanent register: {verificationAvailable?"Connected":"Not enabled — approval required for database migration"} · {verifications.length} saved record(s) visible</p>
   <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
    <label className="space-y-1">KPI category<select className="block w-full rounded-md border bg-background p-2" value={reviewCategory} onChange={e=>{setReviewCategory(e.target.value);setControlTotal("")}}>{GROUPS.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}</select></label>
    <label className="space-y-1">Independent source total<input type="number" step="any" className="block w-full rounded-md border bg-background p-2" value={controlTotal} onChange={e=>setControlTotal(e.target.value)} placeholder="Enter source Excel control total"/></label>
    <label className="space-y-1">Reviewer name<input className="block w-full rounded-md border bg-background p-2" value={reviewer} onChange={e=>setReviewer(e.target.value)} placeholder="Reviewer"/></label>
    <label className="space-y-1">Evidence reference<input className="block w-full rounded-md border bg-background p-2" value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="File name / worksheet / reference"/></label>
   </div>
   <label className="block space-y-1">Review notes<textarea className="block w-full rounded-md border bg-background p-2" rows={2} value={reviewNotes} onChange={e=>setReviewNotes(e.target.value)}/></label>
   <p className="text-xs">Dashboard: <strong>{reviewCard?.hasData?fmt(reviewCard.total):"No data for selection"}</strong> · Source difference: <strong>{Number.isFinite(reviewDifference)?fmt(reviewDifference):"—"}</strong> · Result: <strong>{reviewResult}</strong></p>
   <div className="flex flex-wrap gap-2"><button type="button" onClick={saveVerification} disabled={!verificationAvailable||savingVerification||reviewResult!=="Matched"||!reviewCard?.hasData||!reviewer.trim()||!evidence.trim()} className="rounded-md border bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50">{savingVerification?"Saving…":"Sign off & save to Supabase"}</button><button type="button" onClick={recordReview} disabled={!reviewCard?.hasData||!Number.isFinite(reviewNumber)||!reviewer.trim()||!evidence.trim()} className="rounded-md border bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50">Add review to session</button><button type="button" onClick={exportReviews} disabled={!reviews.length} className="rounded-md border px-3 py-2 font-semibold disabled:opacity-50">Export {reviews.length} review(s) to CSV</button></div>
   {verifications.length>0&&<div className="max-h-48 overflow-auto rounded-md border p-2"><h4 className="font-semibold">Saved verification register (latest first)</h4>{verifications.map(v=><p key={v.id} className="border-t py-1 text-xs">{v.category} · {v.reporting_period==="all"?"All periods":v.reporting_period} · {v.reviewer_name} · {new Date(v.verified_at).toLocaleString()} · {v.evidence_reference} · {v.status}</p>)}</div>}
   {reviews.length>0&&<p className="text-xs text-muted-foreground">{reviews.length} session review(s) recorded. Export CSV for retention; do not treat these as approved sign-offs.</p>}
  </div>}
  {error&&<p role="alert" className="text-sm text-red-600">Could not load KPI overview: {error}</p>}
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs">
   <span className="font-medium">Import integrity: {cards.filter(c=>c.validationIssues.length>0).length} of {cards.length} monitoring areas flagged · {cards.filter(c=>c.status==="Mismatch").length} reconciliation mismatches</span>
   <button type="button" onClick={()=>setShowChecks(v=>!v)} className="rounded-md border px-3 py-1 font-semibold hover:bg-muted" aria-expanded={showChecks}>{showChecks?"Hide validation details":"Show validation details"}</button>
  </div>
  {showChecks&&<div className="rounded-xl border bg-background p-4 text-sm space-y-3" aria-label="Saved import validation details">
   <h3 className="font-semibold">Latest saved import checks</h3>
   <p className="text-xs text-muted-foreground">These checks compare saved metric records with import metadata and reporting breakdowns. They do not inspect the original Excel transaction rows. A clean result is not an external source certification.</p>
   {cards.map(card=><div key={card.id} className="border-t pt-2 space-y-1">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{card.label}</strong><span className={`text-xs font-semibold ${card.validationIssues.length?"text-amber-700":"text-green-700"}`}>{!card.hasData?"No KPI data":card.validationIssues.length?`${card.validationIssues.length} check(s) flagged`:"Saved import checks passed"}</span></div>
    <p className="break-all text-xs text-muted-foreground">Source: {card.importFilename||"No saved import"} · Imported: {card.importedAt?new Date(card.importedAt).toLocaleString():"—"} · Saved metrics: {fmt(card.actualRows)} · Declared: {card.importedRows??"—"}</p>
    {card.validationIssues.map((issue,i)=><p key={i} className="text-xs text-amber-800">⚠ {issue}</p>)}
    {card.recoveredDates>0&&<p className="text-xs text-sky-700">{fmt(card.recoveredDates)} metric records with reporting months derived from saved year/month dimensions; source period_date remains empty.</p>}
    {card.status==="Source verification needed"&&card.hasData&&<p className="text-xs text-muted-foreground">{verifiedFor(card)?"Source verified for this import and period.":"Source verification has not been recorded for this import and period."}</p>}
   </div>)}
  </div>}
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
   {cards.map(card=><article key={card.id} className={`rounded-xl border p-4 shadow-sm ${colors[card.tone]}`}>
    <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{card.label}</h3><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/75 text-xl font-bold" aria-hidden="true">{card.icon}</span></div>
    <div className="mt-3 text-2xl font-bold tabular-nums">{card.hasData?`${card.unit==="LKR"?"LKR ":""}${fmt(card.total)}`:"—"}</div>
    <p className="mt-1 text-xs font-medium">{card.hasData?`${card.main} · latest import`:"No matching metrics found"}</p>
    {card.validationIssues.length>0&&<p className="mt-2 text-xs font-semibold text-amber-800" role="status">⚠ {card.validationIssues.length} import integrity check(s) flagged</p>}
    {verifiedFor(card)&&<p className="mt-2 text-xs font-bold text-green-800">✓ Source verified · {verifiedFor(card)?.reviewer_name} · {new Date(verifiedFor(card)!.verified_at).toLocaleDateString()}</p>}
    <p className={`mt-2 text-xs font-semibold ${card.status==="Mismatch"?"text-red-700":card.status==="Cross-checked"?"text-green-800":"text-amber-800"}`} role={card.status==="Mismatch"?"alert":undefined}>Stored breakdowns: {card.status}</p>
    {card.mismatches.length>0&&<p className="mt-1 text-xs text-red-800">Different total in: {card.mismatches.map(x=>`${x.name} (${fmt(x.total)})`).join("; ")}</p>}

    <div className="mt-3 border-t border-current/15 pt-2 text-xs opacity-80">{card.hasData?`${fmt(card.records)} metric entries${card.excludedViews?` · ${fmt(card.excludedViews)} overlapping breakdown entries excluded`:""}${card.period?` · ${card.period}`:""}`:"Check latest import and data access"}</div>
   </article>)}
  </div>
  <details className="text-xs text-muted-foreground"><summary className="cursor-pointer font-semibold">Technical notes and validation scope</summary><p className="mt-2">V47 supports an append-only source verification register when the approved database migration is installed; session-only CSV remains available. V46 filters by reporting month. V45 derives occupancy reporting months from saved dimension metadata where period_date is empty; no database values are rewritten. V44 validates saved metric counts, dates, numeric values and repeated keys; it also selects the latest settlement-specific Car Park import. V43 selects explicit measures rather than the first available metric. Car Park uses only the All dimension. Cross-checked means matching stored reporting breakdowns, not independent verification against Excel. Source verification needed means no independent breakdown was available. Mismatches must be investigated before relying on a KPI. Different units are not combined.</p></details>
 </section>;
}
