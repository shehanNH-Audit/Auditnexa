import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { DocKind, DocStatus, Priority, Stage, TaskStatus } from "@/lib/domain";

export type Company = {
  id: string;
  name: string;
  code: string;
  description: string | null;
};

export type Profile = {
  id: string;
  user_id: string | null;
  email: string;
  full_name: string;
  job_title: string | null;
  invited_at: string | null;
  invite_accepted_at: string | null;
  revoked_at: string | null;
};

export type AuditSupport = { audit_id: string; profile_id: string };

export type Allocation = { id: string; profile_id: string; company_id: string };

export type Audit = {
  id: string;
  company_id: string;
  year: number;
  quarter: number;
  code: string;
  title: string;
  area: string | null;
  priority: Priority;
  lead_profile_id: string | null;
  scope: string | null;
  planned_start: string | null;
  target_date: string | null;
  stage: Stage;
  program_approved: boolean;
  report_approved: boolean;
  reviewed_date: string | null;
  comments_received_date: string | null;
  follow_up_date: string | null;
  closure_meeting_date: string | null;
  bac_presented_date: string | null;
  risk_assessed: boolean;
  risk_score: number | null;
  frequency_months: number;
  estimated_staff_days: number;
  report_issued_date: string | null;
  closed_at: string | null;
  created_at: string;
};

export type Task = {
  id: string;
  audit_id: string;
  title: string;
  description: string | null;
  assignee_profile_id: string | null;
  status: TaskStatus;
  due_date: string | null;
  completed_at: string | null;
  created_at: string;
};

export type DocumentRow = {
  id: string;
  audit_id: string;
  task_id: string | null;
  kind: DocKind;
  version: number;
  title: string;
  status: DocStatus;
  notes: string | null;
  uploaded_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export type FeedbackRow = {
  id: string;
  audit_id: string;
  document_id: string | null;
  task_id: string | null;
  author_profile_id: string | null;
  body: string;
  created_at: string;
};

export type AuditEvent = {
  id: string;
  audit_id: string;
  event_type: string;
  from_stage: Stage | null;
  to_stage: Stage | null;
  actor_profile_id: string | null;
  note: string | null;
  created_at: string;
};

function unwrap<T>(result: { data: unknown; error: { message: string } | null }): T[] {
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? []) as T[];
}

export function useCompanies() {
  return useQuery({
    queryKey: ["companies"],
    queryFn: async () =>
      unwrap<Company>(
        await supabase.from("companies").select("id, name, code, description").order("name"),
      ),
  });
}

export function useProfiles() {
  return useQuery({
    queryKey: ["profiles"],
    queryFn: async () =>
      unwrap<Profile>(
        await supabase
          .from("profiles")
          .select(
            "id, user_id, email, full_name, job_title, invited_at, invite_accepted_at, revoked_at",
          )
          .order("full_name"),
      ),
  });
}

export function useAllocations() {
  return useQuery({
    queryKey: ["allocations"],
    queryFn: async () =>
      unwrap<Allocation>(
        await supabase.from("member_company_allocations").select("id, profile_id, company_id"),
      ),
  });
}

const AUDIT_COLUMNS =
  "id, company_id, year, quarter, code, title, area, priority, lead_profile_id, scope, planned_start, target_date, stage, program_approved, report_approved, reviewed_date, comments_received_date, follow_up_date, closure_meeting_date, bac_presented_date, risk_assessed, risk_score, frequency_months, estimated_staff_days, report_issued_date, closed_at, created_at";

async function allPages<T>(
  page: (offset: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const result = unwrap<T>(await page(offset));
    rows.push(...result);
    if (result.length < 500) return rows;
  }
}
export function useAudits() {
  return useQuery({
    queryKey: ["audits"],
    queryFn: () =>
      allPages<Audit>((offset) =>
        supabase
          .from("audits")
          .select(AUDIT_COLUMNS)
          .order("year", { ascending: false })
          .order("quarter")
          .order("id")
          .range(offset, offset + 499),
      ),
  });
}

export function useAuditSupports() {
  return useQuery({
    queryKey: ["audit-supports"],
    queryFn: () => allPages<AuditSupport>((offset) =>
      supabase.from("audit_support_auditors").select("audit_id, profile_id")
        .order("audit_id").order("profile_id").range(offset, offset + 499),
    ),
  });
}

export function useAudit(auditId: string) {
  return useQuery({
    queryKey: ["audit", auditId],
    queryFn: async () => {
      const result = await supabase
        .from("audits")
        .select(AUDIT_COLUMNS)
        .eq("id", auditId)
        .maybeSingle();
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? null) as Audit | null;
    },
  });
}

const TASK_COLUMNS =
  "id, audit_id, title, description, assignee_profile_id, status, due_date, completed_at, created_at";

export function useTasks() {
  return useQuery({
    queryKey: ["tasks"],
    queryFn: () =>
      allPages<Task>((offset) =>
        supabase
          .from("tasks")
          .select(TASK_COLUMNS)
          .order("id")
          .range(offset, offset + 499),
      ),
  });
}

export function useAuditTasks(auditId: string) {
  return useQuery({
    queryKey: ["tasks", auditId],
    queryFn: async () =>
      unwrap<Task>(
        await supabase
          .from("tasks")
          .select(TASK_COLUMNS)
          .eq("audit_id", auditId)
          .order("created_at"),
      ),
  });
}

export function useAuditDocuments(auditId: string) {
  return useQuery({
    queryKey: ["documents", auditId],
    queryFn: async () =>
      unwrap<DocumentRow>(
        await supabase
          .from("documents")
          .select(
            "id, audit_id, task_id, kind, version, title, status, notes, uploaded_by, reviewed_by, reviewed_at, created_at",
          )
          .eq("audit_id", auditId)
          .order("created_at", { ascending: false }),
      ),
  });
}

export function useAuditFeedback(auditId: string) {
  return useQuery({
    queryKey: ["feedback", auditId],
    queryFn: async () =>
      unwrap<FeedbackRow>(
        await supabase
          .from("feedback")
          .select("id, audit_id, document_id, task_id, author_profile_id, body, created_at")
          .eq("audit_id", auditId)
          .order("created_at", { ascending: false }),
      ),
  });
}

export function useAuditEvents(auditId: string) {
  return useQuery({
    queryKey: ["events", auditId],
    queryFn: async () =>
      unwrap<AuditEvent>(
        await supabase
          .from("audit_events")
          .select(
            "id, audit_id, event_type, from_stage, to_stage, actor_profile_id, note, created_at",
          )
          .eq("audit_id", auditId)
          .order("created_at", { ascending: false }),
      ),
  });
}
