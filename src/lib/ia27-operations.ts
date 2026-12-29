// Shared, pure validation and calculations. No approved targets or actual figures are seeded.
export type FieldDef={key:string;label:string;type:'text'|'date'|'number'|'choice';required?:boolean;options?:string[];min?:number};
const f=(key:string,label:string,type:FieldDef['type']='text',required=true,options?:string[],min?:number):FieldDef=>({key,label,type,required,options,min});
const money=(key:string,label:string,required=false)=>f(key,label,'number',required,undefined,0);
const choice=(key:string,label:string,options:string[],required=true)=>f(key,label,'choice',required,options);
const date=(key:string,label:string,required=true)=>f(key,label,'date',required);
export const registerFields:Record<string,FieldDef[]>={
 'IA-R01':[f('location','Location / unit'),f('population','Verification / population'),f('result','Result'),f('exception','Exception reference','text',false)],
 'IA-R02':[choice('stage','Duty stage',['Day','Night','Emergency']),f('outgoing','Outgoing officer reference'),f('incoming','Incoming officer reference'),f('completed','Completed work'),f('pending','Pending items / discrepancies','text',false),f('followup','Follow-up owner','text',false),f('escalation','Urgent escalation reference','text',false),f('outgoing_sign','Outgoing sign-off reference'),f('incoming_sign','Incoming sign-off reference')],
 'IA-R03':[...['cash','drugs','doctor_payment','bht','handover','report'].map(k=>choice(k,k.replaceAll('_',' '),['Completed','Exception noted','N/A requested'])),f('incidents','Incidents / pending items','text',false),f('handover_ref','Handover reference')],
 'IA-R04':[f('location','Location'),f('cashier','Cashier reference'),money('expected','Expected cash (LKR)',true),money('counted','Counted cash (LKR)',true),f('acknowledgement','Cashier acknowledgement'),f('exception','Exception reference','text',false)],
 'IA-R05':[f('location','Location'),f('item','Item code / description'),money('system_qty','System quantity',true),money('actual_qty','Actual quantity',true),money('unit_cost','Unit cost (LKR)'),f('batch','Batch / expiry','text',false),f('exception','Exception reference','text',false)],
 'IA-R06':[f('location','Location'),f('item','Item / quantity'),choice('returnable','Returnable',['Yes','No']),date('due_return','Due return',false),date('returned','Returned date',false)],
 'IA-R07':[f('transaction','Sample / period reference'),choice('result','Verification result',['No exception','Exception noted','N/A requested']),f('exception','Exception reference','text',false)],
 'IA-R08':[f('transaction','Transaction reference'),money('amount','Amount (LKR)'),f('discrepancy','Discrepancy','text',false),choice('result','Result',['No exception','Exception noted','N/A requested']),f('process_action','Process owner action','text',false)],
 'IA-R09':[f('requirement','Requirement'),f('observation','Observation'),f('cause','Root cause','text',false),money('impact','Impact (LKR)'),f('operational_impact','Operational impact','text',false),choice('risk','Risk',['Critical','High','Medium','Low']),f('recommendation','Recommendation'),f('response','Management response','text',false),f('owner','Process owner'),date('due','Agreed due date',false),date('escalated','Escalation date',false),date('written','Written report date',false),f('action','Action implemented','text',false),choice('closure','Closure requested',['Open','Yes']),f('closure_evidence','Closure evidence','text',false)],
 'IA-R10':[f('coverage','Verification coverage / exceptions'),f('finance','Finance exceptions','text',false),f('cash_stock','Stock and cash results','text',false),f('observations','Open observations','text',false),f('revenue','Revenue assurance','text',false),f('strategic','Strategic insights','text',false),f('constraints','Coverage constraints','text',false),date('submitted','Submitted to HIA',false)],
 'IA-R11':[f('roster_ref','Existing roster / approved cover reference'),f('leave','Leave / coverage notes','text',false),f('backup','Emergency back-up','text',false),f('manager_approval','Manager approval reference'),f('hia_approval','HIA approval / notes','text',false)],
 'IA-R12':[f('unit','Unit'),f('cause','Root cause / description'),money('leakage','Confirmed leakage (LKR)'),money('billing','Corrected billing (LKR)'),money('recovery','Actual cash recovered (LKR)'),money('prevented','Prevented leakage (LKR)'),money('savings','Actual savings (LKR)'),money('prospective','Prospective opportunity (LKR)'),choice('finance_confirmed','Finance confirmed',['Yes','No']),f('finance_evidence','Finance confirmation reference','text',false),date('confirmed_date','Finance confirmation date',false),f('owner','Process owner'),f('action','Action / status','text',false)]
};
export type MeasureDef={id:string;title:string;type:string;numerator:string;denominator:string};
export function measures(details:Record<string,unknown>):MeasureDef[]{try{const v=JSON.parse(String(details.measures??'[]'));return Array.isArray(v)?v.filter((m:MeasureDef)=>typeof m.id==='string'&&typeof m.title==='string'&&['Rate','Amount','Count','Days','Value','Score','Number','Text','Time'].includes(m.type)):[]}catch{return []}}
export function fieldsFor(kind:string,ref:string,measure?:MeasureDef):FieldDef[]{
 if(kind==='register')return registerFields[ref]??[];
 if(kind==='finance')return registerFields['IA-R07'];
 if(kind==='strategic'&&measure)return [f('numerator',measure.numerator||'Value','number',true),...(measure.type==='Rate'?[money('denominator',measure.denominator||'Denominator',true)]:[]),f('approved_target','Confirmed target (optional; rate as decimal)','number',false),f('target_reference','Target approval reference','text',false),f('interpretation','Interpretation / root cause','text',false),f('owner','Process owner','text',false),f('action','Management action','text',false)];
 if(kind==='compliance')return [f('entity','Entity / licence'),choice('applicable','Applicable',['Yes','No']),date('due','Approved deadline',false),date('completed','Completion date',false),f('licence','Licence / submission reference','text',false),f('action','Exposure / action','text',false)];
 if(kind==='implementation')return [date('start','Approved start',false),date('due','Approved finish',false),f('deliverable','Deliverable / implementation evidence'),date('completed','Completed date',false)];
 if(kind==='clarification')return [f('decision','Decision / approved interpretation'),date('resolved','Resolved date',false)];
 return [];
}
export type Payload=Record<string,string|number>;
export function dateValid(v:string){return /^2027-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v}
export function validatePayload(fields:FieldDef[],input:Record<string,unknown>,complete:boolean):Payload{
 if(!fields.length)throw Error('No structured form for this reference.');
 const out:Payload={};
 for(const d of fields){const v=input[d.key];if(v===undefined||v===null||v===''){if(complete&&d.required)throw Error(d.label+' is required.');continue;}
 if(d.type==='number'){if(typeof v!=='number'||!Number.isFinite(v)||(d.min!==undefined&&v<d.min))throw Error('Invalid '+d.label);out[d.key]=v;}
 else{if(typeof v!=='string'||v.trim().length>4000||(d.type==='date'&&!dateValid(v))||(d.type==='choice'&&!d.options?.includes(v)))throw Error('Invalid '+d.label);if(complete&&d.required&&!v.trim())throw Error(d.label+' is required.');out[d.key]=v.trim();}
 }
 if(complete){
  if(out.returnable==='Yes'&&!out.due_return)throw Error('Returnable item requires due return date.');
  if(out.closure==='Yes'&&(!out.closure_evidence||!out.action))throw Error('Closure requires action and evidence.');
  if(out.finance_confirmed==='Yes'&&(!out.finance_evidence||!out.confirmed_date))throw Error('Finance confirmation requires evidence and date.');
  if(out.applicable==='Yes'&&!out.due)throw Error('Applicable obligation requires an approved deadline.');
  if(fields.some(d=>d.key==='denominator')&&(Number(out.numerator)<0||Number(out.denominator)<0||Number(out.numerator)>Number(out.denominator)))throw Error('Rate must have 0 ≤ numerator ≤ denominator.');
  if(out.approved_target!==undefined&&!out.target_reference)throw Error('A target requires an approval reference.');
  if(fields.some(d=>d.key==='denominator')&&out.approved_target!==undefined&&(Number(out.approved_target)<0||Number(out.approved_target)>1))throw Error('Rate target must be between 0 and 1.');
  if(out.start&&out.due&&out.start>out.due)throw Error('Finish cannot precede start.');
 }
 return out;
}
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
export function calculated(ref:string,p:Payload,status:string,asOf:string){
 const v=(k:string)=>n(p[k]), diff=(a:string,b:string)=>v(a)===null||v(b)===null?null:v(a)!-v(b)!;
 if(ref==='IA-R04')return {'Cash difference (LKR)':diff('counted','expected')};
 if(ref==='IA-R05'){const q=diff('actual_qty','system_qty');return {'Variance qty':q,'Variance value (LKR)':q===null||v('unit_cost')===null?null:q*v('unit_cost')!}}
 if(ref==='IA-R06')return {Return:p.returnable==='No'?'Not returnable':p.returned?'Returned':p.due_return&&String(p.due_return)<asOf?'Overdue':'Open'};
 if(ref==='IA-R09')return {Closure:status==='Verified'&&p.closure==='Yes'?'Verified closed':p.due&&String(p.due)<asOf?'Overdue / open':'Open'};
 if(ref==='IA-R12')return {'Outstanding recovery (LKR)':status==='Verified'&&p.finance_confirmed==='Yes'&&v('leakage')!==null&&v('recovery')!==null?Math.max(0,v('leakage')!-v('recovery')!):null};
 return {};
}
export function measureActual(type:string,p:Payload){const a=n(p.numerator),b=n(p.denominator);return a===null?null:type==='Rate'?b===null||b===0?null:a/b:a}
export type Cadence='Daily'|'Weekly'|'Monthly'|'Quarterly'|'Half-yearly'|'Annual';
export function scheduleDates(start:string,end:string,cadence:Cadence,days:number[],time:string,excluded:string[]){
 if(!dateValid(start)||!dateValid(end)||start>end||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Enter valid approved 2027 dates and deadline time.');
 if(excluded.some(d=>!dateValid(d)))throw Error('Invalid excluded date.');
 const a=new Date(start+'T12:00:00Z'),b=new Date(end+'T12:00:00Z');const out:string[]=[];
 if(cadence==='Daily'||cadence==='Weekly'){if(!days.length||(cadence==='Weekly'&&new Set(days).size!==1))throw Error('Choose approved weekdays (one for Weekly).');for(let d=new Date(a);d<=b;d.setUTCDate(d.getUTCDate()+1)){const day=d.toISOString().slice(0,10);if(days.includes(d.getUTCDay())&&!excluded.includes(day))out.push(day+'T'+time+':00+05:30');}}
 else{const step={Monthly:1,Quarterly:3,'Half-yearly':6,Annual:12}[cadence];const target=a.getUTCDate();for(let m=a.getUTCMonth();m<=b.getUTCMonth();m+=step){const last=new Date(Date.UTC(2027,m+1,0)).getUTCDate();const day=new Date(Date.UTC(2027,m,Math.min(target,last))).toISOString().slice(0,10);if(day<=end&&!excluded.includes(day))out.push(day+'T'+time+':00+05:30');}}
 return out;
}
