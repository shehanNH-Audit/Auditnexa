import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const email = z.string().trim().toLowerCase().email();
const uuid = z.string().uuid();

type Claims = { email?: string } & Record<string, unknown>;

function claimEmail(claims: unknown): string | undefined {
  const c = claims as Claims | null;
  const value = c && typeof c === "object" ? c["email"] : undefined;
  return typeof value === "string" ? value : undefined;
}

/* ------------------------------------------------------------------ session */

export const bootstrapSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveActor, markAcceptedIfNeeded } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const actor = await resolveActor(context.userId, claimEmail(context.claims));
    if (!actor) {
      return { status: "not_invited" as const };
    }
    if (actor.revoked) {
      return { status: "revoked" as const };
    }
    if (!actor.invited) {
      return { status: "not_invited" as const };
    }
    const pwd = await supabaseAdmin.from("profiles").select("password_changed_at").eq("id", actor.profileId).single();
    if (pwd.error) throw new Error(pwd.error.message);
    if (!actor.isAdmin && (!pwd.data.password_changed_at || Date.now() - Date.parse(pwd.data.password_changed_at) >= 60 * 86400000))
      return { status: "password_expired" as const };
    await markAcceptedIfNeeded(actor.profileId);

    const allocations = await supabaseAdmin
      .from("member_company_allocations")
      .select("company_id")
      .eq("profile_id", actor.profileId);

    return {
      status: "active" as const,
      profile: {
        id: actor.profileId,
        email: actor.email,
        fullName: actor.fullName,
        isAdmin: actor.isAdmin,
        isSuperAdmin: actor.isAdmin && await isSuperAdministrator(context.userId),
      },
      companyIds: (allocations.data ?? []).map((a) => a.company_id),
    };
  });

/* ------------------------------------------------------------------- people */

// Only trusted Auth app_metadata can grant Super Admin authority. Re-read it
// server-side so removing the grant takes effect without waiting for JWT expiry.
async function isSuperAdministrator(userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error("Could not verify administrator authority.");
  return data.user.app_metadata?.auditnexa_super_admin === true;
}

async function assertAdministratorManagement(userId: string, profileId?: string, proposedRole?: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (await isSuperAdministrator(userId)) return true;
  if (proposedRole === "admin") throw new Error("Only the Super Admin can create or promote administrators.");
  if (profileId) {
    const { data, error } = await supabaseAdmin.from("user_roles").select("role").eq("profile_id", profileId);
    if (error) throw new Error("Could not verify target permissions.");
    if ((data ?? []).some(r => r.role === "admin")) throw new Error("Only the Super Admin can manage administrators.");
  }
  return false;
}

async function sendPasswordSetupLink(address: string) {
  if (import.meta.env.VITE_IA27_ISOLATED_PREVIEW === 'true' || process.env.CONTEXT === 'deploy-preview') return { sent: false, reason: 'Email delivery is disabled in the isolated testing preview.' };
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const site = process.env["AUDITNEXA_PUBLIC_URL"];
  if (!url || !key || !site) throw new Error("Configure AUDITNEXA_PUBLIC_URL and Supabase server settings.");
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await client.auth.resetPasswordForEmail(address, { redirectTo: `${site.replace(/\/$/, "")}/auth?mode=reset` });
  return error ? { sent: false, reason: error.message } : { sent: true, reason: null as string | null };
}

export const activateRestoredMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    // Select existing, active member profiles that have no Auth account.
    const profiles = await supabaseAdmin
      .from("profiles")
      .select("id, email")
      .is("user_id", null)
      .is("revoked_at", null);

    if (profiles.error) throw new Error(profiles.error.message);

    const profileIds = (profiles.data ?? []).map((p) => p.id);
    if (profileIds.length === 0) {
      return { activated: 0, invited: 0, failed: [] };
    }

    const roles = await supabaseAdmin
      .from("user_roles")
      .select("profile_id")
      .eq("role", "member")
      .in("profile_id", profileIds);

    if (roles.error) throw new Error(roles.error.message);

    const memberIds = new Set((roles.data ?? []).map((r) => r.profile_id));
    const members = (profiles.data ?? []).filter((p) => memberIds.has(p.id));

    const authUsers = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });

    if (authUsers.error) throw new Error(authUsers.error.message);

    const existingUsers = new Map(
      authUsers.data.users
        .filter((u) => u.email)
        .map((u) => [(u.email ?? "").toLowerCase(), u.id]),
    );

    let activated = 0;
    let invited = 0;
    const failed: string[] = [];

    for (const member of members) {
      const address = member.email.trim().toLowerCase();

      try {
        let userId = existingUsers.get(address);

        if (!userId) {
          const created = await supabaseAdmin.auth.admin.createUser({
            email: address,
            email_confirm: true,
          });

          if (created.error || !created.data.user) {
            throw new Error(created.error?.message ?? "Could not create authentication account.");
          }

          userId = created.data.user.id;
          existingUsers.set(address, userId);
        } else {
          const restored = await supabaseAdmin.auth.admin.updateUserById(
            userId,
            { ban_duration: "none" },
          );
          if (restored.error) throw new Error(restored.error.message);
        }

        const linked = await supabaseAdmin
          .from("profiles")
          .update({ user_id: userId })
          .eq("id", member.id)
          .is("user_id", null)
          .is("revoked_at", null)
          .select("id")
          .maybeSingle();

        if (linked.error) throw new Error(linked.error.message);
        if (!linked.data) throw new Error("Profile could not be linked; it may have changed.");

        activated++;

        const invite = await sendPasswordSetupLink(address);

        if (invite.sent) {
          const stamped = await supabaseAdmin
            .from("profiles")
            .update({ invited_at: new Date().toISOString() })
            .eq("id", member.id);

          if (stamped.error) throw new Error(stamped.error.message);
          invited++;
        } else {
          failed.push(`${address}: ${invite.reason ?? "Invitation email failed"}`);
        }
      } catch (error) {
        failed.push(`${address}: ${error instanceof Error ? error.message : "Unknown error"}`);
      }
    }

    await logSystemEvent(actor.profileId, "Restored team activation", {
      activated,
      invited,
      failed,
    });

    return { activated, invited, failed };
  });

export const addMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        fullName: z.string().trim().min(2),
        email,
        jobTitle: z.string().trim().min(2),
        role: z.enum(["admin", "member"]),
        companyIds: z.array(uuid).default([]),
        sendInvitation: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    await assertAdministratorManagement(context.userId, undefined, data.role);

    const existing = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", data.email)
      .maybeSingle();
    if (existing.data) throw new Error("A team member with that email already exists.");

    const created = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      email_confirm: true,
    });
    let userId = created.data.user?.id ?? null;
    if (created.error && !userId) {
      // The auth account may already exist from a previous removal.
      const list = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      userId =
        list.data.users.find((u) => (u.email ?? "").toLowerCase() === data.email)?.id ?? null;
      if (!userId) throw new Error(created.error.message);
    }
    if (userId) {
      await supabaseAdmin.auth.admin.updateUserById(userId, { ban_duration: "none" });
    }

    const profile = await supabaseAdmin
      .from("profiles")
      .insert({
        email: data.email,
        full_name: data.fullName,
        job_title: data.jobTitle,
        user_id: userId,
        invited_at: null,
      })
      .select("id")
      .single();
    if (profile.error) throw new Error(profile.error.message);

    await supabaseAdmin.from("user_roles").insert({ profile_id: profile.data.id, role: data.role });

    if (data.companyIds.length > 0) {
      await supabaseAdmin
        .from("member_company_allocations")
        .insert(data.companyIds.map((company_id) => ({ profile_id: profile.data.id, company_id })));
    }

    await logSystemEvent(actor.profileId, "Member created", {
      profileId: profile.data.id,
      email: data.email,
      role: data.role,
      companies: data.companyIds,
    });
    if (!data.sendInvitation) return { profileId: profile.data.id, sent: false, deferred: true, reason: null };
    const invite = await sendPasswordSetupLink(data.email);
    if (invite.sent) {
      const stamped = await supabaseAdmin.from("profiles").update({ invited_at: new Date().toISOString() }).eq("id", profile.data.id);
      if (stamped.error) throw new Error(stamped.error.message);
      await logSystemEvent(actor.profileId, "Member invited", { profileId: profile.data.id });
    }
    return { profileId: profile.data.id, deferred: false, ...invite };
  });

export const resendInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ profileId: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    await assertAdministratorManagement(context.userId, data.profileId);

    const profile = await supabaseAdmin
      .from("profiles")
      .select("email, revoked_at")
      .eq("id", data.profileId)
      .single();
    if (profile.error) throw new Error(profile.error.message);
    if (profile.data.revoked_at) throw new Error("Restore this member's access before resending.");

    const invite = await sendPasswordSetupLink(profile.data.email);
    if (!invite.sent) return invite;
    const stamped = await supabaseAdmin.from("profiles").update({ invited_at: new Date().toISOString() }).eq("id", data.profileId);
    if (stamped.error) throw new Error(stamped.error.message);
    await logSystemEvent(actor.profileId, "Invitation email sent", { profileId: data.profileId });
    return invite;
  });

export const setMemberAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ profileId: uuid, revoked: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    const superAdmin = await assertAdministratorManagement(context.userId, data.profileId);
    if (actor.profileId === data.profileId && !superAdmin) throw new Error("You cannot revoke your own access.");

    const profile = await supabaseAdmin
      .from("profiles")
      .update({ revoked_at: data.revoked ? new Date().toISOString() : null })
      .eq("id", data.profileId)
      .select("user_id")
      .single();
    if (profile.error) throw new Error(profile.error.message);

    if (profile.data.user_id) {
      await supabaseAdmin.auth.admin.updateUserById(profile.data.user_id, {
        ban_duration: data.revoked ? "876000h" : "none",
      });
    }
    await logSystemEvent(actor.profileId, "setMemberAccess", data);
    return { ok: true };
  });

export const deleteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ profileId: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    const superAdmin = await assertAdministratorManagement(context.userId, data.profileId);
    if (actor.profileId === data.profileId && !superAdmin) {
      throw new Error("You cannot delete your own team account.");
    }

    const target = await supabaseAdmin
      .from("profiles")
      .select("id, user_id, email, full_name")
      .eq("id", data.profileId)
      .single();
    if (target.error) throw new Error(target.error.message);

    // Preserve audit history while removing the member's personal references.
    const updates = await Promise.all([
      supabaseAdmin.from("audits").update({ lead_profile_id: null }).eq("lead_profile_id", data.profileId),
      supabaseAdmin.from("audits").update({ created_by: null }).eq("created_by", data.profileId),
      supabaseAdmin.from("tasks").update({ assignee_profile_id: null }).eq("assignee_profile_id", data.profileId),
      supabaseAdmin.from("findings").update({ assignee_profile_id: null }).eq("assignee_profile_id", data.profileId),
      supabaseAdmin.from("findings").update({ verified_by: null }).eq("verified_by", data.profileId),
      supabaseAdmin.from("documents").update({ uploaded_by: null }).eq("uploaded_by", data.profileId),
      supabaseAdmin.from("feedback").update({ author_profile_id: null }).eq("author_profile_id", data.profileId),
      supabaseAdmin.from("system_events").update({ actor_profile_id: null }).eq("actor_profile_id", data.profileId),
      supabaseAdmin.from("routine_activities").update({ updated_by: null }).eq("updated_by", data.profileId),
      supabaseAdmin.from("routine_work_logs").update({ assigned_to: null }).eq("assigned_to", data.profileId),
      supabaseAdmin.from("routine_work_logs").update({ recorded_by: null }).eq("recorded_by", data.profileId),
      supabaseAdmin.from("routine_work_logs").update({ reviewed_by: null }).eq("reviewed_by", data.profileId),
    ]);
    // Routine Work is an optional database migration. A missing optional table
    // must not prevent deletion of an unrelated member, but other errors must.
    const optionalRoutineTableMissing = (error: { code?: string; message?: string } | null) =>
      !!error && (error.code === "PGRST205" || error.code === "42P01" ||
        /Could not find the table ['"]public\.routine_(activities|work_logs)['"] in the schema cache/i.test(error.message ?? ""));
    const failed = updates.find((result, index) => result.error &&
      !(index >= 8 && optionalRoutineTableMissing(result.error)));
    if (failed?.error) throw new Error(`Could not safely detach the member from historical records: ${failed.error.message}`);

    const allocations = await supabaseAdmin.from("member_company_allocations").delete().eq("profile_id", data.profileId);
    if (allocations.error) throw new Error(allocations.error.message);
    const roles = await supabaseAdmin.from("user_roles").delete().eq("profile_id", data.profileId);
    if (roles.error) throw new Error(roles.error.message);

    const removed = await supabaseAdmin.from("profiles").delete().eq("id", data.profileId);
    if (removed.error) throw new Error(`Member could not be deleted: ${removed.error.message}`);

    if (target.data.user_id) {
      const authRemoval = await supabaseAdmin.auth.admin.deleteUser(target.data.user_id);
      if (authRemoval.error) throw new Error(`Profile removed, but the authentication account could not be deleted: ${authRemoval.error.message}`);
    }

    await logSystemEvent(actor.profileId, "Team member permanently deleted", {
      deletedProfileId: data.profileId,
      email: target.data.email,
      fullName: target.data.full_name,
    });
    return { ok: true };
  });

export const updateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        profileId: uuid,
        fullName: z.string().trim().min(2),
        jobTitle: z.string().trim().min(2),
        role: z.enum(["admin", "member"]),
        companyIds: z.array(uuid).default([]),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    const superAdmin = await assertAdministratorManagement(context.userId, data.profileId, data.role);

    await supabaseAdmin
      .from("profiles")
      .update({ full_name: data.fullName, job_title: data.jobTitle })
      .eq("id", data.profileId);

    if (actor.profileId !== data.profileId || superAdmin) {
      const removedRoles = await supabaseAdmin.from("user_roles").delete().eq("profile_id", data.profileId);
      if (removedRoles.error) throw new Error(removedRoles.error.message);
      const newRole = await supabaseAdmin.from("user_roles").insert({ profile_id: data.profileId, role: data.role });
      if (newRole.error) throw new Error(newRole.error.message);
    }

    const current = await supabaseAdmin
      .from("member_company_allocations")
      .select("company_id")
      .eq("profile_id", data.profileId);
    const currentIds = (current.data ?? []).map((r) => r.company_id);
    const removed = currentIds.filter((id) => !data.companyIds.includes(id));
    const added = data.companyIds.filter((id) => !currentIds.includes(id));

    for (const companyId of removed) {
      const leading = await supabaseAdmin
        .from("audits")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId)
        .eq("lead_profile_id", data.profileId);
      if ((leading.count ?? 0) > 0) {
        throw new Error("This member still leads audits in a company you are removing.");
      }
      await supabaseAdmin
        .from("member_company_allocations")
        .delete()
        .eq("profile_id", data.profileId)
        .eq("company_id", companyId);
    }
    if (added.length > 0) {
      await supabaseAdmin
        .from("member_company_allocations")
        .insert(added.map((company_id) => ({ profile_id: data.profileId, company_id })));
    }
    await logSystemEvent(actor.profileId, "updateMember", data);
    return { ok: true };
  });

/* ---------------------------------------------------------------- companies */

export const saveCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: uuid.nullish(),
        name: z.string().trim().min(2),
        code: z.string().trim().min(2).max(12),
        description: z.string().trim().max(500).optional().default(""),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    const row = {
      name: data.name,
      code: data.code.toUpperCase(),
      description: data.description || null,
    };
    const result = data.id
      ? await supabaseAdmin.from("companies").update(row).eq("id", data.id).select("id").single()
      : await supabaseAdmin.from("companies").insert(row).select("id").single();
    if (result.error) {
      if (result.error.code === "23505")
        throw new Error("That company name or code already exists.");
      throw new Error(result.error.message);
    }
    await logSystemEvent(actor.profileId, data.id ? "Company updated" : "Company created", {
      id: result.data.id,
      ...row,
    });
    return { id: result.data.id };
  });

export const deleteCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    const audits = await supabaseAdmin
      .from("audits")
      .select("id", { count: "exact", head: true })
      .eq("company_id", data.id);
    if ((audits.count ?? 0) > 0) {
      throw new Error(
        `This company still has ${audits.count} audit(s). Delete or move them before deleting the company.`,
      );
    }
    const allocations = await supabaseAdmin
      .from("member_company_allocations")
      .select("id", { count: "exact", head: true })
      .eq("company_id", data.id);
    if ((allocations.count ?? 0) > 0) {
      throw new Error(
        `This company still has ${allocations.count} member allocation(s). Remove them first.`,
      );
    }
    const del = await supabaseAdmin.from("companies").delete().eq("id", data.id);
    if (del.error) throw new Error(del.error.message);
    await logSystemEvent(actor.profileId, "deleteCompany", data);
    return { ok: true };
  });

/* ------------------------------------------------------------------- audits */

const auditInput = z.object({
  id: uuid.nullish(),
  companyId: uuid,
  year: z.number().int().min(2000).max(2100),
  quarter: z.number().int().min(1).max(4),
  code: z.string().trim().min(2).max(24),
  title: z.string().trim().min(3),
  area: z.string().trim().max(120).optional().default(""),
  priority: z.enum(["Low", "Medium", "High", "Critical"]),
  leadProfileId: uuid.nullish(),
  supportProfileIds: z.array(uuid).max(50).default([]),
  scope: z.string().trim().max(4000).optional().default(""),
  plannedStart: z.string().nullish(),
  targetDate: z.string().nullish(),
});

export const saveAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => auditInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    const supportIds = [...new Set(data.supportProfileIds)].filter((id) => id !== data.leadProfileId);
    const assigned = [...supportIds, ...(data.leadProfileId ? [data.leadProfileId] : [])];
    if (assigned.length) {
      const allowed = await supabaseAdmin.from("member_company_allocations")
        .select("profile_id").eq("company_id", data.companyId).in("profile_id", assigned);
      if (allowed.error) throw new Error(allowed.error.message);
      if (new Set((allowed.data ?? []).map((x) => x.profile_id)).size !== assigned.length)
        throw new Error("Every assigned auditor must be allocated to the selected company.");
    }
    const row = {
      company_id: data.companyId,
      year: data.year,
      quarter: data.quarter,
      code: data.code.toUpperCase(),
      title: data.title,
      area: data.area || null,
      priority: data.priority,
      lead_profile_id: data.leadProfileId ?? null,
      scope: data.scope || null,
      planned_start: data.plannedStart || null,
      target_date: data.targetDate || null,
    };

    const result = data.id
      ? await supabaseAdmin.from("audits").update(row).eq("id", data.id).select("id").single()
      : await supabaseAdmin
          .from("audits")
          .insert({ ...row, created_by: actor.profileId })
          .select("id")
          .single();

    if (result.error) {
      if (result.error.code === "23505") {
        throw new Error("That audit code is already used for this company and year.");
      }
      throw new Error(result.error.message);
    }

    const previous = await supabaseAdmin.from("audit_support_auditors")
      .select("profile_id").eq("audit_id", result.data.id);
    if (previous.error) throw new Error(`Audit saved, but support assignments could not be loaded: ${previous.error.message}`);
    const oldIds = new Set((previous.data ?? []).map((x) => x.profile_id));
    const newIds = new Set(supportIds);
    const remove = [...oldIds].filter((id) => !newIds.has(id));
    const add = supportIds.filter((id) => !oldIds.has(id));
    if (add.length) {
      const ins = await supabaseAdmin.from("audit_support_auditors")
        .insert(add.map((profile_id) => ({ audit_id: result.data.id, profile_id })));
      if (ins.error) throw new Error(`Audit saved, but support assignments could not be added: ${ins.error.message}`);
    }
    if (remove.length) {
      const del = await supabaseAdmin.from("audit_support_auditors")
        .delete().eq("audit_id", result.data.id).in("profile_id", remove);
      if (del.error) throw new Error(`Audit saved, but support assignments could not be removed: ${del.error.message}`);
    }
    if (add.length || remove.length) await logEvent({ auditId: result.data.id,
      eventType: "Audit support assignments updated", actorProfileId: actor.profileId,
      note: JSON.stringify({ added: add, removed: remove }) });

    await logEvent({
      auditId: result.data.id,
      eventType: data.id ? "Audit updated" : "Audit created",
      actorProfileId: actor.profileId,
      note: JSON.stringify(row),
    });
    return { id: result.data.id };
  });

export const deleteAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    const docs = await supabaseAdmin
      .from("documents")
      .select("storage_path")
      .eq("audit_id", data.id);
    const paths = (docs.data ?? []).map((d) => d.storage_path);
    if (paths.length > 0) await supabaseAdmin.storage.from("audit-files").remove(paths);

    const del = await supabaseAdmin.from("audits").delete().eq("id", data.id);
    if (del.error) throw new Error(del.error.message);
    await logSystemEvent(actor.profileId, "deleteAudit", data);
    return { ok: true };
  });

export const changeStage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        auditId: uuid,
        toStage: z.enum([
          "Planned",
          "Planning",
          "Program review",
          "Fieldwork",
          "Review",
          "Draft report",
          "Report review",
          "Management response",
          "Final report",
          "Follow-up",
          "Closed",
        ]),
        note: z.string().trim().max(1000).optional().default(""),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireActor, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, claimEmail(context.claims));

    const audit = await supabaseAdmin
      .from("audits")
      .select("id, stage, lead_profile_id, program_approved, report_approved")
      .eq("id", data.auditId)
      .single();
    if (audit.error) throw new Error(audit.error.message);
    if (!actor.isAdmin && audit.data.lead_profile_id !== actor.profileId) {
      throw new Error("Only the audit lead or an administrator can move this audit.");
    }
    if (audit.data.stage === data.toStage) return { ok: true, stage: data.toStage };

    if (data.toStage === "Fieldwork" && !audit.data.program_approved) {
      throw new Error("The audit program must be approved by an administrator before fieldwork.");
    }
    if (
      (data.toStage === "Final report" ||
        data.toStage === "Follow-up" ||
        data.toStage === "Closed") &&
      !audit.data.report_approved
    ) {
      throw new Error("The final report must be approved by an administrator before this stage.");
    }
    if (data.toStage === "Closed") {
      const open = await supabaseAdmin
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("audit_id", data.auditId)
        .neq("status", "Completed");
      if ((open.count ?? 0) > 0) {
        throw new Error(`${open.count} task(s) are still open. Complete them before closing.`);
      }
    }

    const upd = await supabaseAdmin
      .from("audits")
      .update({
        stage: data.toStage,
        closed_at: data.toStage === "Closed" ? new Date().toISOString() : null,
      })
      .eq("id", data.auditId)
      .eq("stage", audit.data.stage);
    if (upd.error) throw new Error(upd.error.message);

    await logEvent({
      auditId: data.auditId,
      eventType: "Stage change",
      actorProfileId: actor.profileId,
      fromStage: audit.data.stage,
      toStage: data.toStage,
      note: data.note || null,
    });
    return { ok: true, stage: data.toStage };
  });

/* -------------------------------------------------------------------- tasks */

export const saveTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: uuid.nullish(),
        auditId: uuid,
        title: z.string().trim().min(3),
        description: z.string().trim().max(2000).optional().default(""),
        assigneeProfileId: uuid.nullish(),
        dueDate: z.string().nullish(),
        status: z.enum(["Pending", "In progress", "Blocked", "Completed"]).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    const row = {
      audit_id: data.auditId,
      title: data.title,
      description: data.description || null,
      assignee_profile_id: data.assigneeProfileId ?? null,
      due_date: data.dueDate || null,
      ...(data.status ? { status: data.status } : {}),
    };
    const result = data.id
      ? await supabaseAdmin.from("tasks").update(row).eq("id", data.id).select("id").single()
      : await supabaseAdmin.from("tasks").insert(row).select("id").single();
    if (result.error) throw new Error(result.error.message);

    await logEvent({
      auditId: data.auditId,
      eventType: data.id ? "Task updated" : "Task assigned",
      actorProfileId: actor.profileId,
      note: data.title,
    });
    return { id: result.data.id };
  });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    const task = await supabaseAdmin
      .from("tasks")
      .select("audit_id, title")
      .eq("id", data.id)
      .single();
    if (task.error) throw new Error(task.error.message);

    const del = await supabaseAdmin.from("tasks").delete().eq("id", data.id);
    if (del.error) throw new Error(del.error.message);

    await logEvent({
      auditId: task.data.audit_id,
      eventType: "Task deleted",
      actorProfileId: actor.profileId,
      note: task.data.title,
    });
    return { ok: true };
  });

/* ---------------------------------------------------------------- documents */

export const createDocumentUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        auditId: uuid,
        taskId: uuid.nullish(),
        kind: z.enum(["program", "working_paper", "draft_report", "final_report", "other"]),
        title: z.string().trim().min(2),
        fileName: z.string().trim().min(1),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireActor } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, claimEmail(context.claims));

    const allowed = await canWorkOnAudit(actor, data.auditId);
    if (!allowed) throw new Error("You do not have access to this audit.");

    const safeName = data.fileName.replace(/[^\w.\-]+/g, "_").slice(-80);
    const path = `${data.auditId}/${data.kind}/${actor.profileId}/${crypto.randomUUID()}_${safeName}`;
    const signed = await supabaseAdmin.storage.from("audit-files").createSignedUploadUrl(path);
    if (signed.error) throw new Error(signed.error.message);

    return { path, token: signed.data.token };
  });

export const registerDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        auditId: uuid,
        taskId: uuid.nullish(),
        kind: z.enum(["program", "working_paper", "draft_report", "final_report", "other"]),
        title: z.string().trim().min(2),
        storagePath: z.string().trim().min(3),
        notes: z.string().trim().max(1000).optional().default(""),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireActor, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, claimEmail(context.claims));

    const allowed = await canWorkOnAudit(actor, data.auditId);
    if (!allowed) throw new Error("You do not have access to this audit.");

    const prefix = `${data.auditId}/${data.kind}/${actor.profileId}/`;
    if (
      !data.storagePath.startsWith(prefix) ||
      data.storagePath.slice(prefix.length).includes("/") ||
      data.storagePath.includes("..")
    ) {
      throw new Error("This file does not belong to your upload for this audit.");
    }
    if (data.taskId) {
      const task = await supabaseAdmin
        .from("tasks")
        .select("audit_id, assignee_profile_id")
        .eq("id", data.taskId)
        .single();
      if (
        task.error ||
        task.data.audit_id !== data.auditId ||
        (!actor.isAdmin && task.data.assignee_profile_id !== actor.profileId)
      ) {
        throw new Error("This task is not assigned to you in this audit.");
      }
    }
    const folder = data.storagePath.slice(0, data.storagePath.lastIndexOf("/"));
    const fileName = data.storagePath.slice(data.storagePath.lastIndexOf("/") + 1);
    const stored = await supabaseAdmin.storage
      .from("audit-files")
      .list(folder, { search: fileName, limit: 10 });
    if (stored.error || !stored.data.some((file) => file.name === fileName))
      throw new Error("Upload the file before registering it.");

    const latest = await supabaseAdmin
      .from("documents")
      .select("version")
      .eq("audit_id", data.auditId)
      .eq("kind", data.kind)
      .order("version", { ascending: false })
      .limit(1);
    const version = ((latest.data ?? [])[0]?.version ?? 0) + 1;

    const ins = await supabaseAdmin
      .from("documents")
      .insert({
        audit_id: data.auditId,
        task_id: data.taskId ?? null,
        kind: data.kind,
        version,
        title: data.title,
        storage_path: data.storagePath,
        notes: data.notes || null,
        uploaded_by: actor.profileId,
      })
      .select("id, version")
      .single();
    if (ins.error) throw new Error(ins.error.message);

    await logEvent({
      auditId: data.auditId,
      eventType: "Document uploaded",
      actorProfileId: actor.profileId,
      note: `${data.title} (v${version})`,
    });
    return { id: ins.data.id, version: ins.data.version };
  });

export const reviewDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        documentId: uuid,
        status: z.enum(["Approved", "Rejected", "Pending review"]),
        notes: z.string().trim().max(1000).optional().default(""),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));

    const doc = await supabaseAdmin
      .from("documents")
      .update({
        status: data.status,
        reviewed_by: actor.profileId,
        reviewed_at: new Date().toISOString(),
        notes: data.notes || null,
      })
      .eq("id", data.documentId)
      .select("audit_id, kind, title, version")
      .single();
    if (doc.error) throw new Error(doc.error.message);

    if (data.status === "Approved" && doc.data.kind === "program") {
      await supabaseAdmin
        .from("audits")
        .update({ program_approved: true })
        .eq("id", doc.data.audit_id);
    }
    if (data.status === "Approved" && doc.data.kind === "final_report") {
      await supabaseAdmin
        .from("audits")
        .update({ report_approved: true })
        .eq("id", doc.data.audit_id);
    }

    await logEvent({
      auditId: doc.data.audit_id,
      eventType: `Document ${data.status.toLowerCase()}`,
      actorProfileId: actor.profileId,
      note: `${doc.data.title} (v${doc.data.version})`,
    });
    return { ok: true };
  });

export const getDocumentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ documentId: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireActor } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, claimEmail(context.claims));

    const doc = await supabaseAdmin
      .from("documents")
      .select("audit_id, storage_path")
      .eq("id", data.documentId)
      .single();
    if (doc.error) throw new Error(doc.error.message);

    const allowed = await canWorkOnAudit(actor, doc.data.audit_id);
    if (!allowed) throw new Error("You do not have access to this file.");

    const signed = await supabaseAdmin.storage
      .from("audit-files")
      .createSignedUrl(doc.data.storage_path, 120);
    if (signed.error) throw new Error(signed.error.message);
    return { url: signed.data.signedUrl };
  });

/* ------------------------------------------------------------------ helpers */

async function canWorkOnAudit(
  actor: { profileId: string; isAdmin: boolean },
  auditId: string,
): Promise<boolean> {
  if (actor.isAdmin) return true;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const audit = await supabaseAdmin
    .from("audits")
    .select("lead_profile_id")
    .eq("id", auditId)
    .maybeSingle();
  if (audit.data?.lead_profile_id === actor.profileId) return true;
  const task = await supabaseAdmin
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("audit_id", auditId)
    .eq("assignee_profile_id", actor.profileId);
  if ((task.count ?? 0) > 0) return true;
  const finding = await supabaseAdmin
    .from("findings")
    .select("id", { count: "exact", head: true })
    .eq("audit_id", auditId)
    .eq("assignee_profile_id", actor.profileId);
  return !finding.error && (finding.count ?? 0) > 0;
}

/* --------------------------------------------------------- public sign-in */

/**
 * Invite-only sign-in code request. Only emails with an active invited profile
 * receive a code. If the invited profile has no login account yet (e.g. the
 * seeded administrator), the account is created server-side first.
 */
export const requestSignInCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ email }).parse(data))
  .handler(async () => ({ ok: false as const, reason: "Use password login." }));


export const saveAuditMilestones = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        auditId: uuid,
        dates: z.object({
          reviewed_date: z.string().date().nullable(),
          comments_received_date: z.string().date().nullable(),
          follow_up_date: z.string().date().nullable(),
          closure_meeting_date: z.string().date().nullable(),
          bac_presented_date: z.string().date().nullable(),
        }),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { requireActor, logEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, claimEmail(context.claims));
    const audit = await supabaseAdmin
      .from("audits")
      .select("lead_profile_id")
      .eq("id", data.auditId)
      .single();
    if (audit.error) throw new Error(audit.error.message);
    if (!actor.isAdmin && audit.data.lead_profile_id !== actor.profileId)
      throw new Error("Only the audit lead or administrator can update milestone dates.");
    const result = await supabaseAdmin.from("audits").update(data.dates).eq("id", data.auditId);
    if (result.error) throw new Error(result.error.message);
    await logEvent({
      auditId: data.auditId,
      actorProfileId: actor.profileId,
      eventType: "Milestone dates updated",
      note: JSON.stringify(data.dates),
    });
    return { ok: true };
  });


/* -------------------------------------------------------------- routine work */
const routineFrequency = z.enum(["Daily", "Monthly", "As needed", "Periodic", "Annual", "Risk-based", "Night shift", "Proposed"]);
const routineStatus = z.enum(["Not started", "In progress", "Completed", "Exception noted", "Not applicable"]);

export const getRoutineWork = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActor } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await requireActor(context.userId, claimEmail(context.claims));
    const [activities, logs, profiles] = await Promise.all([
      supabaseAdmin.from("routine_activities").select("*").order("category").order("title"),
      supabaseAdmin.from("routine_work_logs").select("*").order("work_date", { ascending: false }).limit(500),
      supabaseAdmin.from("profiles").select("id, full_name").is("revoked_at", null).order("full_name"),
    ]);
    if (activities.error) throw new Error(activities.error.message);
    if (logs.error) throw new Error(logs.error.message);
    if (profiles.error) throw new Error(profiles.error.message);
    return { activities: activities.data ?? [], logs: logs.data ?? [], profiles: profiles.data ?? [] };
  });

export const saveRoutineActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    id: uuid.optional(), title: z.string().trim().min(3), category: z.string().trim().min(2),
    audit_linkage: z.string().trim().default(""), responsible: z.string().trim().default(""),
    frequency: routineFrequency, treatment: z.string().trim().default(""),
    source_status: z.enum(["Currently performed", "Proposed / not verified", "To be validated"]).default("To be validated"),
    active: z.boolean().default(true),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    const payload = { ...data, updated_by: actor.profileId };
    const result = data.id
      ? await supabaseAdmin.from("routine_activities").update(payload).eq("id", data.id).select("*").single()
      : await supabaseAdmin.from("routine_activities").insert(payload).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const saveRoutineLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    id: uuid.optional(), activity_id: uuid, work_date: z.string().date(),
    assigned_to: uuid.nullable().optional(), status: routineStatus,
    duration_minutes: z.number().int().min(0).max(1440).default(0),
    summary: z.string().trim().default(""), exceptions: z.string().trim().default(""),
    evidence_reference: z.string().trim().default(""), reviewer_comment: z.string().trim().default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireActor } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireActor(context.userId, claimEmail(context.claims));
    // Staff may record only their own work; managers can record for team members.
    // Reviewed entries are locked for staff. Reviewer comments are managed separately.
    if (!actor.isAdmin && data.assigned_to && data.assigned_to !== actor.profileId) {
      throw new Error("You can only record work assigned to yourself.");
    }
    if (data.id) {
      const existing = await supabaseAdmin.from("routine_work_logs")
        .select("assigned_to, recorded_by, reviewed_at, reviewer_comment")
        .eq("id", data.id).single();
      if (existing.error) throw new Error(existing.error.message);
      if (!actor.isAdmin && existing.data.assigned_to !== actor.profileId) {
        throw new Error("You cannot edit another team member's work log.");
      }
      if (!actor.isAdmin && existing.data.reviewed_at) {
        throw new Error("This entry has already been reviewed. Contact your reviewer for corrections.");
      }
    }
    const { reviewer_comment: _ignoredReviewerComment, ...workData } = data;
    const payload = { ...workData, assigned_to: actor.isAdmin ? (data.assigned_to ?? actor.profileId) : actor.profileId,
      ...(data.id ? {} : { recorded_by: actor.profileId }),
      ...(!data.id ? { reviewer_comment: "", reviewed_at: null, reviewed_by: null } : {}) };
    const result = data.id
      ? await supabaseAdmin.from("routine_work_logs").update(payload).eq("id", data.id).select("*").single()
      : await supabaseAdmin.from("routine_work_logs").insert(payload).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const reviewRoutineLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid, reviewer_comment: z.string().trim().default("") }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    const result = await supabaseAdmin.from("routine_work_logs").update({
      reviewer_comment: data.reviewer_comment, reviewed_by: actor.profileId, reviewed_at: new Date().toISOString(),
    }).eq("id", data.id).select("*").single();
    if (result.error) throw new Error(result.error.message);
    await logSystemEvent(actor.profileId, "Routine work reviewed", { logId: data.id });
    return result.data;
  });


/** Administrator-only deletion with a system audit event. */
export const deleteRoutineLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, logSystemEvent } = await import("@/lib/authz.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actor = await requireAdmin(context.userId, claimEmail(context.claims));
    const existing = await supabaseAdmin.from("routine_work_logs")
      .select("id,activity_id,work_date,assigned_to,status,summary")
      .eq("id", data.id).single();
    if (existing.error) throw new Error(existing.error.message);
    // Log intent before deletion so an audit event survives even if the row is removed.
    await logSystemEvent(actor.profileId, "Routine work deletion requested", { log: existing.data });
    const result = await supabaseAdmin.from("routine_work_logs").delete().eq("id", data.id).select("id").single();
    if (result.error) throw new Error(result.error.message);
    await logSystemEvent(actor.profileId, "Routine work deleted", { logId: data.id, workDate: existing.data.work_date });
    return { ok: true };
  });

/* -------------------- V53 structured duty accountability -------------------- */
const v53Date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const v53Types = z.enum(["Cash verification", "Returned drugs", "Stock verification", "Gate pass", "Linen", "Staff meals", "Other"]);
const v53Details = z.record(z.string(), z.union([z.string(),z.number(),z.boolean(),z.null()])).default({});
const v53Line = z.object({ item: z.string().trim().min(1), reference: z.string().trim().default(""), location: z.string().trim().default(""), quantity: z.number().finite().min(0), amount: z.number().finite().default(0), batch: z.string().trim().default(""), expiry: z.string().trim().default("") });
function v53ColomboNow() { return new Date(new Date().toLocaleString("en-US", {timeZone:"Asia/Colombo"})); }
function v53ShiftBounds(date: string, start: string, end: string) {
  const begin = new Date(`${date}T${start}+05:30`);
  const finish = new Date(`${date}T${end}+05:30`);
  if (finish <= begin) finish.setUTCDate(finish.getUTCDate()+1);
  return {begin,finish};
}
function v53CanEnter(date:string, start:string,end:string) {
  const {begin,finish}=v53ShiftBounds(date,start,end);
  const now=new Date(); return now>=begin && now<=finish;
}
export const getV53Duties = createServerFn({method:"GET"}).middleware([requireSupabaseAuth])
  .inputValidator((x:unknown)=>z.object({from:v53Date,to:v53Date}).parse(x))
  .handler(async ({data,context})=>{
    const {requireActor}=await import("@/lib/authz.server");
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const actor=await requireActor(context.userId,claimEmail(context.claims));
    if(data.to<data.from) throw new Error("Invalid reporting period");
    const [r,logs,requests,activities,profiles]=await Promise.all([
      supabaseAdmin.from("v53_duty_rosters").select("*").lte("effective_from",data.to).or(`effective_to.is.null,effective_to.gte.${data.from}`),
      supabaseAdmin.from("v53_duty_records").select("*").gte("shift_date",data.from).lte("shift_date",data.to).order("shift_date",{ascending:false}).limit(5000),
      supabaseAdmin.from("v53_amendment_requests").select("*").order("requested_at",{ascending:false}).limit(500),
      supabaseAdmin.from("routine_activities").select("id,title,category,active").eq("active",true),
      supabaseAdmin.from("profiles").select("id,full_name").is("revoked_at",null)
    ]);
    for(const q of [r,logs,requests,activities,profiles]) if(q.error) throw new Error(q.error.message);
    return {rosters:actor.isAdmin?r.data:(r.data??[]).filter(x=>x.staff_id===actor.profileId),
      records:actor.isAdmin?logs.data:(logs.data??[]).filter(x=>x.staff_id===actor.profileId),
      requests:actor.isAdmin?requests.data:(requests.data??[]).filter(x=>x.requested_by===actor.profileId),
      activities:activities.data,profiles:profiles.data,isAdmin:actor.isAdmin,profileId:actor.profileId};
  });
export const saveV53Roster = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((x:unknown)=>z.object({id:uuid.optional(),activity_id:uuid,staff_id:uuid,weekday:z.number().int().min(0).max(6),shift_start:z.string().regex(/^\d\d:\d\d$/),shift_end:z.string().regex(/^\d\d:\d\d$/),effective_from:v53Date,effective_to:v53Date.nullable().default(null),company_id:uuid,active:z.boolean().default(true)}).parse(x))
 .handler(async ({data,context})=>{
   const {requireAdmin,logSystemEvent}=await import("@/lib/authz.server");const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
   const actor=await requireAdmin(context.userId,claimEmail(context.claims));
   const company=await supabaseAdmin.from("companies").select("id").eq("id",data.company_id).maybeSingle();if(company.error||!company.data)throw new Error("Select a valid company");
   const {id,...fields}=data;const q=id?await supabaseAdmin.from("v53_duty_rosters").update(fields).eq("id",id).select().single():await supabaseAdmin.from("v53_duty_rosters").insert({...fields,created_by:actor.profileId}).select().single();
   if(q.error) throw new Error(q.error.message);
   await logSystemEvent(actor.profileId,"V53 roster saved",{rosterId:q.data.id});
   // The existing roster is saved first. Failure to link never blocks daily duty operations.
   try{const sync=await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("ia27_sync_roster",{p_roster:q.data.id,p_actor:actor.profileId});
   return {...q.data,ia27_link:sync.error?{status:"failed",linked:0}:sync.data};}catch{return {...q.data,ia27_link:{status:"failed",linked:0}};}
 });
export const assignV53RosterCompany = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((x:unknown)=>z.object({roster_id:uuid,company_id:uuid,reason:z.string().trim().min(10)}).parse(x))
 .handler(async ({data,context})=>{
   const {requireAdmin,logSystemEvent}=await import("@/lib/authz.server");
   const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
   const actor=await requireAdmin(context.userId,claimEmail(context.claims));
   const company=await supabaseAdmin.from("companies").select("id").eq("id",data.company_id).maybeSingle();
   if(company.error||!company.data)throw new Error("Invalid company");
   const before=await supabaseAdmin.from("v53_duty_rosters").select("*").eq("id",data.roster_id).single();
   if(before.error)throw new Error(before.error.message);
   const updated=await supabaseAdmin.from("v53_duty_rosters").update({company_id:data.company_id}).eq("id",data.roster_id).select().single();
   if(updated.error)throw new Error(updated.error.message);
   const event=await supabaseAdmin.from("v53_duty_events").insert({roster_id:data.roster_id,actor_id:actor.profileId,event_type:"Administrator mapped duty company",before_data:before.data,after_data:updated.data,reason:data.reason});
   if(event.error)throw new Error("Company mapped but audit event failed: "+event.error.message);
   await logSystemEvent(actor.profileId,"V53 company mapped",{rosterId:data.roster_id,companyId:data.company_id,reason:data.reason});
   try{const sync=await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("ia27_sync_roster",{p_roster:data.roster_id,p_actor:actor.profileId});
   return {...updated.data,ia27_link:sync.error?{status:"failed",linked:0}:sync.data};}catch{return {...updated.data,ia27_link:{status:"failed",linked:0}};}
 });
export const deactivateV53Roster = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((x:unknown)=>z.object({roster_id:uuid,reason:z.string().trim().min(10).max(1000)}).parse(x))
 .handler(async ({data,context})=>{
   const {requireAdmin,logSystemEvent}=await import("@/lib/authz.server");
   const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
   const actor=await requireAdmin(context.userId,claimEmail(context.claims));
   const existing=await supabaseAdmin.from("v53_duty_rosters").select("*").eq("id",data.roster_id).single();
   if(existing.error)throw new Error(existing.error.message);
   if(!existing.data.active)throw new Error("This recurring assignment is already inactive.");
   // Soft-deactivate: historical duty records, amendment requests and events remain intact.
   const updated=await supabaseAdmin.from("v53_duty_rosters").update({active:false}).eq("id",data.roster_id).eq("active",true).select().single();
   if(updated.error)throw new Error(updated.error.message);
   const event=await supabaseAdmin.from("v53_duty_events").insert({roster_id:data.roster_id,actor_id:actor.profileId,event_type:"Administrator deactivated recurring assignment",before_data:existing.data,after_data:updated.data,reason:data.reason});
   if(event.error)throw new Error("Assignment deactivated but audit event failed: "+event.error.message);
   await logSystemEvent(actor.profileId,"V53 roster deactivated",{rosterId:data.roster_id,reason:data.reason});
   try{const sync=await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("ia27_sync_roster",{p_roster:data.roster_id,p_actor:actor.profileId});
   return {...updated.data,ia27_link:sync.error?{status:"failed",linked:0}:sync.data};}catch{return {...updated.data,ia27_link:{status:"failed",linked:0}};}
 });
export const saveV53Duty = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((x:unknown)=>z.object({roster_id:uuid,shift_date:v53Date,status:z.enum(["In progress","Completed","Exception noted","Not applicable"]),duty_type:v53Types,details:v53Details,item_lines:z.array(v53Line).max(250).default([]),summary:z.string().trim().max(5000).default(""),exceptions:z.string().trim().max(5000).default(""),evidence_reference:z.string().trim().max(1000).default(""),offline_reason:z.string().trim().max(1000).optional(),reported_at:z.string().datetime({offset:true}).nullable().optional(),expected_version:z.string().nullable().optional()}).parse(x))
 .handler(async ({data,context})=>{
   const {requireActor,logSystemEvent}=await import("@/lib/authz.server");const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
   const actor=await requireActor(context.userId,claimEmail(context.claims));
   const r=await supabaseAdmin.from("v53_duty_rosters").select("*").eq("id",data.roster_id).single();if(r.error)throw new Error(r.error.message);
   const proxy=r.data.staff_id!==actor.profileId;
   if(proxy){
     if(!actor.isAdmin)throw new Error("Only the assigned officer or an administrator entering on their behalf can record this duty.");
     if(!r.data.company_id)throw new Error("Map this duty to its company before recording offline work.");
     const active=await supabaseAdmin.from("profiles").select("id").eq("id",r.data.staff_id).is("revoked_at",null).maybeSingle();
     if(active.error||!active.data)throw new Error("Employee inactive.");
   }else if(data.offline_reason||data.reported_at)throw new Error("Offline entry applies only to another employee.");
   const day=new Date(`${data.shift_date}T12:00:00Z`).getUTCDay();
   if(!r.data.active || day!==r.data.weekday || data.shift_date<r.data.effective_from || (r.data.effective_to && data.shift_date>r.data.effective_to))throw new Error("Duty is not assigned on this date.");
   if(!proxy&&!v53CanEnter(data.shift_date,r.data.shift_start,r.data.shift_end))throw new Error("The shift is closed or has not started. Request an amendment from an administrator.");
   const prev=await supabaseAdmin.from("v53_duty_records").select("*").eq("roster_id",data.roster_id).eq("shift_date",data.shift_date).maybeSingle();if(prev.error)throw new Error(prev.error.message);
   if(prev.data?.submitted_at)throw new Error("Submitted duties are locked. Request an amendment.");
   const now=Date.now(),bounds=v53ShiftBounds(data.shift_date,r.data.shift_start,r.data.shift_end);
   if(proxy&&now<bounds.begin.getTime())throw new Error("Cannot record a future shift.");
   if(proxy&&data.status!=="In progress"&&(!data.summary||!data.evidence_reference))throw new Error("Work summary and evidence reference are required.");
   if(proxy&&((prev.data?.updated_at??null)!==(data.expected_version??null)))throw new Error("Duty changed. Refresh before entering.");
   const {offlineEntry}=await import("./ia27-offline");
   const provenance=proxy?offlineEntry(actor.profileId,r.data.staff_id,actor.isAdmin,data.offline_reason??"",data.reported_at??null,now,bounds.begin.getTime()):null;
   const {offline_reason,reported_at,expected_version,...fields}=data;
   const payload={...fields,staff_id:r.data.staff_id,offline_entry:provenance,submitted_at:data.status==="In progress"?null:new Date(now).toISOString(),updated_at:new Date(now).toISOString()};
   const q=prev.data?await supabaseAdmin.from("v53_duty_records").update(payload).eq("id",prev.data.id).eq("updated_at",prev.data.updated_at).select().single():await supabaseAdmin.from("v53_duty_records").insert(payload).select().single();
   if(q.error)throw new Error(q.error.message);
   await supabaseAdmin.from("v53_duty_events").insert({record_id:q.data.id,roster_id:data.roster_id,actor_id:actor.profileId,event_type:proxy?"Manager offline entry":prev.data?"Updated within shift":"Created",before_data:prev.data,after_data:q.data,reason:proxy?data.offline_reason:undefined});
   await logSystemEvent(actor.profileId,"V53 duty recorded",{recordId:q.data.id});return q.data;
 });
export const requestV53Amendment = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((x:unknown)=>z.object({record_id:uuid,reason:z.string().trim().min(10),proposed_changes:z.object({status:z.enum(["In progress","Completed","Exception noted","Not applicable"]),details:v53Details,item_lines:z.array(v53Line).max(250),summary:z.string(),exceptions:z.string(),evidence_reference:z.string()})}).parse(x))
 .handler(async ({data,context})=>{
   const {requireActor}=await import("@/lib/authz.server");const {supabaseAdmin}=await import("@/integrations/supabase/client.server");const actor=await requireActor(context.userId,claimEmail(context.claims));
   const old=await supabaseAdmin.from("v53_duty_records").select("staff_id").eq("id",data.record_id).single();if(old.error)throw new Error(old.error.message);
   if(old.data.staff_id!==actor.profileId)throw new Error("Only the assigned officer can request correction.");
   const q=await supabaseAdmin.from("v53_amendment_requests").insert({...data,requested_by:actor.profileId}).select().single();if(q.error)throw new Error(q.error.message);return q.data;
 });
export const decideV53Amendment = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((x:unknown)=>z.object({id:uuid,approve:z.boolean(),note:z.string().trim().min(5)}).parse(x))
 .handler(async ({data,context})=>{
   const {requireAdmin,logSystemEvent}=await import("@/lib/authz.server");const {supabaseAdmin}=await import("@/integrations/supabase/client.server");const actor=await requireAdmin(context.userId,claimEmail(context.claims));
   const q=await supabaseAdmin.from("v53_amendment_requests").select("*").eq("id",data.id).single();if(q.error)throw new Error(q.error.message);if(q.data.status!=="Pending")throw new Error("Request already decided.");
   if(data.approve){const old=await supabaseAdmin.from("v53_duty_records").select("*").eq("id",q.data.record_id).single();if(old.error)throw new Error(old.error.message);
     const changes=q.data.proposed_changes as Record<string,unknown>;const update=await supabaseAdmin.from("v53_duty_records").update({...changes,offline_entry:null,submitted_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",old.data.id).select().single();if(update.error)throw new Error(update.error.message);
     const ev=await supabaseAdmin.from("v53_duty_events").insert({record_id:old.data.id,roster_id:old.data.roster_id,actor_id:actor.profileId,event_type:"Administrator-approved amendment",before_data:old.data,after_data:update.data,reason:q.data.reason+" | Decision: "+data.note});if(ev.error)throw new Error(ev.error.message);
   }
   const result=await supabaseAdmin.from("v53_amendment_requests").update({status:data.approve?"Approved":"Rejected",decided_by:actor.profileId,decision_note:data.note,decided_at:new Date().toISOString()}).eq("id",data.id).eq("status","Pending").select().single();if(result.error)throw new Error(result.error.message);
   await logSystemEvent(actor.profileId,"V53 amendment decided",{requestId:data.id,approved:data.approve});return result.data;
 });

