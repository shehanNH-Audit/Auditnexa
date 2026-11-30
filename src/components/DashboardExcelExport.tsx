import { useState } from 'react';
import * as XLSX from 'xlsx';
import type { SupabaseClient } from '@supabase/supabase-js';

type Scope = 'night' | 'risk' | 'operational' | 'carpark';
type Cell = string | number;
type Snapshot = {report_type:string;filename:string;created_at:string;record_count:number|null;metric_name:string|null;metric_total:number|null;breakdown:unknown;trend:unknown};
const safe = (value:unknown):Cell => typeof value==='number'&&Number.isFinite(value)?value:String(value??'');
const object = (value:unknown):Record<string,unknown> => value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const array = (value:unknown):unknown[] => Array.isArray(value)?value:[];
const rowsFrom = (value:unknown,columns:string[]):Cell[][] => array(value).map(item=>{const v=object(item);return columns.map(k=>safe(v[k]));});
const sheetName = (label:string,used:Set<string>) => {const base=label.replace(/[\\/?*\[\]:]/g,' ').trim().slice(0,27)||'Report';let candidate=base;let n=2;while(used.has(candidate.toLowerCase()))candidate=`${base.slice(0,26-String(n).length)} ${n++}`;used.add(candidate.toLowerCase());return candidate;};
const add = (wb:XLSX.WorkBook,used:Set<string>,name:string,headers:string[],data:Cell[][]) => {const ws=XLSX.utils.aoa_to_sheet([headers,...data]);ws['!cols']=headers.map((h,i)=>({wch:Math.min(45,Math.max(15,h.length+3,...data.slice(0,80).map(r=>String(r[i]??'').length+2)))}));ws['!autofilter']={ref:`A1:${XLSX.utils.encode_col(headers.length-1)}${Math.max(1,data.length+1)}`};XLSX.utils.book_append_sheet(wb,ws,sheetName(name,used));};
function visualBars(rows:Cell[][],labelIndex:number,valueIndex:number):Cell[][] {const values=rows.map(r=>Math.abs(Number(r[valueIndex])||0));const max=Math.max(1,...values);return rows.map((r,i)=>[...r,'█'.repeat(Math.min(30,Math.round(30*values[i]/max)))]);}
async function fetchAll(supabase:SupabaseClient,table:string,select:string,companyId:string,filter?:{column:string;value:string}) {const results:Record<string,unknown>[]=[];for(let from=0;from<50000;from+=1000){let q=supabase.from(table).select(select).eq('company_id',companyId).range(from,from+999);if(filter)q=q.eq(filter.column,filter.value);const {data,error}=await q;if(error)throw Error(`${table}: ${error.message}`);results.push(...(data||[]) as Record<string,unknown>[]);if(!data||data.length<1000)return results;}throw Error(`${table} has more than 50,000 records; export a smaller scope to avoid an incomplete report.`);}
function snapshotSheets(wb:XLSX.WorkBook,used:Set<string>,snapshots:Snapshot[]) {
 const latest=new Map<string,Snapshot>();for(const s of snapshots){const identity=s.report_type==='Night Auditor Operations'?String(object(s.breakdown).register||s.report_type):s.report_type;if(!latest.has(identity))latest.set(identity,s);}
 add(wb,used,'Report Index',['Report','Source file','Saved at','Records','Metric','Metric total'],[...latest.values()].map(s=>[String(object(s.breakdown).register||s.report_type),s.filename,s.created_at,s.record_count??0,s.metric_name??'',s.metric_total??0]));
 for(const s of latest.values()){
  const b=object(s.breakdown);const summary:Cell[][]=[['Report',String(object(s.breakdown).register||s.report_type)],['Source',s.filename],['Saved at',s.created_at],['Record count',s.record_count??0],['Metric',s.metric_name??''],['Metric total',s.metric_total??0]];
  for(const key of ['count','total','exceptions','handoverPending','handoverIssues','handoverQuality','roundsActionTaken','roundsActionNotTaken','roundsWorking','drugFound','drugCollected','cashShortage','cashExcess','stockShortageValue','stockExcessValue','roomTotal','roomOccupied','roomEmpty'])if(typeof b[key]==='number')summary.push([key,safe(b[key])]);
  const totals=array(b.totals);const measures=array(b.measures);totals.forEach((v,i)=>summary.push([String(measures[i]??`Measure ${i+1}`),safe(v)]));
  const title=String(b.register||s.report_type);add(wb,used,title,['Indicator','Value'],summary);
  for(const [key,label] of [['daily','Daily'],['byArea','Area'],['byAuditor','Auditor']] as const){const data=rowsFrom(b[key],['name','checks','measure','exceptions']);if(data.length)add(wb,used,`${title.slice(0,17)} ${label}`,['Group','Checks','Measure','Exceptions','Visual comparison'],visualBars(data,0,2));}
  const dimensions=array(b.dimensions);dimensions.forEach((dim,i)=>{const d=object(dim);const rows=array(d.rows).map(r=>{const o=object(r);return [safe(o.name),...array(o.values).map(safe)];});if(rows.length)add(wb,used,`${title.slice(0,15)} ${i+1}`,['Group',...measures.map((v,j)=>String(v??`Measure ${j+1}`))],rows);});
  const trend=rowsFrom(s.trend,['date','total']);if(trend.length)add(wb,used,`${title.slice(0,17)} Trend`,['Date','Value','Visual comparison'],visualBars(trend,0,1));
 }
}
export default function DashboardExcelExport({supabase,companyId,scope}:{supabase:SupabaseClient;companyId:string;scope:Scope}) {
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 async function exportWorkbook(){if(!companyId)return;setBusy(true);setError('');try{
  const wb=XLSX.utils.book_new(),used=new Set<string>();const generated=new Date().toISOString();
  add(wb,used,'Export Information',['Field','Value'],[['Dashboard',scope],['Generated (UTC)',generated],['Company ID',companyId],['Scope','Saved aggregate snapshots and/or saved monitoring metrics'],['Chart note','Visual comparison columns are in-cell bars; editable native Excel charts are not included.'],['Data note','Unsaved uploads and unsaved dashboard filters are not included. Latest saved snapshot per report is used.']]);
  if(scope==='night'||scope==='operational'||scope==='risk'){
   const raw=await fetchAll(supabase,'ca_saved_dashboards','report_type,filename,created_at,record_count,metric_name,metric_total,breakdown,trend',companyId);
   const selected=(raw as unknown as Snapshot[]).filter(s=>scope==='night'?s.report_type==='Night Auditor Operations':scope==='operational'?!s.report_type==='Night Auditor Operations':!s.report_type==='Night Auditor Operations');
   selected.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
   if(scope!=='risk'||selected.length)snapshotSheets(wb,used,selected);
  }
  if(scope==='risk'||scope==='carpark'){
   const metrics=await fetchAll(supabase,'ca_metrics','category,metric_name,period_date,dimension,value',companyId,scope==='carpark'?{column:'category',value:'car_park'}:undefined);
   const filtered=scope==='risk'?metrics.filter(m=>m.category!=='car_park'):metrics;
   const categories=new Map<string,Record<string,unknown>[]>();for(const r of filtered){const key=String(r.category||'Other');categories.set(key,[...(categories.get(key)||[]),r]);}
   add(wb,used,'Metric Index',['Category','Rows','Total metric values'],[...categories].map(([name,records])=>[name,records.length,records.reduce((a,r)=>a+(Number(r.value)||0),0)]));
   for(const [category,records] of categories){const values=records.map(r=>[safe(r.period_date),safe(r.metric_name),safe(r.dimension),safe(r.value)]);add(wb,used,category,['Date','Metric','Dimension','Value'],values);
    const grouped=new Map<string,number>();for(const r of records){const k=`${r.metric_name||''} | ${r.dimension||''}`;grouped.set(k,(grouped.get(k)||0)+(Number(r.value)||0));}const summary=[...grouped].sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).map(([k,v])=>[k,v] as Cell[]);add(wb,used,`${category} chart data`,['Metric / Dimension','Total','Visual comparison'],visualBars(summary,0,1));
   }
   if(scope==='risk'){const exceptions=await fetchAll(supabase,'ca_exceptions','status,severity,note,metric_id,updated_at',companyId);add(wb,used,'Exception Summary',['Status','Severity','Count'],[...exceptions.reduce((m,r)=>{const k=`${r.status||''}\u0000${r.severity||''}`;m.set(k,(m.get(k)||0)+1);return m;},new Map<string,number>())].map(([k,n])=>[...k.split('\u0000'),n]));}
  }
  if(wb.SheetNames.length===1)add(wb,used,'No Saved Data',['Message'],[['No saved report data found for this dashboard and company. Save dashboard reports first.']]);
  XLSX.writeFile(wb,`${scope==='night'?'Night_Auditor':scope==='risk'?'Risk_Monitoring':scope==='carpark'?'Car_Park':'Operational_Dashboards'}_Complete_Report_${generated.slice(0,10)}.xlsx`,{compression:true});
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
 return <div className="my-3 rounded-md border border-input bg-background p-3"><button type="button" disabled={busy||!companyId} onClick={()=>void exportWorkbook()} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{busy?'Preparing Excel…':'Download Complete Dashboard (Excel)'}</button><p className="mt-2 text-xs text-muted-foreground">Exports saved reports for this company into one workbook with KPI tables, trends, and in-cell visual comparisons. Unsaved uploads are excluded; Excel-native charts are not yet supported.</p>{error&&<p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}</div>;
}
