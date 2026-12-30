export type OfflineEntry={entered_by:string;entered_at:string;reason:string;reported_at:string|null};
export function offlineEntry(actor:string,owner:string,isAdmin:boolean,reason:string,reportedAt:string|null,now=Date.now(),earliest?:number):OfflineEntry{
 if(!isAdmin||actor===owner)throw Error('Administrator acting for another employee only.');
 if(reason.trim().length<10)throw Error('Enter the offline source / reason (at least 10 characters).');
 if(reportedAt){const time=Date.parse(reportedAt);if(!Number.isFinite(time)||time>now||(earliest!==undefined&&time<earliest))throw Error('Offline report timestamp must be valid, not in the future and not before the assigned work.');}
 return {entered_by:actor,entered_at:new Date(now).toISOString(),reason:reason.trim(),reported_at:reportedAt?new Date(reportedAt).toISOString():null};
}
export function effectiveSubmission(t:{submitted_at:string|null;offline_entry?:OfflineEntry|null;offline_time_confirmed?:boolean}){
 return t.offline_entry?.reported_at&&t.offline_time_confirmed?t.offline_entry.reported_at:t.submitted_at;
}
