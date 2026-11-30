import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type Actor = {
  profileId: string;
  email: string;
  fullName: string;
  isAdmin: boolean;
  revoked: boolean;
  invited: boolean;
  passwordChangedAt: string | null;
};

/**
 * Resolves the signed-in auth user to an invited profile row.
 * Access is invitation-only: a login with no profile row gets nothing.
 */
export async function resolveActor(
  userId: string,
  email: string | undefined,
): Promise<Actor | null> {
  const byUser = await supabaseAdmin
    .from("profiles")
    .select("id, email, full_name, revoked_at, invited_at, password_changed_at")
    .eq("user_id", userId)
    .maybeSingle();

  let profile = byUser.data;

  if (!profile && email) {
    const byEmail = await supabaseAdmin
      .from("profiles")
      .select("id, email, full_name, revoked_at, invited_at, password_changed_at")
      .ilike("email", email)
      .maybeSingle();
    if (byEmail.data?.invited_at) {
      const linked = await supabaseAdmin
        .from("profiles")
        .update({
          user_id: userId,
          invite_accepted_at: byEmail.data.revoked_at ? null : new Date().toISOString(),
        })
        .eq("id", byEmail.data.id)
        .is("user_id", null)
        .select("id, email, full_name, revoked_at, invited_at, password_changed_at")
        .maybeSingle();
      profile = linked.data;
    }
  }

  if (!profile) return null;

  const roles = await supabaseAdmin.from("user_roles").select("role").eq("profile_id", profile.id);

  return {
    profileId: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    isAdmin: (roles.data ?? []).some((r) => r.role === "admin"),
    revoked: profile.revoked_at !== null,
    invited: profile.invited_at !== null,
    passwordChangedAt: profile.password_changed_at,
  };
}

export async function requireActor(userId: string, email: string | undefined): Promise<Actor> {
  const actor = await resolveActor(userId, email);
  if (!actor || actor.revoked || !actor.invited) throw new Error("Your access to Audit Command is not active.");
  if (!actor.isAdmin && (!actor.passwordChangedAt || Date.now() - Date.parse(actor.passwordChangedAt) >= 60 * 86400000))
    throw new Error("Password renewal required.");
  return actor;
}

export async function requireAdmin(userId: string, email: string | undefined): Promise<Actor> {
  const actor = await requireActor(userId, email);
  if (!actor.isAdmin) throw new Error("Administrator access is required for this action.");
  return actor;
}

export async function markAcceptedIfNeeded(profileId: string) {
  await supabaseAdmin
    .from("profiles")
    .update({ invite_accepted_at: new Date().toISOString() })
    .eq("id", profileId)
    .is("invite_accepted_at", null);
}

export async function logEvent(input: {
  auditId: string;
  eventType: string;
  actorProfileId: string;
  fromStage?: string | null;
  toStage?: string | null;
  note?: string | null;
}) {
  await supabaseAdmin.from("audit_events").insert({
    audit_id: input.auditId,
    event_type: input.eventType,
    actor_profile_id: input.actorProfileId,
    from_stage: (input.fromStage ?? null) as never,
    to_stage: (input.toStage ?? null) as never,
    note: input.note ?? null,
  });
}

export async function logSystemEvent(
  actorProfileId: string,
  eventType: string,
  details: Record<string, string | number | boolean | null | string[]>,
) {
  const result = await supabaseAdmin
    .from("system_events")
    .insert({ actor_profile_id: actorProfileId, event_type: eventType, details });
  if (result.error) throw new Error("Could not record system history: " + result.error.message);
}
