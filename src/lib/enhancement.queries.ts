import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
export function useFindings(auditId?: string) {
  return useQuery({
    queryKey: ["findings", auditId ?? "all"],
    queryFn: async () => {
      let q = supabase.from("findings").select("*").order("id");
      if (auditId) q = q.eq("audit_id", auditId);
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const r = await q.range(offset, offset + 499);
        if (r.error) throw new Error(r.error.message);
        rows.push(...r.data);
        if (r.data.length < 500) break;
      }
      return rows;
    },
  });
}
export function useSchedules(auditId?: string) {
  return useQuery({
    queryKey: ["schedules", auditId ?? "all"],
    queryFn: async () => {
      let q = supabase.from("stage_schedules").select("*").order("id");
      if (auditId) q = q.eq("audit_id", auditId);
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const r = await q.range(offset, offset + 499);
        if (r.error) throw new Error(r.error.message);
        rows.push(...r.data);
        if (r.data.length < 500) break;
      }
      return rows;
    },
  });
}
export function useNotifications() {
  return useQuery({
    queryKey: ["notifications"],
    refetchInterval: 60000,
    queryFn: async () => {
      const r = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
}
export function useSystemEvents() {
  return useQuery({
    queryKey: ["system-events"],
    queryFn: async () => {
      const r = await supabase
        .from("system_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
}
