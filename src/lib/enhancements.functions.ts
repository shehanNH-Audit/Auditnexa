import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { STAGES } from "@/lib/domain";
import { BACKUP_TABLES, FINDING_STATUSES, RATINGS } from "@/lib/enhancements";
const uuid = z.string().uuid();
const date = z.string().date().nullable();
function email(claims: unknown) {
  return (claims as { email?: string }).email;
}
async function authorize(userId: string, claims: unknown, auditId: string, leadOnly = false) {
  const { requireActor } = await import("@/lib/authz.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const actor = await requireActor(userId, email(claims));
  const result = await supabaseAdmin
    .from("audits")
    .select("id,lead_profile_id,company_id")
    .eq("id", auditId)
    .single();
  if (result.error) throw new Error("Audit is unavailable.");
  const lead = actor.isAdmin || result.data.lead_profile_id === actor.profileId;
  if (leadOnly && !lead) throw new Error("Only the audit lead or administrator can do this.");
  if (!lead) {
    const task = await supabaseAdmin
      .from("tasks")
      .select("id")
      .eq("audit_id", auditId)
      .eq("assignee_profile_id", actor.profileId)
      .limit(1);
    if (task.error) throw new Error("Audit access denied.");
    if (!task.data?.length) {
      const finding = await supabaseAdmin
        .from("findings")
        .select("id")
        .eq("audit_id", auditId)
        .eq("assignee_profile_id", actor.profileId)
        .limit(1);
      if (finding.error || !finding.data?.length) throw new Error("Audit access denied.");
    }
  }
  return { actor, audit: result.data, supabaseAdmin, lead };
}
export const saveFinding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        id: uuid.nullable(),
        audit_id: uuid,
        title: z.string().trim().min(3).max(200),
        description: z.string().max(10000),
        risk_rating: z.enum(RATINGS),
        category: z.string().max(100),
        department: z.string().max(100),
        repeat_finding: z.boolean(),
        action_owner: z.string().max(200),
        assignee_profile_id: uuid.nullable(),
        management_response: z.string().max(10000),
        agreed_action: z.string().max(10000),
        due_date: date,
        status: z.enum(FINDING_STATUSES),
        closure_evidence: z.string().max(10000),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { actor, supabaseAdmin, lead, audit } = await authorize(
      context.userId,
      context.claims,
      data.audit_id,
    );
    const previous = data.id
      ? await supabaseAdmin
          .from("findings")
          .select("*")
          .eq("id", data.id)
          .eq("audit_id", data.audit_id)
          .single()
      : null;
    if (previous?.error) throw new Error(previous.error.message);
    if (!lead && (!previous?.data || previous.data.assignee_profile_id !== actor.profileId))
      throw new Error("Finding access denied.");
    if (!actor.isAdmin && data.status === "Closed")
      throw new Error("An administrator must verify and close the finding.");
    if (previous?.data?.status === "Closed" && !actor.isAdmin)
      throw new Error("Only an administrator can reopen a verified finding.");
    if (data.status === "Closed" && !data.closure_evidence.trim())
      throw new Error("Closure evidence is required.");
    if (lead && data.assignee_profile_id) {
      const allocation = await supabaseAdmin
        .from("member_company_allocations")
        .select("id")
        .eq("company_id", audit.company_id)
        .eq("profile_id", data.assignee_profile_id)
        .limit(1);
      const profile = await supabaseAdmin
        .from("profiles")
        .select("revoked_at")
        .eq("id", data.assignee_profile_id)
        .single();
      if (allocation.error || !allocation.data?.length || profile.error || profile.data.revoked_at)
        throw new Error("Assign an active member allocated to this company.");
    }
    const { id, ...all } = data;
    const row = lead
      ? all
      : {
          management_response: data.management_response,
          agreed_action: data.agreed_action,
          status: data.status,
          closure_evidence: data.closure_evidence,
        };
    const values = {
      ...row,
      updated_at: new Date().toISOString(),
      closed_at:
        data.status === "Closed" ? (previous?.data?.closed_at ?? new Date().toISOString()) : null,
      verified_by: data.status === "Closed" ? actor.profileId : null,
    };
    const result = id
      ? await supabaseAdmin
          .from("findings")
          .update(values)
          .eq("id", id)
          .eq("audit_id", data.audit_id)
          .select("id")
          .single()
      : await supabaseAdmin.from("findings").insert(values).select("id").single();
    if (result.error) throw new Error(result.error.message);
    const { logEvent } = await import("@/lib/authz.server");
    await logEvent({
      auditId: data.audit_id,
      actorProfileId: actor.profileId,
      eventType: id ? "Finding updated" : "Finding created",
      note: JSON.stringify({
        findingId: result.data.id,
        before: previous?.data ?? null,
        after: values,
      }),
    });
    return { id: result.data.id };
  });
export const saveSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        audit_id: uuid,
        stage: z.enum(STAGES),
        planned_start: date,
        target_date: date,
        actual_start: date,
        actual_end: date,
      })
      .refine(
        (v) => !v.planned_start || !v.target_date || v.planned_start <= v.target_date,
        "Target date precedes start date.",
      )
      .refine(
        (v) => !v.actual_start || !v.actual_end || v.actual_start <= v.actual_end,
        "Actual end precedes actual start.",
      )
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { actor, supabaseAdmin } = await authorize(
      context.userId,
      context.claims,
      data.audit_id,
      true,
    );
    const result = await supabaseAdmin
      .from("stage_schedules")
      .upsert(data, { onConflict: "audit_id,stage" });
    if (result.error) throw new Error(result.error.message);
    const { logEvent } = await import("@/lib/authz.server");
    await logEvent({
      auditId: data.audit_id,
      actorProfileId: actor.profileId,
      eventType: "Stage schedule updated",
      note: JSON.stringify(data),
    });
    return { ok: true };
  });
export const saveRiskPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        audit_id: uuid,
        risk_score: z.number().int().min(1).max(25),
        frequency_months: z.number().int().min(1).max(120),
        estimated_staff_days: z.number().min(0).max(100000),
        report_issued_date: date,
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, email(context.claims));
    const { audit_id, ...row } = data;
    const result = await supabaseAdmin
      .from("audits")
      .update({ ...row, risk_assessed: true })
      .eq("id", audit_id)
      .select("id")
      .single();
    if (result.error) throw new Error(result.error.message);
    await logEvent({
      auditId: audit_id,
      actorProfileId: actor.profileId,
      eventType: "Risk plan / report date updated",
      note: JSON.stringify(row),
    });
    return { ok: true };
  });
export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const { requireActor } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, email(context.claims));
    const result = await supabaseAdmin
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("profile_id", actor.profileId);
    if (result.error) throw new Error(result.error.message);
    return { ok: true };
  });
export const backupPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ table: z.enum(BACKUP_TABLES), after: uuid.nullable() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await requireAdmin(context.userId, email(context.claims));
    let query = supabaseAdmin.from(data.table).select("*").order("id").limit(500);
    if (data.after) query = query.gt("id", data.after);
    const result = await query;
    if (result.error) throw new Error(result.error.message);
    return {
      rowsJson: JSON.stringify(result.data),
      done: result.data.length < 500,
      after: result.data.length ? String(result.data[result.data.length - 1]?.id) : data.after,
    };
  });
export const backupDocumentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await requireAdmin(context.userId, email(context.claims));
    const doc = await supabaseAdmin
      .from("documents")
      .select("storage_path")
      .eq("id", data.id)
      .single();
    if (doc.error) throw new Error(doc.error.message);
    const result = await supabaseAdmin.storage
      .from("audit-files")
      .createSignedUrl(doc.data.storage_path, 300);
    if (result.error) throw new Error(result.error.message);
    return { url: result.data.signedUrl };
  });
export const recordBackup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        status: z.enum(["Started", "Completed", "Failed"]),
        files: z.number().int().min(0),
        details: z.string().max(1000),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, email(context.claims));
    const result = await supabaseAdmin.from("system_events").insert({
      actor_profile_id: actor.profileId,
      event_type: "Backup " + data.status,
      details: { files: data.files, details: data.details },
    });
    if (result.error) throw new Error(result.error.message);
    return { ok: true };
  });
export const saveTaskStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({ id: uuid, status: z.enum(["Pending", "In progress", "Blocked", "Completed"]) })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { requireActor, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, email(context.claims));
    const task = await supabaseAdmin
      .from("tasks")
      .select("audit_id,title,status,assignee_profile_id")
      .eq("id", data.id)
      .single();
    if (task.error) throw new Error(task.error.message);
    if (!actor.isAdmin && task.data.assignee_profile_id !== actor.profileId)
      throw new Error("Only the assigned member or administrator can update this task.");
    const update = await supabaseAdmin
      .from("tasks")
      .update({
        status: data.status,
        completed_at: data.status === "Completed" ? new Date().toISOString() : null,
      })
      .eq("id", data.id);
    if (update.error) throw new Error(update.error.message);
    await logEvent({
      auditId: task.data.audit_id,
      actorProfileId: actor.profileId,
      eventType: "Task status changed",
      note: JSON.stringify({
        taskId: data.id,
        title: task.data.title,
        before: task.data.status,
        after: data.status,
      }),
    });
    return { ok: true };
  });
