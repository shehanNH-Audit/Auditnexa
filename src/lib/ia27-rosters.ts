export type ShiftRoster = {active:boolean;weekday:number;effective_from:string;effective_to:string|null;shift_start:string;shift_end:string};
export const SHIFT_PRESETS = {day: ['08:00','17:00'],night: ['19:00','07:00']} as const;
export const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function rosterMonthDates(r:ShiftRoster,month:string):string[]{
 if(!r.active||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>6)return [];
 const [year,m]=month.split('-').map(Number);
 const last=new Date(Date.UTC(year,m,0)).getUTCDate();
 return Array.from({length:last},(_,i)=>month+'-'+String(i+1).padStart(2,'0')).filter(d=>d>=r.effective_from&&(!r.effective_to||d<=r.effective_to)&&new Date(d+'T12:00:00Z').getUTCDay()===r.weekday);
}
export function shiftLabel(start:string,end:string):string{
 return end.slice(0,5)<=start.slice(0,5)?'Night / overnight':'Day';
}
