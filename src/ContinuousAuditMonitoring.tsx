import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import type { SupabaseClient } from '@supabase/supabase-js';
import './continuous-audit.css';

type Category = 'cancellations'|'discounts'|'cashier'|'occupancy'|'discharges'|'pharmacy'|'car_park';
type Metric = { category:Category; metric_name:string; period_date:string|null; dimension:string|null; value:number };
type DBMetric = Metric & { id:string; import_id:string };
const CATEGORIES: {id:Category; label:string; words:string[]}[] = [
 {id:'cancellations',label:'Billing cancellations',words:['cancellation']},
 {id:'discounts',label:'Discounts',words:['discount']},
 {id:'cashier',label:'Cashier collections',words:['cashier collection']},
 {id:'occupancy',label:'Hospital occupancy',words:['hospital occupancy']},
 {id:'discharges',label:'Discharged BHTs',words:['discharge bht']},
 {id:'pharmacy',label:'Pharmacy sales',words:['pharmacy locations']},
 {id:'car_park',label:'Car park',words:['car park']}
];
const formatNum=(n:number)=>new Intl.NumberFormat('en-LK',{maximumFractionDigits:2}).format(n);
const isoDate=(v:unknown):string|null=>{
 if(v instanceof Date && !isNaN(v.getTime()))return v.toISOString().slice(0,10);
 if(typeof v==='number' && v>30000 && v<80000){const d=XLSX.SSF.parse_date_code(v);return d?`${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`:null;}
 if(typeof v==='string') {const m=v.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;}
 return null;
};
const clean=(v:unknown)=>String(v??'').replace(/\s+/g,' ').trim();
const safeNumber=(v:unknown):number|null=>{const n=typeof v==='number'?v:Number(clean(v).replace(/,/g,''));return Number.isFinite(n)&&clean(v)!==''?n:null;};
/** Reads summary cells, NOT raw patient/vehicle/person rows. Never sends source workbook to server. */
function extractMetrics(buffer:ArrayBuffer,category:Category):Metric[]{
 const wb=XLSX.read(buffer,{type:'array',cellDates:true});
 const ws=wb.Sheets['DASHBOARD']||wb.Sheets[wb.SheetNames[0]];
 if(!ws)throw Error('No worksheet found');
 const rows=(XLSX.utils.sheet_to_json(ws,{header:1,defval:null,raw:true}) as unknown[][]).slice(0,5000);
 const metrics:Metric[]=[];
 // Summary reports contain repeated independent pairs/triples: label in one column, amount/count in next.
 // Only date-labelled summary pairs are imported. This avoids misinterpreting staff/vehicle identifiers as dates.
 for(let r=0;r<rows.length-1;r++){
  const header=rows[r]||[];
  for(let c=0;c<header.length-1;c++){
   const h=clean(header[c]).toLowerCase();
   if(!/^(entry date|exit date|outdate|out date|payment date|settled date|dis\. date|date|month|login time|discharge date)$/.test(h))continue;
   const next=clean(header[c+1]).toLowerCase();
   if(!/(amount|count|collection|discount|bill|vehicle|paid)/.test(next))continue;
   const name=next.includes('discount')?'Discount value':next.includes('collection')?'Collections':next.includes('count')?'Count':next.includes('amount')||next.includes('bill')?'Amount':'Value';
   for(let i=r+1;i<rows.length;i++){
    const row=rows[i]||[];const date=isoDate(row[c]);const val=safeNumber(row[c+1]);
    if(date&&val!==null)metrics.push({category,metric_name:name,period_date:date,dimension:null,value:val});
   }
  }
  if(metrics.length)break; // first recognized summary header row
 }
 // Occupancy summary uses named months, not dates: preserve as labels with null period.
 if(!metrics.length && category==='occupancy'){
  for(const row of rows){const month=clean(row[1]);const count=safeNumber(row[2]);if(/^(January|February|March|April|May|June|July|August|September|October|November|December)$/i.test(month)&&count!==null)
   metrics.push({category,metric_name:'Occupancy count',period_date:null,dimension:month,value:count});}
 }
 // Multiple snapshots often overlap. Import only one workbook per category/report period where possible.
 return metrics.filter(x=>Number.isFinite(x.value)).slice(0,5000);
}
function BarTrend({points}:{points:{label:string;value:number}[]}){
 const max=Math.max(1,...points.map(x=>Math.abs(x.value)));
 return <div className="ca-bars">{points.slice(-18).map((p,i)=><div className="ca-bar-item" key={i} title={`${p.label}: ${formatNum(p.value)}`}><div className="ca-bar" style={{height:`${Math.max(3,Math.abs(p.value)/max*100)}%`}}/><small>{p.label.slice(5)}</small></div>)}</div>;
}
export default function ContinuousAuditMonitoring({supabase,companyId}:{supabase:SupabaseClient;companyId:string|null}){
 const [category,setCategory]=useState<Category>('cancellations');
 const [records,setRecords]=useState<DBMetric[]>([]);
 const [thresholds,setThresholds]=useState<{id:string;category:string;metric_name:string;threshold:number;operator:string;enabled:boolean}[]>([]);
 const [exceptions,setExceptions]=useState<any[]>([]);
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const [limit,setLimit]=useState('');
 const refresh=async()=>{
  const [m,t,e]=await Promise.all([
   supabase.from('ca_metrics').select('id,import_id,category,metric_name,period_date,dimension,value').eq('category',category).eq('company_id',companyId).order('period_date',{ascending:false,nullsFirst:false}).limit(2000),
   supabase.from('ca_thresholds').select('*').eq('company_id',companyId),
   supabase.from('ca_exceptions').select('id,status,severity,note,metric_id,ca_metrics!inner(category,metric_name,period_date,value)').eq('company_id',companyId).limit(200)
  ]);
  if(m.error||t.error||e.error)setMessage(m.error?.message||t.error?.message||e.error?.message||'');
  setRecords((m.data||[]) as DBMetric[]);setThresholds(t.data||[]);setExceptions(e.data||[]);
 };
 useEffect(()=>{void refresh();},[category,companyId]);
 const metricNames=Array.from(new Set(records.map(x=>x.metric_name)));
 const [metricName,setMetricName]=useState('');
 useEffect(()=>setMetricName(metricNames[0]||''),[category,records.length]);
 const selected=records.filter(x=>x.metric_name===(metricName||metricNames[0]));
 const total=selected.reduce((s,x)=>s+Number(x.value),0);
 const trend=useMemo(()=>{
  const byDay=new Map<string,number>();selected.forEach(x=>{const d=x.period_date||x.dimension||'Unknown';byDay.set(d,(byDay.get(d)||0)+Number(x.value));});
  return [...byDay].sort(([a],[b])=>a.localeCompare(b)).map(([label,value])=>({label,value}));
 },[records,metricName]);
 const currentThreshold=thresholds.find(t=>t.category===category&&t.metric_name===(metricName||metricNames[0]));
 const flagged=selected.filter(x=>currentThreshold?.enabled&&(currentThreshold.operator==='gt'?Number(x.value)>currentThreshold.threshold:currentThreshold.operator==='gte'?Number(x.value)>=currentThreshold.threshold:currentThreshold.operator==='lt'?Number(x.value)<currentThreshold.threshold:Number(x.value)<=currentThreshold.threshold));
 async function upload(file:File){
  setBusy(true);setMessage('');
  try{
   if(!companyId)throw Error('Select a company first.');
   if(!/\.xlsx?$/i.test(file.name))throw Error('Select an Excel workbook.');
   if(file.size>20*1024*1024)throw Error('Workbook exceeds 20 MB. Use a smaller summary export.');
   const buf=await file.arrayBuffer();
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf))).map(x=>x.toString(16).padStart(2,'0')).join('');
   const metrics=extractMetrics(buf,category);
   if(!metrics.length)throw Error('No compatible date/amount summary was found on DASHBOARD. Check the export layout; raw records are not imported.');
   const {data:imp,error:impErr}=await supabase.from('ca_imports').insert({company_id:companyId,category,filename:file.name,file_hash:hash,row_count:metrics.length}).select('id').single();
   if(impErr)throw Error(impErr.code==='23505'?'This exact workbook was already imported for this company and category.':impErr.message);
   // Insert in chunks to respect API request sizes. Only aggregated date/value data is uploaded.
   for(let i=0;i<metrics.length;i+=250){const {error}=await supabase.from('ca_metrics').insert(metrics.slice(i,i+250).map(x=>({...x,company_id:companyId,import_id:imp.id})));if(error)throw Error(`Import partially completed: ${error.message}. Contact administrator; do not re-import blindly.`);}
   setMessage(`Imported ${metrics.length} summary values from ${file.name}. Source workbook was not uploaded.`);
   await refresh();
  }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function saveThreshold(){
  if(!companyId||!metricName||!Number.isFinite(Number(limit))||limit==='')return;
  setBusy(true);
  const {error}=await supabase.from('ca_thresholds').upsert({company_id:companyId,category,metric_name:metricName,operator:'gt',threshold:Number(limit),enabled:true},{onConflict:'company_id,category,metric_name'});
  setMessage(error?.message||'Threshold saved. Alerts are review indicators, not confirmed findings.');setBusy(false);await refresh();
 }
 async function logExceptions(){
  if(!companyId||!currentThreshold)return;
  setBusy(true);const rows=flagged.slice(0,200).map(x=>({company_id:companyId,metric_id:x.id,threshold_id:currentThreshold.id,severity:'Review'}));
  if(!rows.length){setMessage('No values exceed the selected threshold.');setBusy(false);return;}
  const {error}=await supabase.from('ca_exceptions').upsert(rows,{onConflict:'metric_id,threshold_id',ignoreDuplicates:true});
  setMessage(error?.message||`${rows.length} candidate exception(s) logged for audit review.`);setBusy(false);await refresh();
 }
 async function updateStatus(id:string,status:string){const {error}=await supabase.from('ca_exceptions').update({status,updated_at:new Date().toISOString()}).eq('id',id);setMessage(error?.message||'Exception updated.');await refresh();}
 return <section className="ca-root"><header><h2>Continuous Audit & Risk Monitoring</h2><p>Hospital operational trends and exception indicators — not staff performance.</p></header>
  <div className="ca-toolbar"><label>Monitoring area <select value={category} onChange={e=>setCategory(e.target.value as Category)}>{CATEGORIES.map(x=><option value={x.id} key={x.id}>{x.label}</option>)}</select></label>
  <label>Import a summary workbook <input type="file" accept=".xlsx,.xls" disabled={busy||!companyId} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value='';}}/></label></div>
  {message&&<p className="ca-message" role="status">{message}</p>}
  <div className="ca-cards"><article><small>Imported summary values</small><strong>{records.length}</strong></article><article><small>Selected metric total</small><strong>{formatNum(total)}</strong></article><article><small>Threshold exceptions</small><strong>{flagged.length}</strong></article><article><small>Open investigations</small><strong>{exceptions.filter(e=>e.status==='Open'||e.status==='Investigating').length}</strong></article></div>
  <div className="ca-panel"><div className="ca-toolbar"><label>Metric <select value={metricName||metricNames[0]||''} onChange={e=>setMetricName(e.target.value)}>{metricNames.map(x=><option key={x}>{x}</option>)}</select></label><label>Alert when daily value exceeds <input type="number" placeholder={String(currentThreshold?.threshold??'Set threshold')} value={limit} onChange={e=>setLimit(e.target.value)}/></label><button disabled={busy||!metricName} onClick={()=>void saveThreshold()}>Save threshold</button><button disabled={busy||!currentThreshold} onClick={()=>void logExceptions()}>Log exceptions</button></div><h3>Trend by reporting date</h3>{trend.length?<BarTrend points={trend}/>:<p>No compatible data imported yet.</p>}<small>Thresholds are not applied automatically on upload. Review the threshold and select “Log exceptions”.</small></div>
  <div className="ca-panel"><h3>Exception review queue</h3><div className="ca-scroll"><table><thead><tr><th>Period</th><th>Metric</th><th>Value</th><th>Status</th><th>Action</th></tr></thead><tbody>{exceptions.filter(e=>e.ca_metrics?.category===category).map(e=><tr key={e.id}><td>{e.ca_metrics?.period_date||'—'}</td><td>{e.ca_metrics?.metric_name}</td><td>{formatNum(Number(e.ca_metrics?.value||0))}</td><td>{e.status}</td><td><select value={e.status} onChange={x=>void updateStatus(e.id,x.target.value)}><option>Open</option><option>Investigating</option><option>Resolved</option><option>Dismissed</option></select></td></tr>)}</tbody></table></div></div>
  <p className="ca-footnote">Scope: aggregated DASHBOARD values only. A high value is an indicator requiring validation; it is not evidence of fraud. No patient identifiers or raw transaction details are stored.</p>
 </section>;
}
