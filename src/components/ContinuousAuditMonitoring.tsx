import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import type { SupabaseClient } from '@supabase/supabase-js';
import './continuous-audit.css';
import CarParkDashboards from './CarParkDashboards';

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





type PharmacyPreview={metrics:Metric[];records:number;total:number;locations:number;dates:number;skipped:number;sheet:string;header:number};
function parsePharmacyReport(buffer:ArrayBuffer):PharmacyPreview{
 const wb=XLSX.read(buffer,{type:'array',cellDates:false});const norm=(v:unknown)=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
 let rows:unknown[][]=[],sheet='',head=-1;
 for(const name of [...wb.SheetNames].sort((a,b)=>Number(/^data\s*$/i.test(b))-Number(/^data\s*$/i.test(a)))){
  const rr=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:null}) as unknown[][];
  const idx=rr.slice(0,35).findIndex(r=>{const h=r.map(norm);return h.includes('DATE')&&h.includes('LOCATION')&&h.includes('AMOUNT');});
  if(idx>=0){rows=rr;sheet=name;head=idx;break;}
 }
 if(head<0)throw Error('Pharmacy sales data not detected. Expected DATE, LOCATION and AMOUNT columns in Data worksheet.');
 const h=rows[head].map(norm),dateCol=h.indexOf('DATE'),locationCol=h.indexOf('LOCATION'),amountCol=h.indexOf('AMOUNT');
 const groups=new Map<string,number>(),locs=new Set<string>(),days=new Set<string>();let records=0,total=0,skipped=0;
 for(const row of rows.slice(head+1)){
  if(!row.some(v=>clean(v)))continue;
  const date=isoDate(row[dateCol]),location=clean(row[locationCol]),amount=safeNumber(row[amountCol]);
  if(!date||!location||amount===null||/^grand total$/i.test(location)){skipped++;continue;}
  const key=JSON.stringify([date,location]);groups.set(key,(groups.get(key)||0)+amount);
  locs.add(location);days.add(date);records++;total+=amount;
 }
 if(!records)throw Error('Pharmacy columns detected, but no valid sales records were found.');
 const metrics:Metric[]=[...groups].map(([dimension,value])=>({category:'pharmacy',metric_name:'Pharmacy sales amount',period_date:(JSON.parse(dimension) as string[])[0],dimension,value:Number(value.toFixed(2))}));
 return {metrics,records,total,locations:locs.size,dates:days.size,skipped,sheet,header:head+1};
}
function PharmacyDashboard({metrics}:{metrics:Metric[]}){
 const rows=useMemo(()=>metrics.filter(x=>x.metric_name==='Pharmacy sales amount'&&x.dimension).flatMap(x=>{try{const [date,location]=JSON.parse(x.dimension!) as string[];return [{date,location,amount:Number(x.value)}];}catch{return [];}}),[metrics]);
 const locations=['All locations',...new Set(rows.map(r=>r.location))].sort();
 const [location,setLocation]=useState('All locations');
 const filtered=rows.filter(r=>location==='All locations'||r.location===location);
 const daily=new Map<string,number>(),byLocation=new Map<string,number>();for(const r of filtered){daily.set(r.date,(daily.get(r.date)||0)+r.amount);byLocation.set(r.location,(byLocation.get(r.location)||0)+r.amount);}
 const days=[...daily].sort((a,b)=>a[0].localeCompare(b[0]));const sites=[...byLocation].sort((a,b)=>b[1]-a[1]);
 const total=days.reduce((n,x)=>n+x[1],0),maxDaily=Math.max(1,...days.map(x=>x[1])),maxSite=Math.max(1,...sites.map(x=>x[1]));
 const W=850,H=220,pad=32,lo=Math.min(0,...days.map(x=>x[1])),hi=Math.max(1,...days.map(x=>x[1])),range=hi-lo||1;
 const points=days.map(([_,v],i)=>`${pad+(days.length===1?0:i*(W-2*pad)/(days.length-1))},${H-pad-(v-lo)/range*(H-2*pad)}`).join(' ');
 return <div className="ca-panel"><h3>Pharmacy Locations Sales Analysis — Interactive Dashboard</h3>
 <div className="ca-toolbar"><label>LOCATION <select value={location} onChange={e=>setLocation(e.target.value)}>{locations.map(x=><option key={x} value={x}>{x}</option>)}</select></label><span>All charts and tables update with the location selection.</span></div>
 <div className="ca-cards"><article><small>Total sales (LKR)</small><strong>{formatNum(total)}</strong></article><article><small>Reporting dates</small><strong>{days.length}</strong></article><article><small>Locations selected</small><strong>{sites.length}</strong></article><article><small>Average sales per reporting date (LKR)</small><strong>{formatNum(days.length?total/days.length:0)}</strong></article></div>
 <div className="ca-pharmacy-layout"><div><h4>Date-wise Sales</h4><div className="ca-scroll"><table><thead><tr><th>Date</th><th>Amount (LKR)</th></tr></thead><tbody>{days.map(([d,v])=><tr key={d}><td>{d}</td><td style={{textAlign:'right'}}>{formatNum(v)}</td></tr>)}</tbody></table></div></div>
 <div><h4>Sales by Location</h4><div className="ca-scroll"><table><thead><tr><th>Location</th><th>Amount (LKR)</th></tr></thead><tbody>{sites.map(([site,v])=><tr key={site}><td>{site}</td><td style={{textAlign:'right'}}>{formatNum(v)}</td></tr>)}</tbody></table></div></div></div>
 <h4>Daily Sales Trend — Bar Chart (LKR)</h4><div className="ca-pharmacy-bars">{days.map(([d,v])=><div key={d} className="ca-pharmacy-bar-cell" title={`${d}: LKR ${formatNum(v)}`}><span>{formatNum(v/1000000)}m</span><div className="ca-pharmacy-bar" style={{height:`${Math.max(2,Math.abs(v)/maxDaily*100)}%`}}/><small>{d.slice(8)}</small></div>)}</div>
 <h4>Daily Sales Trend — Line Chart (LKR)</h4>{days.length>0?<div className="ca-pharmacy-line"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daily pharmacy sales line chart"><line x1={pad} y1={H-pad} x2={W-pad} y2={H-pad} stroke="#94a3b8"/><polyline points={points} fill="none" stroke="#32669f" strokeWidth="3"/>{days.map(([d,v],i)=><circle key={d} cx={pad+(days.length===1?0:i*(W-2*pad)/(days.length-1))} cy={H-pad-(v-lo)/range*(H-2*pad)} r="4" fill="#32669f"><title>{`${d}: LKR ${formatNum(v)}`}</title></circle>)}</svg></div>:<p>No sales for selected location.</p>}
 <small>Source: DATE, LOCATION and AMOUNT in the Data sheet. Daily figures are sales totals, not individual invoice counts. Only date/location aggregates are stored in Supabase.</small></div>;
}

type DischargePreview={metrics:Metric[];count:number;amount:number;dates:number;hospitals:number;wards:number;sheet:string;header:number;skipped:number};
function parseDischargeReport(buffer:ArrayBuffer):DischargePreview{
 const wb=XLSX.read(buffer,{type:'array',cellDates:false});const norm=(v:unknown)=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
 let rows:unknown[][]=[],sheet='',head=-1;
 for(const name of [...wb.SheetNames].sort((a,b)=>Number(/^data$/i.test(b))-Number(/^data$/i.test(a)))){
  const rr=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:null}) as unknown[][];
  const idx=rr.slice(0,40).findIndex(r=>{const h=r.map(norm);return h.includes('DISDATE')&&h.includes('HOSBILL')&&h.includes('ROOM')&&h.includes('HOS');});
  if(idx>=0){rows=rr;sheet=name;head=idx;break;}
 }
 if(head<0)throw Error('Discharge data not found: expected Hos., Room, Dis Date and Hos. Bill columns in the Data sheet.');
 const h=rows[head].map(norm),ix=(...names:string[])=>h.findIndex(v=>names.includes(v));
 const hospital=ix('HOS','HOSPITAL'),ward=ix('ROOM','WARD'),date=ix('DISDATE','DISCHARGEDATE'),bill=ix('HOSBILL','HOSPITALBILL');
 const grouped=new Map<string,{count:number;amount:number}>(),hospitals=new Set<string>(),wards=new Set<string>();let count=0,amount=0,skipped=0;
 for(const r of rows.slice(head+1)){
  if(!r.some(x=>clean(x)))continue;
  const d=isoDate(r[date]),hos=clean(r[hospital]),room=clean(r[ward]),value=safeNumber(r[bill]);
  if(!d||!hos||!room||value===null||/total/i.test(hos)){skipped++;continue;}
  const key=JSON.stringify([d,hos,room]);const old=grouped.get(key)||{count:0,amount:0};old.count++;old.amount+=value;grouped.set(key,old);
  hospitals.add(hos);wards.add(room);count++;amount+=value;
 }
 if(!count)throw Error('Discharge columns detected but no valid dated discharge records found.');
 const metrics:Metric[]=[];
 for(const [dimension,v] of grouped){metrics.push({category:'discharges',metric_name:'Discharge BHT count',period_date:JSON.parse(dimension)[0],dimension,value:v.count});metrics.push({category:'discharges',metric_name:'Hospital bill amount',period_date:JSON.parse(dimension)[0],dimension,value:Number(v.amount.toFixed(2))});}
 return {metrics,count,amount,dates:new Set([...grouped.keys()].map(x=>JSON.parse(x)[0])).size,hospitals:hospitals.size,wards:wards.size,sheet,header:head+1,skipped};
}
function DischargeDashboard({metrics}:{metrics:Metric[]}){
 const rows=useMemo(()=>{const m=new Map<string,{date:string;hospital:string;ward:string;count:number;amount:number}>();for(const x of metrics){if(!x.dimension)continue;try{const [date,hospital,ward]=JSON.parse(x.dimension) as string[];const key=x.dimension;const r=m.get(key)||{date,hospital,ward,count:0,amount:0};if(x.metric_name==='Discharge BHT count')r.count+=Number(x.value);if(x.metric_name==='Hospital bill amount')r.amount+=Number(x.value);m.set(key,r);}catch{}}return [...m.values()];},[metrics]);
 const [hospital,setHospital]=useState('All hospitals'),[ward,setWard]=useState('All wards'),[date,setDate]=useState('All dates');
 const hospitals=['All hospitals',...new Set(rows.map(x=>x.hospital))].sort(),wards=['All wards',...new Set(rows.map(x=>x.ward))].sort(),dates=['All dates',...new Set(rows.map(x=>x.date))].sort();
 const filtered=rows.filter(x=>(hospital==='All hospitals'||x.hospital===hospital)&&(ward==='All wards'||x.ward===ward)&&(date==='All dates'||x.date===date));
 const daily=new Map<string,{count:number;amount:number}>();for(const r of filtered){const x=daily.get(r.date)||{count:0,amount:0};x.count+=r.count;x.amount+=r.amount;daily.set(r.date,x);}
 const series=[...daily].sort((a,b)=>a[0].localeCompare(b[0]));const total=series.reduce((n,x)=>n+x[1].count,0),bill=series.reduce((n,x)=>n+x[1].amount,0),maxCount=Math.max(1,...series.map(x=>x[1].count)),maxBill=Math.max(1,...series.map(x=>x[1].amount));
 return <div className="ca-panel"><h3>Discharge BHT Dashboard — Interactive Analysis</h3><div className="ca-toolbar"><label>Hospital <select value={hospital} onChange={e=>setHospital(e.target.value)}>{hospitals.map(x=><option key={x}>{x}</option>)}</select></label><label>Discharge date <select value={date} onChange={e=>setDate(e.target.value)}>{dates.map(x=><option key={x}>{x}</option>)}</select></label><label>Ward / room <select value={ward} onChange={e=>setWard(e.target.value)}>{wards.map(x=><option key={x}>{x}</option>)}</select></label></div>
 <div className="ca-cards"><article><small>Discharged BHTs</small><strong>{formatNum(total)}</strong></article><article><small>Hospital bill total (LKR)</small><strong>{formatNum(bill)}</strong></article><article><small>Discharge dates</small><strong>{series.length}</strong></article></div>
 <h4>Comprehensive BHT Summary</h4><div className="ca-scroll"><table><thead><tr><th>Date</th><th>Count of BHTs</th><th>Hospital bill (LKR)</th></tr></thead><tbody>{series.map(([d,x])=><tr key={d}><td>{d}</td><td>{formatNum(x.count)}</td><td>{formatNum(x.amount)}</td></tr>)}</tbody></table></div>
 <h4>Date-wise BHT Count Analysis</h4><div className="ca-breakdown-rows">{series.map(([d,x])=><div className="ca-breakdown-row" key={d}><span>{d}</span><div className="ca-breakdown-track"><div style={{width:`${100*x.count/maxCount}%`}}/></div><strong>{formatNum(x.count)}</strong></div>)}</div>
 <h4>Amount-wise BHT Analysis — Hospital Bills (LKR)</h4><div className="ca-breakdown-rows">{series.map(([d,x])=><div className="ca-breakdown-row" key={d}><span>{d}</span><div className="ca-breakdown-track"><div style={{width:`${100*x.amount/maxBill}%`}}/></div><strong>{formatNum(x.amount)}</strong></div>)}</div>
 <small>Hospital bill amount is from the Hos. Bill column; it excludes Doc. Bill. Ward selection uses the Room field because no separate ward column exists in this source. Patient names and BHT numbers are not stored.</small></div>;
}

type OccupancyPreview={metrics:Metric[];rows:number;wards:number;months:number;sheet:string;header:number;missingYear:boolean};
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
function parseOccupancyReport(buffer:ArrayBuffer):OccupancyPreview{
 const wb=XLSX.read(buffer,{type:'array',cellDates:false});
 const norm=(v:unknown)=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
 let data:unknown[][]=[],sheet='',header=-1;
 for(const name of [...wb.SheetNames].sort((a,b)=>Number(/admissions data|occupancy data|detailed/i.test(b))-Number(/admissions data|occupancy data|detailed/i.test(a)))){
  const rows=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:null}) as unknown[][];
  const ix=rows.slice(0,45).findIndex(row=>{const h=row.map(norm);return h.some(x=>x==='WARDNAME'||x==='LOCATION'||x==='FLOOR')&&h.some(x=>x==='ADMISSIONCOUNT'||x==='OCCUPANCYCOUNT'||x==='COUNT')&&h.some(x=>x==='MONTH'||x==='DATE');});
  if(ix>=0){data=rows;sheet=name;header=ix;break;}
 }
 if(header<0)throw Error('Occupancy data columns not found. Expected YEAR, MONTH, LOCATION and COUNT on the Data worksheet (header row 5), or compatible admission data.');
 const h=data[header].map(norm),find=(...x:string[])=>h.findIndex(y=>x.includes(y));
 const ward=find('WARDNAME','LOCATION','FLOOR'),amount=find('ADMISSIONCOUNT','OCCUPANCYCOUNT','COUNT'),month=find('MONTH','DATE'),year=find('YEAR');
 const grouped=new Map<string,number>(),wards=new Set<string>(),months=new Set<string>();let rows=0,missingYear=year<0;
 for(const r of data.slice(header+1)){
  const floor=clean(r[ward]).replace(/\s+/g,' ').trim(),n=safeNumber(r[amount]);const rawMonth=clean(r[month]);
  let m=MONTHS.find(x=>x.toLowerCase()===rawMonth.toLowerCase())||MONTHS.find(x=>x.toLowerCase().slice(0,3)===rawMonth.toLowerCase().slice(0,3));
  const iso=isoDate(r[month]);if(!m&&iso)m=MONTHS[Number(iso.slice(5,7))-1];
  const y=year>=0?clean(r[year]):iso?iso.slice(0,4):'';
  if(!floor||!m||n===null||/total/i.test(floor))continue;
  // Do not fabricate years when the source contains month names only.
  const key=JSON.stringify([y||'Unspecified',m,floor]);grouped.set(key,(grouped.get(key)||0)+n);wards.add(floor);months.add(m);rows++;
 }
 if(!rows)throw Error('Occupancy headers detected, but no valid ward/month admission counts found.');
 const metrics:Metric[]=[...grouped].map(([key,value])=>{const [year,month,floor]=JSON.parse(key) as string[];return {category:'occupancy',metric_name:'Ward monthly admission count',period_date:null,dimension:JSON.stringify({year,month,floor}),value};});
 return {metrics,rows,wards:wards.size,months:months.size,sheet,header:header+1,missingYear};
}
function OccupancyDashboard({metrics}:{metrics:Metric[]}){
 const data=useMemo(()=>metrics.filter(m=>m.metric_name==='Ward monthly admission count'&&m.dimension).flatMap(m=>{try{const v=JSON.parse(m.dimension||'');return [{year:String(v.year),month:String(v.month),floor:String(v.floor),value:Number(m.value)}];}catch{return [];}}),[metrics]);
 const [floor,setFloor]=useState('All floors'),[year,setYear]=useState('All years'),[month,setMonth]=useState('All months');
 const floors=['All floors',...new Set(data.map(x=>x.floor))].sort((a,b)=>a==='All floors'?-1:b==='All floors'?1:a.localeCompare(b));
 const years=['All years',...new Set(data.map(x=>x.year))].sort();
 const filtered=data.filter(x=>(floor==='All floors'||x.floor===floor)&&(year==='All years'||x.year===year));
 const summary=MONTHS.map(m=>{const matches=filtered.filter(x=>x.month===m);const count=matches.reduce((a,b)=>a+b.value,0);const yearsPresent=[...new Set(matches.map(x=>x.year))];const days=yearsPresent.reduce((sum,y)=>sum+(Number.isFinite(Number(y))?new Date(Number(y),MONTHS.indexOf(m)+1,0).getDate():new Date(2025,MONTHS.indexOf(m)+1,0).getDate()),0)||1;return {month:m,count,avg:count/days,present:matches.length>0};}).filter(x=>x.present&&(month==='All months'||x.month===month));
 const total=summary.reduce((a,b)=>a+b.count,0),max=Math.max(1,...summary.map(x=>x.count)),maxAvg=Math.max(1,...summary.map(x=>x.avg));
 const Bar=({value,maxValue}:{value:number;maxValue:number})=><div className="ca-breakdown-track"><div style={{width:`${100*value/maxValue}%`}}/></div>;
 return <div className="ca-panel"><h3>Hospital occupancy — interactive admission dashboard</h3><div className="ca-toolbar"><label>Floor / location <select value={floor} onChange={e=>setFloor(e.target.value)}>{floors.map(x=><option key={x}>{x}</option>)}</select></label><label>Year <select value={year} onChange={e=>setYear(e.target.value)}>{years.map(x=><option key={x}>{x}</option>)}</select></label><label>Month <select value={month} onChange={e=>setMonth(e.target.value)}>{['All months',...MONTHS].map(x=><option key={x}>{x}</option>)}</select></label></div>
 <div className="ca-cards"><article><small>Admissions (selected period)</small><strong>{formatNum(total)}</strong></article><article><small>Months reported</small><strong>{summary.length}</strong></article><article><small>Floors / locations</small><strong>{new Set(filtered.map(x=>x.floor)).size}</strong></article></div>
 <h4>Comprehensive Admission Summary</h4><div className="ca-scroll"><table><thead><tr><th>Month</th><th>Count</th><th>Average daily count*</th></tr></thead><tbody>{summary.map(x=><tr key={x.month}><td>{x.month}</td><td>{formatNum(x.count)}</td><td>{x.avg.toFixed(1)}</td></tr>)}</tbody></table></div>
 <h4>Month-wise Occupancy Analysis</h4><div className="ca-breakdown-rows">{summary.map(x=><div className="ca-breakdown-row" key={x.month}><span>{x.month}</span><Bar value={x.count} maxValue={max}/><strong>{formatNum(x.count)}</strong></div>)}</div>
 <h4>Month-wise Average Occupancy Analysis</h4><div className="ca-breakdown-rows">{summary.map(x=><div className="ca-breakdown-row" key={x.month}><span>{x.month}</span><Bar value={x.avg} maxValue={maxAvg}/><strong>{x.avg.toFixed(1)}</strong></div>)}</div>
 <small>*Average daily count = monthly count / calendar days for the selected year(s), accounting for leap years. This is a count-based indicator, not verified occupied bed-days or bed occupancy percentage. The uploaded occupancy-count report includes YEAR, MONTH, LOCATION and COUNT.</small></div>;
}
type CashierPreview={metrics:Metric[];count:number;total:number;dates:number;cashiers:number;locations:number;invalidRows:number;sourceSheet:string;headerRow:number};
function parseCashierReport(buffer:ArrayBuffer):CashierPreview{
 const wb=XLSX.read(buffer,{type:'array',cellDates:false});
 const norm=(v:unknown)=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
 let rows:unknown[][]=[],sheet='',header=-1;
 for(const name of [...wb.SheetNames].sort((a,b)=>Number(/^data$/i.test(b))-Number(/^data$/i.test(a)))){
  const r=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:null,raw:true}) as unknown[][];
  const ix=r.slice(0,40).findIndex(x=>{const h=x.map(norm);return h.includes('COLLECTION')&&h.includes('CASHIERID')&&h.some(v=>v==='SUMMARYPRINTEDDATE'||v==='DATE'||v==='COLLECTIONDATE');});
  if(ix>=0){rows=r;sheet=name;header=ix;break;}
 }
 if(header<0)throw Error('Cashier data columns not found. Expected CASHIER ID, SUMMARY PRINTED DATE and COLLECTION.');
 const h=rows[header].map(norm),idx=(...names:string[])=>h.findIndex(x=>names.includes(x));
 const c=idx('COLLECTION'),d=idx('SUMMARYPRINTEDDATE','COLLECTIONDATE','DATE'),k=idx('CASHIERID'),l=idx('LOCATION');
 const daily=new Map<string,{value:number;count:number}>(),monthly=new Map<string,{value:number;count:number}>(),cashiers=new Map<string,{value:number;count:number}>(),locations=new Map<string,{value:number;count:number}>();
 const add=(m:Map<string,{value:number;count:number}>,key:string,value:number)=>{const v=m.get(key)||{value:0,count:0};v.value+=value;v.count++;m.set(key,v);};
 let count=0,total=0,invalidRows=0;
 for(const row of rows.slice(header+1)){
  if(!row.some(v=>clean(v)))continue;
  if(row.some(v=>/^(grand total|total)$/i.test(clean(v))))continue;
  const date=isoDate(row[d]),amount=safeNumber(row[c]);
  if(!date||amount===null){invalidRows++;continue;}
  const cashier=clean(row[k])||'Unspecified',location=l>=0?clean(row[l])||'Unspecified':'Unspecified';
  add(daily,date,amount);add(monthly,date.slice(0,7),amount);add(cashiers,cashier,amount);add(locations,location,amount);
  count++;total+=amount;
 }
 if(!count)throw Error('Cashier columns detected but no valid collection rows found.');
 const metrics:Metric[]=[];
 for(const [period_date,v] of daily){metrics.push({category:'cashier',metric_name:'Collection amount',period_date,dimension:null,value:Number(v.value.toFixed(2))});metrics.push({category:'cashier',metric_name:'Collection count',period_date,dimension:null,value:v.count});}
 for(const [prefix,map] of [['Monthly',monthly],['Cashier',cashiers],['Location',locations]] as const){for(const [dimension,v] of map){metrics.push({category:'cashier',metric_name:`${prefix} collection amount`,period_date:null,dimension,value:Number(v.value.toFixed(2))});metrics.push({category:'cashier',metric_name:`${prefix} collection count`,period_date:null,dimension,value:v.count});}}
 return {metrics,count,total,dates:daily.size,cashiers:cashiers.size,locations:locations.size,invalidRows,sourceSheet:sheet,headerRow:header+1};
}
function CashierBreakdowns({metrics}:{metrics:Metric[]}){
 const [measure,setMeasure]=useState<'amount'|'count'>('amount');
 const groups=[{title:'Monthly collections',prefix:'Monthly'},{title:'Cashier-wise collections',prefix:'Cashier'},{title:'Location-wise collections',prefix:'Location'}];
 return <div className="ca-panel"><div className="ca-toolbar"><h3>Cashier collection analysis</h3><label>Measure <select value={measure} onChange={e=>setMeasure(e.target.value as 'amount'|'count')}><option value="amount">Collected value (LKR)</option><option value="count">Collection records</option></select></label></div>
 {groups.map(g=>{const rows=metrics.filter(x=>x.metric_name===`${g.prefix} collection ${measure}`&&x.dimension).map(x=>({label:x.dimension||'Unspecified',value:Number(x.value)})).sort((a,b)=>g.prefix==='Monthly'?a.label.localeCompare(b.label):b.value-a.value);const max=Math.max(1,...rows.map(x=>Math.abs(x.value)));return <div key={g.prefix} className="ca-breakdown"><h4>{g.title}</h4>{rows.length?<div className="ca-breakdown-rows">{rows.map(r=><div className="ca-breakdown-row" key={r.label}><span title={r.label}>{r.label}</span><div className="ca-breakdown-track"><div style={{width:`${Math.max(0,Math.abs(r.value)/max*100)}%`}}/></div><strong>{formatNum(r.value)}</strong></div>)}</div>:<p>No saved collection breakdown available. Reimport this report using V11.</p>}</div>;})}
 <small>Figures are aggregated from the Data worksheet. SUMMARY PRINTED DATE is used as the reporting date; it is not necessarily the actual cash receipt date. No cash variance can be inferred from this workbook alone.</small></div>;
}

type CancellationPreview = {metrics:Metric[]; count:number; total:number; invalidRows:number; dates:number; departments:number; cashiers:number; sourceSheet:string; headerRow:number};
/** Dedicated cancellation parser: transaction rows, not preformatted dashboard summary cells. */
function parseCancellationReport(buffer:ArrayBuffer):CancellationPreview {
 const wb=XLSX.read(buffer,{type:'array',cellDates:false});
 const norm=(v:unknown)=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
 let chosen:unknown[][]|null=null, sourceSheet='',headerIndex=-1;
 const ordered=[...wb.SheetNames].sort((a,b)=>Number(/detailed cancellation data/i.test(b))-Number(/detailed cancellation data/i.test(a)));
 for(const name of ordered){
  const ws=wb.Sheets[name];if(!ws)continue;
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:null,raw:true}) as unknown[][];
  const idx=rows.slice(0,35).findIndex(r=>{
   const h=r.map(norm);
   return h.some(x=>x==='CANCELLEDAMOUNT'||x==='CANCELLEDAMOUNT2'||x==='CANCELLATIONAMOUNT')
    &&h.some(x=>x==='CANCELLEDDATE'||x==='TXNDATE'||x==='CANCELLATIONDATE');
  });
  if(idx>=0){chosen=rows;sourceSheet=name;headerIndex=idx;break;}
 }
 if(!chosen)throw Error('Could not find cancellation transaction columns. Expected CANCELLED AMOUNT2 and CANCELLED DATE in Detailed Cancellation Data.');
 const headers=chosen[headerIndex].map(norm);
 const col=(...names:string[])=>headers.findIndex(h=>names.includes(h));
 const amountCol=col('CANCELLEDAMOUNT2','CANCELLEDAMOUNT','CANCELLATIONAMOUNT');
 const dateCol=col('CANCELLEDDATE','CANCELLATIONDATE','TXNDATE');
 const deptCol=col('DEPARTMENT','DEPT');
 const cashierCol=col('CASHIERID','CANCELLEDUSER');
 const byDay=new Map<string,{amount:number;count:number}>();
 const byDepartment=new Map<string,{amount:number;count:number}>();
 const byCashier=new Map<string,{amount:number;count:number}>();
 const byMonth=new Map<string,{amount:number;count:number}>();
 const accumulate=(map:Map<string,{amount:number;count:number}>,key:string,amount:number)=>{const v=map.get(key)||{amount:0,count:0};v.amount+=amount;v.count++;map.set(key,v);};
 const departments=new Set<string>(),cashiers=new Set<string>();
 let count=0,total=0,invalidRows=0;
 for(const row of chosen.slice(headerIndex+1)){
  if(!row.some(v=>clean(v)))continue;
  if(row.some(v=>/^(grand total|total result)$/i.test(clean(v))))continue;
  const date=isoDate(row[dateCol]),amount=safeNumber(row[amountCol]);
  if(!date||amount===null){invalidRows++;continue;}
  const v=byDay.get(date)||{amount:0,count:0};v.amount+=amount;v.count++;byDay.set(date,v);
  const dept=deptCol>=0?clean(row[deptCol])||'Unspecified':'Unspecified';
  const cashier=cashierCol>=0?clean(row[cashierCol])||'Unspecified':'Unspecified';
  departments.add(dept);cashiers.add(cashier);
  accumulate(byDepartment,dept,amount);accumulate(byCashier,cashier,amount);accumulate(byMonth,date.slice(0,7),amount);
  count++;total+=amount;
 }
 if(!count)throw Error(`Cancellation columns found in ${sourceSheet}, but no valid dated cancellation rows were detected.`);
 const metrics:Metric[]=[];
 for(const [period_date,v] of byDay){
  metrics.push({category:'cancellations',metric_name:'Cancelled amount',period_date,dimension:null,value:Number(v.amount.toFixed(2))});
  metrics.push({category:'cancellations',metric_name:'Cancellation count',period_date,dimension:null,value:v.count});
 }
 for(const [metric_name,map] of [['Department cancelled amount',byDepartment],['Cashier cancelled amount',byCashier],['Monthly cancelled amount',byMonth]] as const){
  for(const [dimension,v] of map){metrics.push({category:'cancellations',metric_name,period_date:null,dimension,value:Number(v.amount.toFixed(2))});}
 }
 for(const [metric_name,map] of [['Department cancellation count',byDepartment],['Cashier cancellation count',byCashier],['Monthly cancellation count',byMonth]] as const){
  for(const [dimension,v] of map){metrics.push({category:'cancellations',metric_name,period_date:null,dimension,value:v.count});}
 }
 return {metrics,count,total,invalidRows,dates:byDay.size,departments:departments.size,cashiers:cashiers.size,sourceSheet,headerRow:headerIndex+1};
}

type DiscountPreview = { metrics:Metric[]; count:number; totalDiscount:number; totalBill:number; hospitalBill:number; duplicateBills:number; invalidRows:number; mismatches:{date:string;field:string;actual:number;reported:number}[]; dates:number };
/** Read the actual discount transaction sheet, not the pre-aggregated pivot tables. */
function parseDiscountReport(buffer:ArrayBuffer):DiscountPreview {
 const wb=XLSX.read(buffer,{type:'array',cellDates:false});
 const sheet=wb.Sheets[wb.SheetNames.find(x=>x.trim().toLowerCase()==='data')||''];
 if(!sheet)throw Error('Discount report must contain a Data worksheet with transaction details.');
 const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,raw:true}) as unknown[][];
 const normalize=(v:unknown)=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
 const headerIndex=rows.findIndex(row=>row.some(v=>normalize(v)==='DISCOUNT')&&row.some(v=>normalize(v)==='TOTALBILL')&&row.some(v=>normalize(v)==='DISDATE'));
 if(headerIndex<0)throw Error('Data sheet is missing DIS. DATE, TOTAL BILL or DISCOUNT headers.');
 const h=rows[headerIndex].map(normalize);
 const col=(name:string)=>h.indexOf(name);
 const dateCol=col('DISDATE'),billCol=col('TOTALBILL'),discCol=col('DISCOUNT'),hospitalCol=col('HOSBILL'),numberCol=col('BILLNO');
 const byDay=new Map<string,{count:number;discount:number;bill:number;hospital:number}>();
 const seen=new Set<string>();let duplicateBills=0,invalidRows=0,count=0,totalDiscount=0,totalBill=0,hospitalBill=0;
 for(const row of rows.slice(headerIndex+1)){
  const date=isoDate(row[dateCol]),disc=safeNumber(row[discCol]),bill=safeNumber(row[billCol]);
  if(!date||disc===null||bill===null){if(row.some(v=>/grand total|total result/i.test(clean(v))))continue;if(row.some(v=>clean(v)))invalidRows++;continue;}
  const hos=hospitalCol>=0?safeNumber(row[hospitalCol]):null;
  if(disc<0||bill<0){invalidRows++;continue;}
  const billNo=numberCol>=0?clean(row[numberCol]):'';
  if(billNo){const key=date+'|'+billNo;if(seen.has(key))duplicateBills++;seen.add(key);}
  const daily=byDay.get(date)||{count:0,discount:0,bill:0,hospital:0};
  daily.count++;daily.discount+=disc;daily.bill+=bill;daily.hospital+=hos||0;byDay.set(date,daily);
  count++;totalDiscount+=disc;totalBill+=bill;hospitalBill+=hos||0;
 }
 if(!count)throw Error('No valid discount transactions were found in the Data worksheet.');
 const metrics:Metric[]=[];
 for(const [period_date,v] of byDay){for(const [metric_name,value] of [['Discount value',v.discount],['Total bill value',v.bill],['Hospital bill value',v.hospital],['Discounted bill count',v.count]] as [string,number][])metrics.push({category:'discounts',metric_name,period_date,dimension:null,value:Number(value.toFixed(2))});}
 // Independently reconcile against each of the three pivot blocks on DASHBOARD.
 const mismatches:DiscountPreview['mismatches']=[];const dashboard=wb.Sheets['DASHBOARD'];
 if(dashboard){const pivot=XLSX.utils.sheet_to_json(dashboard,{header:1,defval:null,raw:true}) as unknown[][];
  const groups:[number,number,keyof {discount:number;bill:number;hospital:number},string][]=[[1,2,'discount','Discount'],[4,5,'bill','Total bill'],[7,8,'hospital','Hospital bill']];
  for(const [dcol,vcol,key,label] of groups){let compared=0;
   for(const row of pivot){const date=isoDate(row[dcol]);const reported=safeNumber(row[vcol]);if(!date||reported===null)continue;
    const actual=byDay.get(date)?.[key];if(actual===undefined)continue;
    compared++;if(Math.abs(actual-reported)>0.05)mismatches.push({date,field:label,actual:Number(actual.toFixed(2)),reported:Number(reported.toFixed(2))});
   }
   if(!compared)mismatches.push({date:'—',field:label+' reconciliation',actual:0,reported:0});
  }
 }
 return {metrics,count,totalDiscount,totalBill,hospitalBill,duplicateBills,invalidRows,mismatches,dates:byDay.size};
}
function CancellationBreakdowns({metrics}:{metrics:Metric[]}){
 const [measure,setMeasure]=useState<'amount'|'count'>('amount');
 const groups=[{title:'Department-wise cancellations',prefix:'Department'},{title:'Cashier-wise cancellations',prefix:'Cashier'},{title:'Monthly cancellations',prefix:'Monthly'}];
 const suffix=measure==='amount'?'cancelled amount':'cancellation count';
 return <div className="ca-panel"><div className="ca-toolbar"><h3>Cancellation analysis</h3><label>Measure <select value={measure} onChange={e=>setMeasure(e.target.value as 'amount'|'count')}><option value="amount">Cancelled value (LKR)</option><option value="count">Cancellation count</option></select></label></div>
 {groups.map(g=>{const rows=metrics.filter(x=>x.metric_name===`${g.prefix} ${suffix}`&&x.dimension).map(x=>({label:x.dimension||'Unspecified',value:Number(x.value)})).sort((a,b)=>g.prefix==='Monthly'?a.label.localeCompare(b.label):b.value-a.value);
 const max=Math.max(1,...rows.map(x=>Math.abs(x.value)));
 return <div key={g.prefix} className="ca-breakdown"><h4>{g.title}</h4>{rows.length?<div className="ca-breakdown-rows">{rows.map(r=><div className="ca-breakdown-row" key={r.label}><span title={r.label}>{r.label}</span><div className="ca-breakdown-track"><div style={{width:`${Math.max(0,Math.abs(r.value)/max*100)}%`}}/></div><strong>{formatNum(r.value)}</strong></div>)}</div>:<p>No saved breakdown available. Import a cancellation workbook using V10 to generate this chart.</p>}</div>;})}
 <small>Charts use aggregated transaction records from the latest saved import; monthly values are based on cancellation date. Values and counts are separate measures.</small></div>;
}
function BarTrend({points}:{points:{label:string;value:number}[]}){
 const max=Math.max(1,...points.map(x=>Math.abs(x.value)));
 return <div className="ca-bars">{points.slice(-18).map((p,i)=><div className="ca-bar-item" key={i} title={`${p.label}: ${formatNum(p.value)}`}><div className="ca-bar" style={{height:`${Math.max(3,Math.abs(p.value)/max*100)}%`}}/><small>{p.label.slice(5)}</small></div>)}</div>;
}
export default function ContinuousAuditMonitoring({supabase,companyId}:{supabase:SupabaseClient;companyId:string|null}){
 const [category,setCategory]=useState<Category>('cancellations');
 const [records,setRecords]=useState<DBMetric[]>([]);
 const [activeImport,setActiveImport]=useState<{id:string;filename:string;imported_at:string}|null>(null);
 const [thresholds,setThresholds]=useState<{id:string;category:string;metric_name:string;threshold:number;operator:string;enabled:boolean}[]>([]);
 const [exceptions,setExceptions]=useState<any[]>([]);
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const [limit,setLimit]=useState('');
 const [preview,setPreview]=useState<{file:File;hash:string;metrics:Metric[];discount?:DiscountPreview;cancellation?:CancellationPreview;cashier?:CashierPreview;occupancy?:OccupancyPreview;discharge?:DischargePreview;pharmacy?:PharmacyPreview}|null>(null);
 const refresh=async()=>{
  if(!companyId)return;
  const [imports,t,e]=await Promise.all([
   supabase.from('ca_imports').select('id,filename,imported_at').eq('category',category).eq('company_id',companyId).order('imported_at',{ascending:false}).limit(1),
   supabase.from('ca_thresholds').select('*').eq('company_id',companyId),
   supabase.from('ca_exceptions').select('id,status,severity,note,metric_id,ca_metrics!inner(category,metric_name,period_date,value)').eq('company_id',companyId).limit(200)
  ]);
  const latest=imports.data?.[0]||null;
  const m=latest?await supabase.from('ca_metrics').select('id,import_id,category,metric_name,period_date,dimension,value').eq('company_id',companyId).eq('import_id',latest.id).order('period_date',{ascending:true}).limit(10000):{data:[],error:null};
  setActiveImport(latest);
  if(imports.error||m.error||t.error||e.error)setMessage(imports.error?.message||m.error?.message||t.error?.message||e.error?.message||'');
  setRecords((m.data||[]) as DBMetric[]);setThresholds(t.data||[]);setExceptions(e.data||[]);
 };
 useEffect(()=>{if(companyId)void refresh();},[category,companyId]);
 const metricNames=Array.from(new Set(records.map(x=>x.metric_name)));
 const [metricName,setMetricName]=useState('');
 useEffect(()=>setMetricName(category==='discounts'&&metricNames.includes('Discount value')?'Discount value':metricNames[0]||''),[category,activeImport?.id]);
 const selected=records.filter(x=>x.metric_name===(metricName||metricNames[0]));
 const total=selected.reduce((s,x)=>s+Number(x.value),0);
 const discountTotal=(name:string)=>records.filter(x=>x.metric_name===name).reduce((sum,x)=>sum+Number(x.value),0);
 const discountValue=discountTotal('Discount value'),billValue=discountTotal('Total bill value'),discountCount=discountTotal('Discounted bill count');
 const trend=useMemo(()=>{
  const byDay=new Map<string,number>();selected.forEach(x=>{const d=x.period_date||x.dimension||'Unknown';byDay.set(d,(byDay.get(d)||0)+Number(x.value));});
  return [...byDay].sort(([a],[b])=>a.localeCompare(b)).map(([label,value])=>({label,value}));
 },[records,metricName,activeImport?.id]);
 const currentThreshold=thresholds.find(t=>t.category===category&&t.metric_name===(metricName||metricNames[0]));
 const isBreach=(value:number,t:{operator:string;threshold:number;enabled:boolean}|undefined)=>!!t?.enabled&&(t.operator==='gt'?value>t.threshold:t.operator==='gte'?value>=t.threshold:t.operator==='lt'?value<t.threshold:value<=t.threshold);
 const flagged=selected.filter(x=>isBreach(Number(x.value),currentThreshold));
 const activeMetricIds=new Set(records.map(r=>r.id));
 const currentMetricExceptions=exceptions.filter(e=>activeMetricIds.has(e.metric_id));
 const currentBreaches=new Set(flagged.map(x=>x.id));
 const staleCases=currentMetricExceptions.filter(e=>e.ca_metrics?.metric_name===metricName&&!currentBreaches.has(e.metric_id)).length;
 useEffect(()=>setLimit(currentThreshold?String(currentThreshold.threshold):''),[companyId,category,metricName,currentThreshold?.id,currentThreshold?.threshold]);
 async function syncExceptions(metricRows:DBMetric[],thresholdRows:typeof thresholds){
  if(!companyId)return 0;
  const byMetric=new Map(thresholdRows.filter(t=>t.category===category&&t.enabled).map(t=>[t.metric_name,t]));
  const rows=metricRows.flatMap(m=>{const t=byMetric.get(m.metric_name);return t&&isBreach(Number(m.value),t)?[{company_id:companyId,metric_id:m.id,threshold_id:t.id,severity:'Review'}]:[];});
  // Ignore duplicate pairs so historical investigation statuses and notes are never overwritten.
  for(let i=0;i<rows.length;i+=150){const {error}=await supabase.from('ca_exceptions').upsert(rows.slice(i,i+150),{onConflict:'metric_id,threshold_id',ignoreDuplicates:true});if(error)throw Error(`Could not synchronize risk alerts: ${error.message}`);}
  return rows.length;
 }
 async function upload(file:File){
  setBusy(true);setMessage('');setPreview(null);
  try{
   if(!companyId)throw Error('Select a company first.');
   if(!/\.xlsx?$/i.test(file.name))throw Error('Select an Excel workbook.');
   if(file.size>20*1024*1024)throw Error('Workbook exceeds 20 MB.');
   const buf=await file.arrayBuffer();
   const fileHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf))).map(x=>x.toString(16).padStart(2,'0')).join('');
   // Import algorithm version is part of the deduplication key. This lets corrected
   // calculation logic reprocess the SAME workbook without modifying its contents,
   // while preserving earlier imports as an audit trail.
   const hash=category==='discounts'?`discount-v3:${fileHash}`:category==='cancellations'?`cancellation-v10:${fileHash}`:category==='cashier'?`cashier-v11:${fileHash}`:category==='occupancy'?`occupancy-v13:${fileHash}`:category==='discharges'?`discharge-v14:${fileHash}`:category==='pharmacy'?`pharmacy-v15:${fileHash}`:fileHash;
   const discount=category==='discounts'?parseDiscountReport(buf):undefined;
   const cancellation=category==='cancellations'?parseCancellationReport(buf):undefined;
   const cashier=category==='cashier'?parseCashierReport(buf):undefined;
   const occupancy=category==='occupancy'?parseOccupancyReport(buf):undefined;
   const discharge=category==='discharges'?parseDischargeReport(buf):undefined;
   const pharmacy=category==='pharmacy'?parsePharmacyReport(buf):undefined;
   const metrics=discount?.metrics||cancellation?.metrics||cashier?.metrics||occupancy?.metrics||discharge?.metrics||pharmacy?.metrics||extractMetrics(buf,category);
   if(!metrics.length)throw Error('No compatible data found. Check the report format.');
   setPreview({file,hash,metrics,discount,cancellation,cashier,occupancy,discharge,pharmacy});
   setMessage('Preview calculated locally. Verify the figures before saving. No data has been uploaded.');
  }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function confirmImport(){
  if(!companyId||!preview)return;
  setBusy(true);setMessage('');
  try{
   const {file,hash,metrics,discount}=preview;
   if(discount&&(discount.mismatches.length||discount.duplicateBills||discount.invalidRows))throw Error('Import blocked: reconciliation or data-quality issues require review. Correct the source report before saving.');
   const {data:imp,error:impErr}=await supabase.from('ca_imports').insert({company_id:companyId,category,filename:file.name,file_hash:hash,row_count:metrics.length}).select('id').single();
   if(impErr){if(impErr.code==='23505'){setPreview(null);await refresh();setMessage('This workbook was already imported with the current calculation version. Existing data was preserved.');return;}throw Error(impErr.message);}
   for(let i=0;i<metrics.length;i+=250){const {error}=await supabase.from('ca_metrics').insert(metrics.slice(i,i+250).map(x=>({...x,company_id:companyId,import_id:imp.id})));if(error)throw Error(`Import partially completed: ${error.message}. Contact administrator.`);}
   const {data:savedRows,error:readError}=await supabase.from('ca_metrics').select('id,import_id,category,metric_name,period_date,dimension,value').eq('import_id',imp.id).eq('company_id',companyId).limit(10000);
   if(readError)throw Error(readError.message);
   const {data:thresholdRows,error:thresholdError}=await supabase.from('ca_thresholds').select('*').eq('company_id',companyId).eq('category',category);
   if(thresholdError)throw Error(thresholdError.message);
   const matched=await syncExceptions((savedRows||[]) as DBMetric[],thresholdRows||[]);
   setPreview(null);await refresh();setMessage(`Saved ${metrics.length} validated metrics. Dashboard refreshed; ${matched} current threshold breach(es) checked and logged without resetting existing investigations.`);
  }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function saveThreshold(){
  if(!companyId||!metricName||!Number.isFinite(Number(limit))||limit===''){setMessage('Enter a valid threshold.');return;}
  setBusy(true);setMessage('');
  try{
   const {error}=await supabase.from('ca_thresholds').upsert({company_id:companyId,category,metric_name:metricName,operator:'gt',threshold:Number(limit),enabled:true},{onConflict:'company_id,category,metric_name'});
   if(error)throw Error(error.message);
   const {data:updated,error:readError}=await supabase.from('ca_thresholds').select('*').eq('company_id',companyId).eq('category',category);
   if(readError)throw Error(readError.message);
   const matched=await syncExceptions(records,updated||[]);
   await refresh();
   setMessage(`Threshold updated. ${matched} current breach(es) identified. New alerts added without changing existing investigation statuses; older cases remain as history.`);
  }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function updateStatus(id:string,status:string){const {error}=await supabase.from('ca_exceptions').update({status,updated_at:new Date().toISOString()}).eq('id',id);setMessage(error?.message||'Exception updated.');await refresh();}
 if(category==='car_park')return <section className="ca-root"><div className="ca-toolbar"><label>Monitoring area <select value={category} onChange={e=>setCategory(e.target.value as Category)}>{CATEGORIES.map(x=><option value={x.id} key={x.id}>{x.label}</option>)}</select></label></div><CarParkDashboards supabase={supabase} companyId={companyId}/></section>;
 return <section className="ca-root"><header><h2>Continuous Audit & Risk Monitoring</h2><p>Hospital operational trends and exception indicators — not staff performance.</p></header>
  <div className="ca-toolbar"><label>Monitoring area <select value={category} onChange={e=>setCategory(e.target.value as Category)}>{CATEGORIES.map(x=><option value={x.id} key={x.id}>{x.label}</option>)}</select></label>
  <label>Upload Excel report <input type="file" accept=".xlsx,.xls" disabled={busy||!companyId} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value='';}}/></label></div>
  {message&&<p className="ca-message" role="status">{message}</p>}
  {preview&&<div className="ca-panel"><h3>Import preview — {preview.file.name}</h3>
   {preview.pharmacy?<p>Detected {preview.pharmacy.records} pharmacy sales rows, LKR {formatNum(preview.pharmacy.total)} across {preview.pharmacy.locations} locations and {preview.pharmacy.dates} dates. Source: {preview.pharmacy.sheet}, header row {preview.pharmacy.header}. Skipped: {preview.pharmacy.skipped}.</p>:preview.discharge?<p>Detected {preview.discharge.count} discharge records, LKR {formatNum(preview.discharge.amount)} hospital bills across {preview.discharge.dates} dates. Source: {preview.discharge.sheet}; header row {preview.discharge.header}; skipped rows: {preview.discharge.skipped}.</p>:preview.occupancy?<p>Detected {preview.occupancy.rows} ward-month records across {preview.occupancy.wards} locations and {preview.occupancy.months} months. Source: {preview.occupancy.sheet}, header row {preview.occupancy.header}. {preview.occupancy.missingYear?"No year column detected; year cannot be inferred from month names.":""}</p>:preview.cashier?<><div className="ca-cards"><article><small>Collection records</small><strong>{formatNum(preview.cashier.count)}</strong></article><article><small>Total collection (LKR)</small><strong>{formatNum(preview.cashier.total)}</strong></article><article><small>Reporting dates</small><strong>{formatNum(preview.cashier.dates)}</strong></article><article><small>Cashiers</small><strong>{formatNum(preview.cashier.cashiers)}</strong></article></div><p>Source: {preview.cashier.sourceSheet}; header row {preview.cashier.headerRow}; skipped rows: {preview.cashier.invalidRows}. Dates reflect summary printing.</p></>:preview.cancellation?<><div className="ca-cards"><article><small>Cancellation transactions</small><strong>{formatNum(preview.cancellation.count)}</strong></article><article><small>Cancelled value (LKR)</small><strong>{formatNum(preview.cancellation.total)}</strong></article><article><small>Reporting days</small><strong>{formatNum(preview.cancellation.dates)}</strong></article><article><small>Departments</small><strong>{formatNum(preview.cancellation.departments)}</strong></article></div><p>Source: {preview.cancellation.sourceSheet}; header row {preview.cancellation.headerRow}. Invalid rows skipped: {preview.cancellation.invalidRows}. No patient-level details will be saved.</p></>:preview.discount?<><div className="ca-cards"><article><small>Discounted transactions</small><strong>{formatNum(preview.discount.count)}</strong></article><article><small>Total discounts (LKR)</small><strong>{formatNum(preview.discount.totalDiscount)}</strong></article><article><small>Total bills (LKR)</small><strong>{formatNum(preview.discount.totalBill)}</strong></article><article><small>Discount / total bills</small><strong>{preview.discount.totalBill?(100*preview.discount.totalDiscount/preview.discount.totalBill).toFixed(2)+'%':'N/A'}</strong></article></div>
    <p>Reporting days: {preview.discount.dates}. Duplicate bill/date combinations: {preview.discount.duplicateBills}. Invalid rows: {preview.discount.invalidRows}. Reconciliation discrepancies: {preview.discount.mismatches.length}.</p>
    {preview.discount.mismatches.length>0&&<div className="ca-scroll"><table><thead><tr><th>Date</th><th>Measure</th><th>Data sheet</th><th>DASHBOARD sheet</th></tr></thead><tbody>{preview.discount.mismatches.slice(0,25).map((x,i)=><tr key={i}><td>{x.date}</td><td>{x.field}</td><td>{formatNum(x.actual)}</td><td>{formatNum(x.reported)}</td></tr>)}</tbody></table></div>}
    <p><small>Ratio uses total bill value as denominator, not hospital bill value. Reconciliation must pass before saving.</small></p></>:<p>{preview.metrics.length} summary values identified. Review the selected category before saving.</p>}
   <div className="ca-toolbar"><button disabled={busy||!!(preview.discount&&(preview.discount.mismatches.length||preview.discount.duplicateBills||preview.discount.invalidRows))} onClick={()=>void confirmImport()}>Confirm and save dashboard data</button><button disabled={busy} onClick={()=>setPreview(null)}>Cancel</button></div>
  </div>}
  {category==='pharmacy'&&preview?.pharmacy&&<PharmacyDashboard metrics={preview.pharmacy.metrics}/>}
  {category==='pharmacy'&&records.length>0&&<PharmacyDashboard metrics={records}/>}
  {category==='discharges'&&preview?.discharge&&<DischargeDashboard metrics={preview.discharge.metrics}/>}
  {category==='discharges'&&records.length>0&&<DischargeDashboard metrics={records}/>}
  {category==='occupancy'&&preview?.occupancy&&<OccupancyDashboard metrics={preview.occupancy.metrics}/>}
  {category==='occupancy'&&records.length>0&&<OccupancyDashboard metrics={records}/>}
  {category==='cashier'&&preview?.cashier&&<CashierBreakdowns metrics={preview.cashier.metrics}/>}
  {category==='cashier'&&records.length>0&&<CashierBreakdowns metrics={records}/>}
  {category==='cancellations'&&preview?.cancellation&&<CancellationBreakdowns metrics={preview.cancellation.metrics}/>}
  {category==='cancellations'&&records.length>0&&<CancellationBreakdowns metrics={records}/>}
  {activeImport&&<p className="ca-message">Current dashboard: latest saved import — {activeImport.filename} ({new Date(activeImport.imported_at).toLocaleString()}). Earlier imports remain in Supabase for audit history and are excluded from these totals.</p>}
  {category==='discounts'&&records.some(x=>x.metric_name==='Discount value')?<div className="ca-cards"><article><small>Discounted transactions</small><strong>{formatNum(discountCount)}</strong></article><article><small>Total discounts (LKR)</small><strong>{formatNum(discountValue)}</strong></article><article><small>Total bills (LKR)</small><strong>{formatNum(billValue)}</strong></article><article><small>Discount / total bills</small><strong>{billValue?(discountValue/billValue*100).toFixed(2)+'%':'N/A'}</strong></article></div>:<div className="ca-cards"><article><small>Imported summary values (latest file)</small><strong>{records.length}</strong></article><article><small>Selected metric total</small><strong>{formatNum(total)}</strong></article><article><small>Threshold exceptions</small><strong>{flagged.length}</strong></article><article><small>Open investigations</small><strong>{exceptions.filter(e=>e.status==='Open'||e.status==='Investigating').length}</strong></article></div>}
  <div className="ca-panel"><div className="ca-toolbar"><label>Metric <select value={metricName||metricNames[0]||''} onChange={e=>setMetricName(e.target.value)}>{metricNames.map(x=><option key={x}>{x}</option>)}</select></label><label>Alert when daily value exceeds <input type="number" placeholder={String(currentThreshold?.threshold??'Set threshold')} value={limit} onChange={e=>setLimit(e.target.value)}/></label><button disabled={busy||!metricName} onClick={()=>void saveThreshold()}>Save threshold</button><span className="ca-alert-count" role="status">{currentThreshold?`${flagged.length} current breach(es) · ${staleCases} historical case(s) no longer breaching`:"Set a threshold to activate automatic alerts"}</span></div><h3>Trend by reporting date</h3>{trend.length?<BarTrend points={trend}/>:<p>No compatible data imported yet.</p>}<small>Alerts are recalculated against the latest import whenever a threshold is saved. New breaches are logged automatically; historical investigation decisions remain unchanged.</small></div>
  <div className="ca-panel"><h3>Exception review queue</h3><div className="ca-scroll"><table><thead><tr><th>Period</th><th>Metric</th><th>Value</th><th>Current rule</th><th>Status</th><th>Action</th></tr></thead><tbody>{exceptions.filter(e=>e.ca_metrics?.category===category).map(e=><tr key={e.id}><td>{e.ca_metrics?.period_date||'—'}</td><td>{e.ca_metrics?.metric_name}</td><td>{formatNum(Number(e.ca_metrics?.value||0))}</td><td>{activeMetricIds.has(e.metric_id)?(isBreach(Number(e.ca_metrics?.value||0),thresholds.find(t=>t.category===category&&t.metric_name===e.ca_metrics?.metric_name))?'Breaching':'No longer breaching'):'Previous import'}</td><td>{e.status}</td><td><select value={e.status} onChange={x=>void updateStatus(e.id,x.target.value)}><option>Open</option><option>Investigating</option><option>Resolved</option><option>Dismissed</option></select></td></tr>)}</tbody></table></div></div>
  <p className="ca-footnote">Scope: validated aggregated daily values from transaction data for discounts, cancellations and cashier collections; other categories use supported summary layouts. A high value is an indicator requiring validation; it is not evidence of fraud. No patient identifiers or raw transaction details are stored.</p>
 </section>;
}
