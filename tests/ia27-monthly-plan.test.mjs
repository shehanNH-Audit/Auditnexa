import test from 'node:test';
import assert from 'node:assert/strict';
import {monthlyPlan,monthlyPlanTables} from '../src/lib/ia27-monthly-plan.ts';
const person=(id,name)=>({id,full_name:name,job_title:'Officer'});
const task={id:'t',assigned_to:'p',catalog_id:'c',period_key:'2027-01',due_at:'2027-01-31T01:30:00Z',source:'v53',roster_id:'r',shift_date:'2027-01-30',status:'Submitted',priority:'P2',evidence:'private evidence',result:'private result',review_note:'private review'};
const base={period:'2027-01',people:[person('p','Alex'),person('q','Blair'),person('z','Casey')],catalog:[{id:'c',ref:'R01',title:'SOP activity'}],activities:[{id:'a',title:'Daily check'}],links:[{activity_id:'a',catalog_id:'c',priority:'P2'}],rosters:[{id:'r',activity_id:'a',staff_id:'p',shift_start:'19:00:00',shift_end:'07:00:00',dates:['2027-01-30','2027-01-31','2027-02-01']}],tasks:[task,{...task,id:'planned',assigned_to:'q',source:'planned',roster_id:null,shift_date:null,due_at:'2027-01-12T04:30:00Z',status:'Assigned'}]};
test('linked duty counted once with current status, unlinked duty shown with overnight next-month deadline',()=>{
 const p=monthlyPlan(base);assert.equal(p.rows.length,3);
 assert.deepEqual(p.rows.map(r=>[r.date,r.deadline,r.status]),[['2027-01-30','2027-01-31 07:00','Submitted'],['2027-01-31','2027-02-01 07:00','Not linked – check Daily Duty Management'],['2027-01-12','2027-01-12 10:00','Assigned']]);
 assert.deepEqual(p.summary.map(s=>[s.total,s.unlinked]),[[2,1],[1,0],[0,0]]);
});
test('employee export contains no other staff',()=>{const p=monthlyPlan({...base,employeeId:'q'});assert.equal(p.rows.length,1);assert.equal(p.summary.length,1);assert.equal(p.rows[0].employee,'Blair')});
test('withdrawn and wrong-period planned work and unknown staff excluded',()=>{const p=monthlyPlan({...base,tasks:[...base.tasks,{...task,id:'x',source:'planned',roster_id:null,status:'Withdrawn'},{...task,id:'y',source:'planned',roster_id:null,period_key:'2027-02'},{...task,id:'z',assigned_to:'outside',source:'planned',roster_id:null}]});assert.equal(p.rows.length,3)});
test('unapproved mapping stays blank and unlinked',()=>{const p=monthlyPlan({...base,links:[],tasks:[]});assert.equal(p.rows[0].reference,'');assert.equal(p.rows[0].priority,'');assert.equal(p.rows[0].link,'Mapping pending')});
test('shareable tables omit evidence, results, private notes and KPI values; blank staff feedback',()=>{const p=monthlyPlanTables(monthlyPlan(base),'Example','2027-01');assert.equal(p.detail[5].length,15);assert.deepEqual(p.detail[6].slice(-4),['','','','']);assert.doesNotMatch(JSON.stringify(p),/private evidence|private result|private review/);assert.equal(p.summary[8][4],0)});

const audit=(id,extra={})=>({id,company_id:'A',year:2027,quarter:1,code:'AUD-'+id,title:'Annual engagement '+id,priority:'High',lead_profile_id:'p',planned_start:'2027-01-10',target_date:'2027-02-15',stage:'Planning',...extra});
const annual={companyId:'A',audits:[audit('a'),audit('b',{company_id:'B'}),audit('c',{planned_start:null,target_date:null,lead_profile_id:'q'}),audit('d',{planned_start:'2027-02-01',target_date:'2027-02-10'}),audit('e',{lead_profile_id:null}),audit('f',{planned_start:'2026-12-01',target_date:'2026-12-31'})],supports:[{audit_id:'a',profile_id:'p'},{audit_id:'a',profile_id:'q'},{audit_id:'a',profile_id:'q'},{audit_id:'a',profile_id:'w'}],profiles:[person('w','Dana')],tasks:[{id:'x',audit_id:'a',title:'Fieldwork',assignee_profile_id:'q',status:'Pending',due_date:'2027-01-21'},{id:'y',audit_id:'b',title:'Other company',assignee_profile_id:'q',status:'Pending',due_date:'2027-01-21'},{id:'z',audit_id:'a',title:'No due',assignee_profile_id:'q',status:'Pending',due_date:null},{id:'next',audit_id:'a',title:'Next month',assignee_profile_id:'p',status:'Pending',due_date:'2027-02-01'},{id:'no-owner',audit_id:'a',title:'Unassigned',assignee_profile_id:null,status:'Pending',due_date:'2027-01-24'}]};
test('annual plan joins routine work, cross-month engagements, lead/support and tasks, without duplicating team roles',()=>{
 const p=monthlyPlan({...base,annual});
 assert.equal(p.rows.length,7);
 assert.equal(p.rows.filter(r=>r.type==='Annual audit engagement').length,3);
 assert.equal(p.rows.filter(r=>r.type==='Annual audit task').length,1);
 assert.equal(p.rows.find(r=>r.type==='Annual audit engagement'&&r.employee==='Alex').link,'Lead auditor');
 assert.equal(p.rows.find(r=>r.type==='Annual audit engagement'&&r.employee==='Blair').link,'Supporting auditor');
 assert.equal(p.rows.find(r=>r.employee==='Dana').deadline,'2027-02-15');
 assert.equal(p.summary.reduce((sum,s)=>sum+s.total,0),7);
 assert.equal(p.summary.find(s=>s.employee==='Blair').annualTasks,1);
 assert.equal(p.rows.some(r=>['AUD-b','AUD-c','AUD-d','AUD-e','AUD-f'].includes(r.reference)),false);
});
test('unconfirmed quarter dates, unassigned work, and undated subtasks are flagged separately',()=>{
 const p=monthlyPlan({...base,annual});
 assert.equal(p.timingIssues.length,4);
 assert.ok(p.timingIssues.some(r=>r.reference==='AUD-c'&&r.reason.includes('not confirmed')));
 assert.ok(p.timingIssues.some(r=>r.activity==='No due'&&r.deadline===''));
 assert.ok(p.timingIssues.some(r=>r.activity==='Unassigned'&&r.employee==='Unassigned'));
 const tables=monthlyPlanTables(p,'Company A','2027-01');assert.equal(tables.timing.length,10);assert.equal(tables.summary[5].length,8);
});
test('annual individual export does not expose other employees or their unresolved assignments',()=>{
 const p=monthlyPlan({...base,annual,employeeId:'q'});
 assert.deepEqual(p.rows.map(r=>r.employee),['Blair','Blair','Blair']);
 assert.ok(p.timingIssues.every(r=>r.employee==='Blair'));assert.equal(p.timingIssues.length,2);
});
test('annual task due in month is included even when engagement dates are outside month',()=>{
 const p=monthlyPlan({...base,annual:{...annual,tasks:[{id:'due',audit_id:'d',title:'Prepare programme',assignee_profile_id:'p',status:'Pending',due_date:'2027-01-31'}]}});
 assert.ok(p.rows.some(r=>r.reference==='AUD-d'&&r.type==='Annual audit task'));assert.ok(!p.rows.some(r=>r.reference==='AUD-d'&&r.type==='Annual audit engagement'));
});
