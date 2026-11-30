import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

type Step={id:string;audit_id:string;step_no:number;title:string;objective:string;risk:string;control_description:string;control_owner:string;test_procedure:string;criteria:string;status:string};
type Paper={id:string;step_id:string;reference:string;test_result:string;conclusion:string;population_description:string;population_size:number|null;sample_method:string;sample_size:number|null;sample_rationale:string;exception_count:number;status:string;prepared_by:string|null;reviewer_note:string|null};
type Sample={id:string;workpaper_id:string;item_reference:string;test_result:string;exception_note:string};
const blankStep={title:'',objective:'',risk:'',control_description:'',control_owner:'',test_procedure:'',criteria:''};
const blankPaper={reference:'',test_result:'',conclusion:'',population_description:'',population_size:'',sample_method:'Judgmental',sample_size:'',sample_rationale:'',exception_count:'0'};
const label=(s:string)=>s.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const fields=(obj:Record<string,unknown>,set:(x:any)=>void,keys:string[],multiline:string[]=[])=>keys.map(k=><label key={k} className="block text-sm"><span className="mb-1 block font-medium">{label(k)}</span>{multiline.includes(k)?<Textarea value={String(obj[k]??'')} onChange={e=>set((v:any)=>({...v,[k]:e.target.value}))}/>:<Input value={String(obj[k]??'')} onChange={e=>set((v:any)=>({...v,[k]:e.target.value}))}/>}</label>);
export function AuditProgramV51({auditId,companyId,leadProfileId}:{auditId:string;companyId:string;leadProfileId:string|null}){
 const {profile}=useSession();const editable=profile.isAdmin||profile.id===leadProfileId;
 const [steps,setSteps]=useState<Step[]>([]),[papers,setPapers]=useState<Paper[]>([]),[samples,setSamples]=useState<Sample[]>([]);
 const [selected,setSelected]=useState<string>(''),[selectedPaper,setSelectedPaper]=useState<string>('');
 const [stepForm,setStepForm]=useState({...blankStep}),[paperForm,setPaperForm]=useState({...blankPaper});
 const [sampleRef,setSampleRef]=useState(''),[sampleResult,setSampleResult]=useState(''),[sampleException,setSampleException]=useState('');
 const [loading,setLoading]=useState(true),[available,setAvailable]=useState(true),[busy,setBusy]=useState(false);
 const step=steps.find(s=>s.id===selected),paper=papers.find(p=>p.id===selectedPaper);
 const complete=useMemo(()=>steps.filter(s=>s.status==='Reviewed').length,[steps]);
 async function refresh(){
  setLoading(true);
  const s=await supabase.from('v51_program_steps').select('*').eq('audit_id',auditId).order('step_no');
  if(s.error){setAvailable(false);setLoading(false);return;}
  setAvailable(true);const list=(s.data??[]) as Step[];setSteps(list);
  if(list.length){const ids=list.map(x=>x.id);const p=await supabase.from('v51_workpapers').select('*').in('step_id',ids).order('created_at');if(p.error)toast.error(p.error.message);const ps=(p.data??[]) as Paper[];setPapers(ps);
   if(ps.length){const t=await supabase.from('v51_sample_items').select('*').in('workpaper_id',ps.map(x=>x.id));setSamples((t.data??[]) as Sample[]);}else setSamples([]);
  }else {setPapers([]);setSamples([]);}
  setLoading(false);
 }
 useEffect(()=>{void refresh()},[auditId]);
 async function run(action:()=>Promise<{error:any}>){setBusy(true);try{const r=await action();if(r.error)throw r.error;toast.success('Saved successfully');await refresh();}catch(e:any){toast.error(e.message||'Save failed')}finally{setBusy(false)}}
 const relevantPapers=papers.filter(p=>p.step_id===selected);
 async function removeDraftStep(target:Step){
  if(!editable||target.status!=='Not started'){toast.error('Only an unstarted program step can be removed.');return;}
  if(papers.some(p=>p.step_id===target.id)){toast.error('This step has working papers. Remove eligible drafts first; reviewed records must be preserved.');return;}
  if(!window.confirm(`Remove unstarted audit step "${target.title}"? This cannot be undone.`))return;
  setBusy(true);
  try{
   // Review events reference working papers, not program steps.
   // The working-paper guard above protects any linked review history.
   const links=await supabase.from('v52_universe_step_links').select('id').eq('step_id',target.id).limit(1);
   if(links.error)throw links.error;
   if((links.data?.length??0)>0)throw new Error('This step is linked to the audit universe and cannot be removed.');
   const result=await supabase.from('v51_program_steps').delete().eq('id',target.id).eq('audit_id',auditId).eq('status','Not started').select('id');
   if(result.error)throw result.error;
   if(!result.data?.length)throw new Error('No step removed. Check permissions and current status.');
   setSelected('');setSelectedPaper('');toast.success('Unstarted audit step removed');await refresh();
  }catch(e:any){toast.error(e.message||'Removal failed')}finally{setBusy(false)}
 }
 async function removeDraftPaper(target:Paper){
  if(!editable||target.status!=='Draft'){toast.error('Only draft working papers can be removed.');return;}
  if(samples.some(x=>x.workpaper_id===target.id)){toast.error('This paper contains sample tests and cannot be removed.');return;}
  if(!window.confirm(`Remove draft working paper "${target.reference}"? This cannot be undone.`))return;
  setBusy(true);
  try{
   const [evidence,reviews]=await Promise.all([
    supabase.from('v51_evidence').select('id').eq('workpaper_id',target.id).limit(1),
    supabase.from('v51_review_events').select('id').eq('workpaper_id',target.id).limit(1)
   ]);
   if(evidence.error||reviews.error)throw evidence.error||reviews.error;
   if((evidence.data?.length??0)||(reviews.data?.length??0))throw new Error('This working paper has evidence or review history and cannot be removed.');
   const result=await supabase.from('v51_workpapers').delete().eq('id',target.id).eq('step_id',target.step_id).eq('status','Draft').select('id');
   if(result.error)throw result.error;
   if(!result.data?.length)throw new Error('No working paper removed. Check permissions and current status.');
   setSelectedPaper('');toast.success('Draft working paper removed');await refresh();
  }catch(e:any){toast.error(e.message||'Removal failed')}finally{setBusy(false)}
 }
 return <section className="data-panel mt-5 space-y-5 p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">V51 · Audit Program & Working Papers</h2><p className="text-sm text-muted-foreground">Risk and control matrix · sampling · workpaper review</p></div><span className="rounded bg-muted px-3 py-2 text-sm">{complete}/{steps.length} reviewed</span></div>
  {loading?<p>Loading audit program…</p>:!available?<div className="rounded border border-amber-500 p-4 text-sm">V51 is awaiting its approved Supabase migration. Existing audit records and dashboards remain available. Do not apply the migration until authorized.</div>:<>
  <div className="h-2 overflow-hidden rounded bg-muted"><div className="h-full bg-teal-600" style={{width:`${steps.length?100*complete/steps.length:0}%`}}/></div>
  <div className="grid gap-4 lg:grid-cols-2"><div className="space-y-2"><h3 className="font-semibold">Audit program / Risk & Control Matrix</h3>{steps.map(s=><button type="button" key={s.id} onClick={()=>{setSelected(s.id);setSelectedPaper('')}} className={`block w-full rounded border p-3 text-left text-sm ${selected===s.id?'border-teal-600 bg-muted':''}`}><span className="font-semibold">{s.step_no}. {s.title}</span><span className="ml-2 text-muted-foreground">{s.status}</span><div className="mt-1 text-xs">Risk: {s.risk||'Not documented'} · Control: {s.control_description||'Not documented'}</div></button>)}{editable&&steps.filter(s=>s.status==='Not started').map(s=><div key={`remove-${s.id}`} className="flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"><span className="truncate">{s.step_no}. {s.title}</span><Button type="button" variant="destructive" size="sm" disabled={busy} onClick={()=>void removeDraftStep(s)}>Remove</Button></div>)}{!steps.length&&<p className="text-sm text-muted-foreground">No program steps have been entered.</p>}</div>
  <div className="space-y-3"><h3 className="font-semibold">New program step</h3>{editable?<>{fields(stepForm,setStepForm,Object.keys(blankStep),['objective','risk','control_description','test_procedure','criteria'])}<Button disabled={busy||!stepForm.title.trim()} onClick={()=>run(async()=>await supabase.from('v51_program_steps').insert({...stepForm,audit_id:auditId,step_no:steps.length?Math.max(...steps.map(x=>x.step_no))+1:1}))}>Add audit step</Button></>:<p className="text-sm">Only the engagement lead or administrator can prepare program steps.</p>}</div></div>
  {step&&<div className="rounded border p-4 space-y-3"><h3 className="font-semibold">Step {step.step_no}: {step.title}</h3><p className="text-sm"><b>Objective:</b> {step.objective||'—'} · <b>Risk:</b> {step.risk||'—'} · <b>Control:</b> {step.control_description||'—'}</p><p className="whitespace-pre-wrap text-sm"><b>Procedure:</b> {step.test_procedure||'—'}</p><p className="text-sm"><b>Criteria:</b> {step.criteria||'—'}</p><div className="grid gap-4 lg:grid-cols-2"><div><h4 className="font-medium">Electronic working papers</h4>{relevantPapers.map(p=><button key={p.id} type="button" onClick={()=>setSelectedPaper(p.id)} className={`mt-2 block w-full rounded border p-3 text-left text-sm ${selectedPaper===p.id?'border-teal-600 bg-muted':''}`}>{p.reference} · {p.status} · {p.exception_count} exceptions</button>)}{editable&&relevantPapers.filter(p=>p.status==='Draft').map(p=><div key={`remove-${p.id}`} className="flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"><span className="truncate">{p.reference} · Draft</span><Button type="button" variant="destructive" size="sm" disabled={busy} onClick={()=>void removeDraftPaper(p)}>Remove</Button></div>)}</div><div className="space-y-2"><h4 className="font-medium">Create working paper</h4>{editable?<>{fields(paperForm,setPaperForm,Object.keys(blankPaper),['test_result','conclusion','sample_rationale'])}<Button disabled={busy||!paperForm.reference.trim()} onClick={()=>run(async()=>await supabase.from('v51_workpapers').insert({...paperForm,step_id:step.id,population_size:paperForm.population_size===''?null:Number(paperForm.population_size),sample_size:paperForm.sample_size===''?null:Number(paperForm.sample_size),exception_count:Number(paperForm.exception_count)||0,prepared_by:profile.id}))}>Save working paper</Button></>:<p className="text-sm">Read-only access</p>}</div></div></div>}
  {paper&&<div className="space-y-3 rounded border p-4"><div className="flex flex-wrap justify-between"><h3 className="font-semibold">Working paper {paper.reference}</h3><span className="text-sm">{paper.status}</span></div><p className="text-sm"><b>Population:</b> {paper.population_description} ({paper.population_size??'not stated'}) · <b>Sample:</b> {paper.sample_size??'not stated'} ({paper.sample_method})</p><p className="whitespace-pre-wrap text-sm"><b>Testing:</b> {paper.test_result||'—'}</p><p className="whitespace-pre-wrap text-sm"><b>Conclusion:</b> {paper.conclusion||'—'}</p><p className="text-sm"><b>Reviewer note:</b> {paper.reviewer_note||'—'}</p><div className="flex flex-wrap gap-2">{editable&&paper.prepared_by===profile.id&&['Draft','Changes requested'].includes(paper.status)&&<Button disabled={busy} onClick={()=>run(async()=>await supabase.from('v51_workpapers').update({status:'Submitted'}).eq('id',paper.id))}>Submit for independent review</Button>}{profile.isAdmin&&paper.prepared_by!==profile.id&&paper.status==='Submitted'&&<><Button disabled={busy} onClick={()=>run(async()=>await supabase.from('v51_workpapers').update({status:'Approved'}).eq('id',paper.id))}>Approve paper</Button><Button variant="outline" disabled={busy} onClick={()=>run(async()=>await supabase.from('v51_workpapers').update({status:'Changes requested',reviewer_note:'Changes requested by reviewer; follow up with the preparer.'}).eq('id',paper.id))}>Request changes</Button></>}</div>
   <h4 className="font-medium">Sample register</h4>{samples.filter(x=>x.workpaper_id===paper.id).map(x=><div key={x.id} className="rounded border p-2 text-sm">{x.item_reference}: {x.test_result}{x.exception_note?' · Exception: '+x.exception_note:''}</div>)}{editable&&paper.status!=='Approved'&&<div className="grid gap-2 md:grid-cols-3"><Input placeholder="Transaction / sample reference" value={sampleRef} onChange={e=>setSampleRef(e.target.value)}/><Input placeholder="Test result" value={sampleResult} onChange={e=>setSampleResult(e.target.value)}/><Input placeholder="Exception note" value={sampleException} onChange={e=>setSampleException(e.target.value)}/><Button disabled={busy||!sampleRef.trim()} onClick={()=>run(async()=>{const result=await supabase.from('v51_sample_items').insert({workpaper_id:paper.id,item_reference:sampleRef,test_result:sampleResult,exception_note:sampleException});if(!result.error){setSampleRef('');setSampleResult('');setSampleException('')}return result})}>Add sample</Button></div>}
   <p className="text-xs text-muted-foreground">Evidence attachments: existing secure engagement document workflow remains available under Working papers. V51 evidence-to-test linkage requires the approved storage policy integration.</p>
  </div>}
  </>}
 </section>
}
