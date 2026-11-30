import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import OperationalReportDashboards from "@/components/OperationalReportDashboards";
import DashboardExcelExport from "@/components/DashboardExcelExport";
import RiskMonitoringKpiOverview from "@/components/RiskMonitoringKpiOverview";
import ExecutivePowerPointExportV48 from "@/components/ExecutivePowerPointExportV48";
import ContinuousAuditMonitoring from "@/components/ContinuousAuditMonitoring";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

export const Route = createFileRoute("/_authenticated/risk-monitoring")({
  head: () => ({ meta: [{ title: "Risk Monitoring — AuditNexa" }] }),
  component: RiskMonitoringPage,
});

function RiskMonitoringPage() {
  const { profile } = useSession();
  const [companyId, setCompanyId] = useState("");
  const companiesQuery = useQuery({ queryKey: ["risk-companies"], queryFn: async () => { const {data,error}=await supabase.from("companies").select("id,name").order("name"); if(error)throw error; return data; }, enabled: profile.isAdmin });
  const companies = companiesQuery.data ?? [];
  useEffect(() => { if (!companyId && companies.length) setCompanyId(companies[0].id); }, [companies, companyId]);
  if (!profile.isAdmin) return <AppShell title="Risk monitoring"><p>Administrator access required.</p></AppShell>;
  return <AppShell title="Risk Monitoring" subtitle="Continuous hospital operational audit indicators">
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <label htmlFor="risk-company" className="text-sm font-medium">Company</label>
      <select id="risk-company" className="rounded-md border border-input bg-background px-3 py-2 text-sm" value={companyId} onChange={e => setCompanyId(e.target.value)}>
        {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
      </select>
      <span className="text-xs text-muted-foreground">Only authorized company records are shown.</span>
    </div>
    {!companyId ? <p>{companiesQuery.isLoading ? "Loading companies…" : companiesQuery.error ? "Unable to load companies." : "No companies available."}</p> :
      <><RiskMonitoringKpiOverview supabase={supabase} companyId={companyId}/><ExecutivePowerPointExportV48 supabase={supabase} companyId={companyId}/><DashboardExcelExport supabase={supabase} companyId={companyId} scope="risk"/><ContinuousAuditMonitoring supabase={supabase} companyId={companyId}/><DashboardExcelExport supabase={supabase} companyId={companyId} scope="carpark"/><DashboardExcelExport supabase={supabase} companyId={companyId} scope="operational"/><OperationalReportDashboards supabase={supabase} companyId={companyId}/></>}
  </AppShell>;
}
