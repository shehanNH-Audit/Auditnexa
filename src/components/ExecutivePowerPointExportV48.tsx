import {useEffect,useMemo,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createPowerPoint,type PptSlide,type PptShape} from "./pptxWriterV48";
import {loadNightSnapshots,buildNightSlides} from "./nightPptSlidesV49";

type ImportRow={id:string;category:string;filename:string;imported_at:string};
type Metric={category:string;metric_name:string;value:number;period_date:string|null;dimension:string|null;import_id:string};
type Verification={import_id:string;category:string;reporting_period:string;metric_name:string;dashboard_total:number;status:string;reviewer_name:string;verified_at:string;evidence_reference:string};
type Audit={id:string;code:string|null;title:string;stage:string;priority:string|null;program_approved:boolean|null;report_approved:boolean|null;planned_start:string|null;target_date:string|null;year:number|null};
type Task={audit_id:string;status:string;due_date:string|null;completed_at:string|null};
type Finding={audit_id:string;title:string;agreed_action:string|null;management_response:string|null;status:string|null;due_date:string|null;risk_rating:string|null};
const CONFIG=[
 {id:"cancellations",label:"Billing cancellations",metric:"Cancelled amount",unit:"LKR"},
 {id:"discounts",label:"Discounts",metric:"Discount value",unit:"LKR"},
 {id:"cashier",label:"Cashier collections",metric:"Collection amount",unit:"LKR"},
 {id:"occupancy",label:"Total admissions",metric:"Ward monthly admission count",unit:"admissions"},
 {id:"discharges",label:"Discharged BHTs",metric:"Discharge BHT count",unit:"BHTs"},
 {id:"pharmacy",label:"Pharmacy sales",metric:"Pharmacy sales amount",unit:"LKR"},
 {id:"car_park",label:"Car park settlements",metric:"Car park | settlement | Settled amount",unit:"LKR"},
] as const;
const MONTHS=["january","february","march","april","may","june","july","august","september","october","november","december"];
function dateOf(m:Metric){if(m.period_date)return m.period_date;if(m.category!=="occupancy")return null;try{const o=JSON.parse(m.dimension||"");const y=String(o.year||"");const mo=MONTHS.indexOf(String(o.month||"").toLowerCase());return /^\d{4}$/.test(y)&&mo>=0?`${y}-${String(mo+1).padStart(2,"0")}-01`:null;}catch{return null;}}
const nfmt=(n:number)=>new Intl.NumberFormat("en-LK",{maximumFractionDigits:2}).format(n);
const isDone=(s:string)=>/^(done|completed|complete|closed|finished)$/i.test(s.trim());
const today=()=>new Date().toISOString().slice(0,10);
const short=(s:string,max=78)=>s.length>max?s.slice(0,max-1)+"…":s;
function base(title:string,subtitle:string):PptSlide {return {title,shapes:[
 {x:0,y:0,w:13.333,h:0.18,fill:"#0D9488"},
 {x:0.55,y:0.38,w:12.2,h:0.55,text:title,size:24,bold:true,color:"#142B45"},
 {x:0.55,y:1.01,w:12.2,h:0.34,text:subtitle,size:11,color:"#64748B"},
 {x:0.55,y:7.09,w:12.1,h:0.2,text:"Nawaloka Hospitals PLC  |  Internal Audit  |  Confidential",size:8,color:"#64748B"},
 ]};}
function line(s:PptSlide,text:string,y:number,size=13,color="#142B45") {s.shapes.push({x:0.65,y,w:11.95,h:0.39,text:short(text,125),size,color});}
function pill(s:PptSlide,x:number,y:number,w:number,label:string,value:string){s.shapes.push({x,y,w,h:1.05,fill:"#EFF6FF",stroke:"#D8E7F5"},{x:x+0.1,y:y+0.08,w:w-0.2,h:0.28,text:label,size:10,color:"#64748B"},{x:x+0.1,y:y+0.42,w:w-0.2,h:0.47,text:value,size:18,bold:true,color:"#142B45"});}
export default function ExecutivePowerPointExportV48({supabase,companyId}:{supabase:SupabaseClient;companyId:string}){
 const [imports,setImports]=useState<ImportRow[]>([]);const [metrics,setMetrics]=useState<Metric[]>([]);
 const [verifications,setVerifications]=useState<Verification[]>([]);const [audits,setAudits]=useState<Audit[]>([]);const [tasks,setTasks]=useState<Task[]>([]);const [findings,setFindings]=useState<Finding[]>([]);
 const [periodMode,setPeriodMode]=useState<"all"|"month"|"range">("all");const [period,setPeriod]=useState("");const [startDate,setStartDate]=useState("");const [endDate,setEndDate]=useState("");const [loading,setLoading]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notes,setNotes]=useState("");
 useEffect(()=>{let cancelled=false;async function load(){setLoading(true);setError("");try{
  const imp=await supabase.from("ca_imports").select("id,category,filename,imported_at").eq("company_id",companyId).order("imported_at",{ascending:false}).limit(1000);if(imp.error)throw imp.error;
  const latest=new Map<string,ImportRow>();for(const i of (imp.data||[]) as ImportRow[]){if(i.category==="car_park"&&!/^\[CP:settlement\]/i.test(i.filename||""))continue;if(!latest.has(i.category))latest.set(i.category,i);}
  const all:Metric[]=[];for(const i of latest.values()){let offset=0;while(true){const page=await supabase.from("ca_metrics").select("category,metric_name,value,period_date,dimension,import_id").eq("company_id",companyId).eq("import_id",i.id).order("id").range(offset,offset+999);if(page.error)throw page.error;const data=(page.data||[]) as Metric[];all.push(...data);if(data.length<1000)break;offset+=1000;}}
  const [ver,aud]=await Promise.all([
   supabase.from("ca_kpi_verifications").select("import_id,category,reporting_period,metric_name,dashboard_total,status,reviewer_name,verified_at,evidence_reference").eq("company_id",companyId).order("verified_at",{ascending:false}).limit(1000),
   supabase.from("audits").select("id,code,title,stage,priority,program_approved,report_approved,planned_start,target_date,year").eq("company_id",companyId).limit(1000)
  ]);
  if(ver.error)throw ver.error;if(aud.error)throw aud.error;
  const auditRows=(aud.data||[]) as Audit[];const ids=auditRows.map(a=>a.id);const taskRows:Task[]=[];const findingRows:Finding[]=[];
  for(let k=0;k<ids.length;k+=100){const part=ids.slice(k,k+100);const [t,f]=await Promise.all([
   supabase.from("tasks").select("audit_id,status,due_date,completed_at").in("audit_id",part).limit(1000),
   supabase.from("findings").select("audit_id,title,agreed_action,management_response,status,due_date,risk_rating").in("audit_id",part).limit(1000)
  ]);if(t.error)throw t.error;if(f.error)throw f.error;taskRows.push(...(t.data||[]) as Task[]);findingRows.push(...(f.data||[]) as Finding[]);}
  if(!cancelled){setImports([...latest.values()]);setMetrics(all);setVerifications((ver.data||[]) as Verification[]);setAudits(auditRows);setTasks(taskRows);setFindings(findingRows);}
 }catch(e){if(!cancelled)setError(e instanceof Error?e.message:String(e));}finally{if(!cancelled)setLoading(false);}}if(companyId)void load();return()=>{cancelled=true};},[supabase,companyId]);
 const months=useMemo(()=>[...new Set(metrics.map(dateOf).filter((x):x is string=>!!x).map(d=>d.slice(0,7)))].sort().reverse(),[metrics]);
 useEffect(()=>{if(months.length&&!months.includes(period))setPeriod(months[0]);},[months,period]);
 const periodLabel=periodMode==="all"?"All saved periods (latest import)":periodMode==="month"?period:`${startDate||"Start unspecified"} to ${endDate||"End unspecified"}`;
 const inPeriod=(m:Metric)=>{if(periodMode==="all")return true;const d=dateOf(m);if(!d)return false;if(periodMode==="month")return d.slice(0,7)===period;return !!startDate&&!!endDate&&d>=startDate&&d<=endDate;};
 const validPeriod=periodMode==="all"||(periodMode==="month"&&!!period)||(periodMode==="range"&&!!startDate&&!!endDate&&startDate<=endDate);
 const latestIds=useMemo(()=>new Map(imports.map(i=>[i.category,i.id])),[imports]);
 const kpis=useMemo(()=>CONFIG.map(c=>{const rows=metrics.filter(m=>m.category===c.id&&m.import_id===latestIds.get(c.id)&&m.metric_name===c.metric&&inPeriod(m)&&(c.id!=="car_park"||String(m.dimension||"").trim().toLowerCase()==="all"));const total=rows.reduce((s,r)=>s+Number(r.value||0),0);const v=verifications.find(v=>v.import_id===latestIds.get(c.id)&&v.category===c.id&&v.metric_name===c.metric&&v.reporting_period===(periodMode==="all"?"all":periodMode==="month"?period:"__no_range_signoff__")&&v.status==="verified"&&Math.abs(Number(v.dashboard_total)-total)<=Math.max(0.02,Math.abs(total)*1e-8));return {...c,total,rows,verification:v,filename:imports.find(i=>i.category===c.id)?.filename||""};}),[metrics,latestIds,verifications,imports,period,periodMode,startDate,endDate]);
 const download=async()=>{if(!validPeriod)return;setBusy(true);setError("");try{
  const slides:PptSlide[]=[];const date=today();const intro:PptSlide={title:"Executive Audit Assurance",shapes:[{x:0,y:0,w:13.333,h:7.5,fill:"#10283F"},{x:.72,y:.76,w:.13,h:5.9,fill:"#0D9488"},{x:1.12,y:1.1,w:10.8,h:.42,text:"NAWALOKA HOSPITALS PLC  /  INTERNAL AUDIT",size:14,color:"#93CBD0"},{x:1.12,y:1.83,w:11.2,h:1.18,text:"EXECUTIVE AUDIT ASSURANCE",size:34,bold:true,color:"#FFFFFF"},{x:1.12,y:3.12,w:11.0,h:.8,text:"Operational risk  •  Audit program progress  •  Night audit operations",size:17,color:"#D5E6F1"},{x:1.12,y:6.65,w:11.2,h:.35,text:"CONFIDENTIAL  |  MANAGEMENT & AUDIT COMMITTEE",size:10,color:"#93CBD0"}]};pill(intro,0.75,4.55,3.7,"Reporting period",periodLabel);pill(intro,4.85,4.55,3.7,"KPI categories",String(kpis.length));pill(intro,8.95,4.55,3.7,"Period sign-offs",String(kpis.filter(k=>k.verification).length));slides.push(intro);
  const overview=base("KPI overview","Period: "+periodLabel+" | Latest saved import per category");
  kpis.forEach((k,i)=>{const x=0.65+(i%2)*6.13,y=1.57+Math.floor(i/2)*1.24;overview.shapes.push({x,y,w:5.88,h:1.07,fill:"#EFF6FF",stroke:"#DCE8F2"},{x:x+0.13,y:y+0.1,w:5.58,h:0.31,text:k.label,size:12,bold:true},{x:x+0.13,y:y+0.44,w:3.7,h:0.44,text:k.rows.length?(k.unit==="LKR"?"LKR ":"")+nfmt(k.total):"No records for month",size:17,bold:true},{x:x+3.7,y:y+0.52,w:2,h:0.25,text:k.verification?"Source verified":"Not signed off",size:9,color:k.verification?"#047857":"#B45309"});});slides.push(overview);
  const verify=base("Source verification register","Sign-off is matched to exact import, KPI measure and reporting month");kpis.forEach((k,i)=>line(verify,`${k.label}: ${k.verification?`VERIFIED by ${k.verification.reviewer_name} (${k.verification.verified_at.slice(0,10)})`:`NOT VERIFIED for ${periodLabel}`}`,1.54+i*0.63,12,k.verification?"#047857":"#9A3412"));slides.push(verify);
  const trend=base("Monthly operational trend charts","Editable charts based on saved records | "+periodLabel);let chartCount=0;
  for(const k of kpis){if(!k.rows.length)continue;const grouped=new Map<string,number>();for(const r of k.rows){const d=dateOf(r);if(!d)continue;const bucket=periodMode==="month"?`Day ${d.slice(8,10)}`:d.slice(0,7);grouped.set(bucket,(grouped.get(bucket)||0)+Number(r.value||0));}const entries=[...grouped.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(0,24);if(!entries.length)continue;
   const slide=base(k.label+" — reporting trend",`Source: ${short(k.filename,85)} | ${periodLabel} | ${k.unit}`);const max=Math.max(...entries.map(x=>Math.abs(x[1])),1);const x0=0.9,baseY=5.9,barArea=10.9;entries.forEach(([label,val],i)=>{const width=barArea/entries.length;const h=Math.min(3.7,Math.abs(val)/max*3.7);slide.shapes.push({x:x0+i*width+0.07,y:baseY-h,w:Math.max(0.1,width-0.14),h,fill:val<0?"#D97706":"#0D9488"},{x:x0+i*width,y:6.0,w:width,h:0.25,text:label.replace("Day ",""),size:8,align:"center"});});line(slide,"Total: "+(k.unit==="LKR"?"LKR ":"")+nfmt(k.total)+" | Metric records: "+k.rows.length,1.49,12);slides.push(slide);chartCount++;}
  if(!chartCount)line(trend,"No monthly metric records were available for the selected period.",1.7);else line(trend,`${chartCount} category charts follow. All bars and labels are editable PowerPoint shapes.`,1.7);slides.splice(3,0,trend);
  const auditSlide=base("Audit program progress","Current engagement status as at "+date+" (not restricted to KPI reporting month)");const completed=audits.filter(a=>isDone(a.stage)).length;const inProgress=audits.filter(a=>/progress|fieldwork|review|report|execution|ongoing/i.test(a.stage)).length;const planned=audits.length-completed-inProgress;const doneTasks=tasks.filter(t=>t.completed_at||isDone(t.status)).length;const overdue=tasks.filter(t=>!(t.completed_at||isDone(t.status))&&!!t.due_date&&t.due_date<date).length;
  pill(auditSlide,0.65,1.7,2.8,"Engagements",String(audits.length));pill(auditSlide,3.77,1.7,2.8,"Completed",String(completed));pill(auditSlide,6.89,1.7,2.8,"In progress",String(inProgress));pill(auditSlide,10.01,1.7,2.6,"Planned / other",String(planned));pill(auditSlide,0.65,3.1,3.65,"Task completion",tasks.length?`${doneTasks}/${tasks.length} (${Math.round(doneTasks/tasks.length*100)}%)`:"No tasks recorded");pill(auditSlide,4.6,3.1,3.65,"Overdue open tasks",String(overdue));pill(auditSlide,8.55,3.1,3.65,"Programs approved",`${audits.filter(a=>a.program_approved).length}/${audits.length}`);line(auditSlide,"Task completion is based on recorded task statuses; engagement stages are reported separately.",5.1,11);slides.push(auditSlide);
  const auditsByPriority=[...audits].sort((a,b)=>String(a.target_date||"9999").localeCompare(String(b.target_date||"9999")));
  for(let start=0;start<auditsByPriority.length;start+=9){const slide=base("Audit engagement progress"+(start?" (continued)":""),"Status and task completion by engagement | as at "+date);auditsByPriority.slice(start,start+9).forEach((a,i)=>{const ts=tasks.filter(t=>t.audit_id===a.id);const done=ts.filter(t=>t.completed_at||isDone(t.status)).length;line(slide,`${a.code||"—"}  ${short(a.title,54)}  |  ${a.stage}  |  Tasks ${done}/${ts.length}  |  Target ${a.target_date||"—"}`,1.52+i*0.55,11);});slides.push(slide);}
  const active=findings.filter(f=>!isDone(String(f.status||"")));const actions=active.filter(f=>String(f.agreed_action||f.management_response||"").trim());const rec=base("Audit observations and recommendations","Only recommendations/actions already recorded in the application are included");pill(rec,0.65,1.7,3.65,"Open findings",String(active.length));pill(rec,4.8,1.7,3.65,"Open findings with actions",String(actions.length));pill(rec,8.95,1.7,3.65,"Overdue findings",String(active.filter(f=>f.due_date&&f.due_date<date).length));line(rec,actions.length?"Detailed management actions follow.":"No recorded management actions are available. No recommendations have been invented.",3.65,12);slides.push(rec);
  for(let start=0;start<actions.length;start+=6){const slide=base("Management actions"+(start?" (continued)":""),"Recorded actions and recommendations | as at "+date);actions.slice(start,start+6).forEach((f,i)=>{const a=audits.find(a=>a.id===f.audit_id);const y=1.52+i*0.86;slide.shapes.push({x:0.65,y,w:12.0,h:0.33,text:short(`${a?.code||"Audit"}: ${f.title} | ${f.risk_rating||"Unrated"} | Due ${f.due_date||"—"}`,110),size:11,bold:true},{x:0.83,y:y+0.33,w:11.65,h:0.4,text:short(f.agreed_action||f.management_response||"",135),size:10,color:"#475569"});});slides.push(slide);}
  const caveat=base("Reporting basis and limitations","Data lineage and scope");[
   `Operational KPIs: ${periodLabel}; latest saved import for each report category.`,
   "Source verified status requires exact import, metric and selected period sign-off.",
   "All-period verification does not verify monthly/range subtotals; range has no register sign-off key.",
   "Audit engagement/task/finding progress is current as at the export date, not a monthly snapshot.",
   "Trend charts use saved KPI metric records, not raw Excel transactions; max 24 buckets shown.",
   "Car park settlement totals use only the 'All' dimension to avoid overlapping breakdowns.",
   "No audit recommendations are generated where no management action is recorded.",
   "Presentation is a reporting aid; review for completeness before committee circulation.",
  ].forEach((s,i)=>line(caveat,s,1.53+i*0.59,11));if(notes.trim())line(caveat,"Presenter note: "+short(notes.trim(),100),6.39,10);slides.push(caveat);
  const nightSnapshots=await loadNightSnapshots(supabase,companyId);
  slides.push(...buildNightSlides(nightSnapshots,periodLabel));
  const blob=createPowerPoint(slides);const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`Nawaloka_Corporate_Executive_Audit_${periodMode==="all"?"all_latest":periodMode==="month"?period:`${startDate}_to_${endDate}`}_V50.pptx`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}};
 return <section className="mb-6 rounded-xl border bg-card p-4 space-y-3" aria-label="V48 executive PowerPoint generator">
  <div><h2 className="text-xl font-bold">V50 — Corporate Executive PowerPoint Generator</h2><p className="text-sm text-muted-foreground">Corporate executive deck with selectable reporting periods, KPIs, charts, verification, audit program progress, management actions and Night Auditor operations.</p></div>
  <div className="flex flex-wrap items-end gap-3"><label className="space-y-1 text-sm font-medium">Reporting period<select className="block rounded-md border bg-background p-2" value={periodMode} onChange={e=>setPeriodMode(e.target.value as "all"|"month"|"range")} disabled={loading}><option value="all">All saved periods (latest import)</option><option value="month">Monthly</option><option value="range">Custom date range</option></select></label>{periodMode==="month"&&<label className="space-y-1 text-sm font-medium">Month<select className="block rounded-md border bg-background p-2" value={period} onChange={e=>setPeriod(e.target.value)} disabled={loading}>{months.map(m=><option key={m} value={m}>{m}</option>)}</select></label>}{periodMode==="range"&&<><label className="space-y-1 text-sm font-medium">From<input type="date" className="block rounded-md border bg-background p-2" value={startDate} onChange={e=>setStartDate(e.target.value)}/></label><label className="space-y-1 text-sm font-medium">To<input type="date" className="block rounded-md border bg-background p-2" min={startDate||undefined} value={endDate} onChange={e=>setEndDate(e.target.value)}/></label></>}<button className="rounded-md bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" type="button" disabled={loading||busy||!validPeriod} onClick={()=>void download()}>{busy?"Generating…":"Download Executive PowerPoint (.pptx)"}</button></div>
  <p className="text-xs text-muted-foreground">Audit program progress is live as of export time. Monthly or custom-range KPI totals may differ from all-period totals. Only exact saved period sign-offs appear as verified; custom ranges remain unsigned. No database changes required.</p>
  <label className="block space-y-1 text-sm">Optional presenter note<input className="block w-full rounded-md border bg-background p-2" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Optional note for the presentation's reporting-basis slide"/></label>
  {loading&&<p className="text-sm">Loading saved dashboard and audit program records…</p>}{error&&<p className="text-sm text-red-700" role="alert">Unable to generate presentation: {error}</p>}
  {!loading&&!error&&<p className="text-xs">Loaded: {imports.length} report categories · {audits.length} audit engagements · {tasks.length} audit tasks · {findings.length} findings · {verifications.length} verification records.</p>}
 </section>;
}
