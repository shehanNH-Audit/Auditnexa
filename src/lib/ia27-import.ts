// Only explicit definition columns are imported. No employee names, actuals, or approved targets.
export type ImportLine={kind:'activity'|'finance'|'register'|'strategic'|'manager'|'kpi'|'compliance'|'implementation'|'dashboard'|'clarification'|'role';ref:string;title:string;basis:string;details:Record<string,string|number|boolean|null>};
type Config={sheet:string;kind:ImportLine['kind'];ref:number;title:number;basis:number|null;columns:Record<string,number>;customRef?:(r:unknown[],i:number)=>string};
const config:Config[]=[
 {sheet:'Activity Master',kind:'activity',ref:1,title:2,basis:10,columns:{frequency:3,schedule_class:4,procedure:5,evidence:6,sop_reference:7,proposed_team:8,priority:9,basis:10}},
 {sheet:'Finance Checklist',kind:'finance',ref:1,title:2,basis:3,columns:{frequency:3,procedure:4,evidence:5}},
 {sheet:'Register Index',kind:'register',ref:1,title:2,basis:null,columns:{custodian:3,workbook_tab:4}},
 {sheet:'Strategic Indicators',kind:'strategic',ref:1,title:3,basis:null,columns:{objective:2,definition:4,source:5,analysis:6,measure_type:7,numerator:8,denominator:9}},
 {sheet:'Manager Duties',kind:'manager',ref:1,title:2,basis:3,columns:{sop_reference:3,frequency:4,priority:5,procedure:6,owner:7}},
 {sheet:'Staff Allocation',kind:'role',ref:1,title:2,basis:5,columns:{scope:4}},
 {sheet:'Individual KPI Plan',kind:'kpi',ref:4,title:5,basis:9,columns:{role_ref:1,designation:2,numerator:6,denominator:7,evidence:8,proposed_target:10,proposed_weight:11,reviewer:14}},
 {sheet:'Compliance',kind:'compliance',ref:1,title:1,basis:3,columns:{proposed_owner:2,sop_reference:3},customRef:(_,i)=>'COM-'+String(i+1).padStart(2,'0')},
 {sheet:'90-Day Tracker',kind:'implementation',ref:1,title:2,basis:null,columns:{proposed_owner:5,deliverable:6}},
 {sheet:'Dashboard Delivery',kind:'dashboard',ref:2,title:2,basis:4,columns:{period:1,frequency:3,basis:4,preparer:5,data_preparation:6,reviewer:7,checks:8,evidence:9},customRef:(_,i)=>'DASH-'+String(i+1).padStart(2,'0')},
 {sheet:'SOP Clarifications',kind:'clarification',ref:1,title:2,basis:3,columns:{conflict:3,proposed_resolution:4,decision_owner:5}}
];
const text=(v:unknown)=>String(v??'').trim();
export function parseIA27(sheets:Record<string,unknown[][]>):ImportLine[]{
 const result:ImportLine[]=[];
 for(const c of config){
  const sheet=sheets[c.sheet];if(!sheet)throw Error('Missing worksheet: '+c.sheet);
  const header=sheet[5];if(!header||!text(header[c.title]))throw Error('Missing expected header: '+c.sheet);
  let idx=0;
  for(const r of sheet.slice(6)){
   const title=text(r[c.title]),raw=text(r[c.ref]);if(!title||!raw)continue;
   const details:ImportLine['details']={source_sheet:c.sheet};
   for(const [key,col] of Object.entries(c.columns)){
    const v=r[col];if(v!==undefined&&v!==null&&v!=='')details[key]=typeof v==='number'||typeof v==='boolean'?v:text(v);
   }
   const basis=c.basis===null?'SOP-derived or proposed; approval required':text(r[c.basis]);
   const ref=c.customRef?c.customRef(r,idx):raw;idx++;
   result.push({kind:c.kind,ref,title,basis,details});
  }
 }
 // Add all sub-measure definitions once, using the first reporting month only.
 const results=sheets['Strategic Results'];
 if(!results)throw Error('Missing Strategic Results worksheet.');
 const first=results.slice(6).filter(r=>text(r[1])==='Jan');
 if(first.length!==43)throw Error('Expected 43 strategic measure definitions.');
 for(const group of result.filter(r=>r.kind==='strategic')){
  const list=first.filter(r=>text(r[2])===group.ref).map((r,i)=>({id:group.ref+'-'+String(i+1).padStart(2,'0'),title:text(r[3]),type:text(r[4]),numerator:text(r[5]),denominator:text(r[6])}));
  if(!list.length)throw Error('Missing measures for '+group.ref);
  group.details.measures=JSON.stringify(list);
 }
 const counts=Object.fromEntries(config.map(c=>[c.kind,result.filter(r=>r.kind===c.kind).length]));
 if(counts.activity!==63||counts.finance!==26||counts.register!==12||counts.strategic!==18||counts.kpi!==62)throw Error('Workbook count mismatch; expected 63 activities, 26 finance procedures, 12 registers, 18 strategic groups and 62 KPIs. Got '+JSON.stringify(counts));
 if(new Set(result.map(r=>r.kind+'|'+r.ref)).size!==result.length)throw Error('Duplicate reference in master data.');
 return result;
}
