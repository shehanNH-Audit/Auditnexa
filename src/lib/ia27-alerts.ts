export type Alert={id:string;kind:'Overdue'|'Due soon'|'Awaiting review'|'Rework'|'Critical observation'|'Compliance';priority:'P1'|'P2'|'P3'|'P4';title:string;detail:string;subjectId:string};
type AlertTask={id:string;catalog_id:string;assigned_to:string;status:string;due_at:string;priority?:string};
type AlertEntry={id:string;catalog_id:string;owner_id:string;status:string;payload:Record<string,unknown>;record_key:string};
type Def={id:string;kind:string;ref:string;title:string};
const DAY=86400000;
const priority=(p?:string):Alert['priority']=>p==='P1'||p==='P2'||p==='P3'||p==='P4'?p:'P2';
const sort=(list:Alert[])=>list.sort((a,b)=>a.priority.localeCompare(b.priority)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
export function workAlerts(tasks:AlertTask[],catalog:Def[],actorId:string,canReviewOwner:(id:string)=>boolean,now:number):Alert[]{
 const alerts:Alert[]=[];
 for(const t of tasks){
  if(t.assigned_to!==actorId&&!canReviewOwner(t.assigned_to))continue;
  if(['Verified','N/A approved','Withdrawn'].includes(t.status))continue;
  const c=catalog.find(x=>x.id===t.catalog_id),title=c?c.ref+' · '+c.title:'Assigned work';
  const push=(kind:Alert['kind'],detail:string,p:Alert['priority']=priority(t.priority))=>alerts.push({id:t.id+':'+kind,kind,priority:p,title,detail,subjectId:t.id});
  if(t.status==='Submitted'||t.status==='N/A requested'){if(t.assigned_to!==actorId&&canReviewOwner(t.assigned_to))push('Awaiting review','Independent review is required.');continue;}
  if(t.status==='Rework')push('Rework','Returned for correction.');
  const due=Date.parse(t.due_at);
  if(Number.isFinite(due)&&due<now)push('Overdue','Approved deadline '+t.due_at.slice(0,10),priority(t.priority));
  else if(Number.isFinite(due)&&due<=now+7*DAY)push('Due soon','Approved deadline '+t.due_at.slice(0,10));
 }
 return sort(alerts);
}
export function registerAlerts(entries:AlertEntry[],catalog:Def[],actorId:string,canReviewOwner:(id:string)=>boolean,asOf:string):Alert[]{
 const alerts:Alert[]=[];
 for(const e of entries){
  if(e.owner_id!==actorId&&!canReviewOwner(e.owner_id))continue;
  const c=catalog.find(x=>x.id===e.catalog_id);if(!c)continue;
  const p=e.payload,title=c.ref+' · '+c.title+' · '+e.record_key;
  const push=(kind:Alert['kind'],detail:string,priority:Alert['priority'])=>alerts.push({id:e.id+':'+kind,kind,priority,title,detail,subjectId:e.id});
  if(e.status==='Submitted'&&e.owner_id!==actorId&&canReviewOwner(e.owner_id))push('Awaiting review','Structured record requires independent review.','P2');
  if(e.status==='Rework')push('Rework','Structured record returned for correction.','P2');
  if(c.ref==='IA-R09'&&!(e.status==='Verified'&&p.closure==='Yes')){
   if(['Critical','High'].includes(String(p.risk)))push('Critical observation','Critical/high observation remains open.','P1');
   if(p.due&&String(p.due)<asOf)push('Overdue','Agreed action deadline '+p.due,'P1');
  }
  if(c.kind==='compliance'&&p.applicable==='Yes'&&p.due&&!(e.status==='Verified'&&p.completed)){
   const due=String(p.due),days=(Date.parse(due)-Date.parse(asOf))/DAY;
   if(days<=7)push('Compliance',(days<0?'Overdue: ':'Due: ')+due,days<0?'P1':'P2');
  }
 }
 return sort(alerts);
}
