
type KpiDutyInput = {roster:{id:string;staff_id:string;shift_start:string;shift_end:string;active:boolean};date:string;record?:{status:string;submitted_at:string|null;evidence_reference:string;details:Record<string,string|number|boolean|null>}};
type DutyKpiRow = {staffId:string;assigned:number;due:number;completed:number;onTime:number;withEvidence:number;naPending:number;pending:number;minutes:number};
export function summarizeDutyKpis(occurrences:KpiDutyInput[],asOf:number):DutyKpiRow[]{
  const byStaff=new Map<string,DutyKpiRow>();const seen=new Set<string>();
  for(const o of occurrences){
    const k=o.roster.id+"|"+o.date;if(seen.has(k))continue;seen.add(k);
    const start=Date.parse(o.date+"T"+o.roster.shift_start.slice(0,5)+":00+05:30");
    let end=Date.parse(o.date+"T"+o.roster.shift_end.slice(0,5)+":00+05:30");
    if(!Number.isFinite(start)||!Number.isFinite(end))continue;
    if(end<=start)end+=86400000;
    const id=o.roster.staff_id;
    let row=byStaff.get(id);
    if(!row){row={staffId:id,assigned:0,due:0,completed:0,onTime:0,withEvidence:0,naPending:0,pending:0,minutes:0};byStaff.set(id,row)}
    row.assigned++;
    if(end>asOf)continue;
    row.due++;
    const r=o.record;const submitted=Date.parse(r?.submitted_at??"");
    const validSubmission=Number.isFinite(submitted)&&submitted<=asOf;
    const completed=validSubmission&&(r?.status==="Completed"||r?.status==="Exception noted");
    if(validSubmission&&r?.status==="Not applicable")row.naPending++;
    if(!completed){row.pending++;continue}
    row.completed++;
    if(submitted<=end)row.onTime++;
    if(r?.evidence_reference?.trim())row.withEvidence++;
    const minutes=Number(r?.details?.duration_minutes??0);
    if(Number.isFinite(minutes)&&minutes>=0&&minutes<=1440)row.minutes+=minutes;
  }
  return [...byStaff.values()].sort((a,b)=>a.staffId.localeCompare(b.staffId));
}
const kpiRatio=(n:number,d:number)=>d?((100*n/d).toFixed(1)+"%"):"—";

