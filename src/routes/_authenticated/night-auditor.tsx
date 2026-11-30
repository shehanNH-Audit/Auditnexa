import {createFileRoute} from '@tanstack/react-router';
import {AppShell} from '@/components/AppShell';
import NightAuditorDashboard from '@/components/NightAuditorDashboard';
import DashboardExcelExport from '@/components/DashboardExcelExport';
import NightAuditorKpiOverview from '@/components/NightAuditorKpiOverview';
import NightAuditorPowerPointExportV49 from '@/components/NightAuditorPowerPointExportV49';
import {supabase} from '@/integrations/supabase/client';
import {useSession} from '@/lib/session';
import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';

export const Route=createFileRoute('/_authenticated/night-auditor')({
 head:()=>({meta:[{title:'Night Auditor — AuditNexa'}]}),component:NightAuditorPage
});
function NightAuditorPage(){
 const {profile}=useSession();const [companyId,setCompanyId]=useState('');
 const companiesQuery=useQuery({queryKey:['night-audit-companies'],queryFn:async()=>{const {data,error}=await supabase.from('companies').select('id,name').order('name');if(error)throw error;return data;},enabled:profile.isAdmin});
 const companies=companiesQuery.data??[];
 useEffect(()=>{if(!companyId&&companies.length)setCompanyId(companies[0].id)},[companyId,companies]);
 if(!profile.isAdmin)return <AppShell title="Night Auditor"><p>Administrator access required.</p></AppShell>;
 return <AppShell title="Night Auditor Dashboard" subtitle="Night audit registers, operational trends and exception monitoring">
 <div className="mb-4 flex flex-wrap items-center gap-3"><label htmlFor="night-company">Company</label><select id="night-company" className="rounded-md border border-input bg-background px-3 py-2 text-sm" value={companyId} onChange={e=>setCompanyId(e.target.value)}>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
 {companyId?<><NightAuditorKpiOverview supabase={supabase} companyId={companyId}/><NightAuditorPowerPointExportV49 supabase={supabase} companyId={companyId}/><DashboardExcelExport supabase={supabase} companyId={companyId} scope="night"/><NightAuditorDashboard supabase={supabase} companyId={companyId}/></>:<p>{companiesQuery.isLoading?'Loading companies…':'No companies available.'}</p>}
 </AppShell>;
}
