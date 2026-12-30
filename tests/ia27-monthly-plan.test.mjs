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
