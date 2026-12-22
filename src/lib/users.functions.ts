import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSuperAdmin, fail } from "./users.server";

const roleSchema = z.enum([
  "super_admin",
  "accountant",
  "engineering_supervisor",
  "site_engineer",
  "contractor",
  "craftsman",
  "client",
]);
const passwordSchema = z.string().min(10).max(128);
const credentialsSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: passwordSchema,
});
const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  fullNameAr: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  preferredLanguage: z.enum(["ar", "en"]).default("ar"),
  role: roleSchema,
  unitId: z.string().uuid().nullable().optional(),
});
const BAN_FOREVER = "876000h";

/**
 * First-administrator setup is closed unless the operator opted in by setting BOOTSTRAP_SETUP_TOKEN
 * (a long random string kept in the project secrets). Without it, nobody can claim the first admin
 * account just by finding the setup page on a fresh or reset database.
 */
function setupTokenMatches(supplied: string): boolean {
  const expected = process.env["BOOTSTRAP_SETUP_TOKEN"] ?? "";
  if (expected.length < 16) return false;
  const a = new TextEncoder().encode(supplied);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i += 1) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export const getBootstrapStatus = createServerFn({ method: "GET" }).handler(async () => {
  const tokenConfigured = (process.env["BOOTSTRAP_SETUP_TOKEN"] ?? "").length >= 16;
  if (!tokenConfigured) return { available: false };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { count, error } = await supabaseAdmin
    .from("user_roles")
    .select("user_id", { count: "exact", head: true })
    .eq("role", "super_admin");
  if (error) throw new Error("Setup status is unavailable");
  return { available: (count ?? 0) === 0 };
});

export const bootstrapSuperAdmin = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    credentialsSchema.extend({ setupToken: z.string().max(256) }).parse(data),
  )
  .handler(async ({ data }) => {
    if (!setupTokenMatches(data.setupToken)) throw new Error("Initial setup is not available");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error: statusError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id", { count: "exact", head: true })
      .eq("role", "super_admin");
    if (statusError || (count ?? 0) > 0) throw new Error("Initial setup is already complete");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName, full_name_ar: data.fullName },
    });
    if (error || !created.user) throw new Error("The administrator account could not be created");
    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: created.user.id, role: "super_admin" });
    if (roleError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw new Error("The administrator role could not be assigned");
    }
    return { success: true };
  });

/** Emails and sign-in state live in the auth system, so only this Super Admin-only call can read them. */
export const listManagedUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const accounts: { id: string; email: string; lastSignInAt: string | null }[] = [];
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw new Error("Users could not be loaded");
      accounts.push(
        ...data.users.map((user) => ({
          id: user.id,
          email: user.email ?? "",
          lastSignInAt: user.last_sign_in_at ?? null,
        })),
      );
      if (data.users.length < 200) break;
    }
    return accounts;
  });

export const createManagedUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    profileSchema
      .extend({ email: z.string().trim().email().max(255), password: passwordSchema })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    if (data.role === "client" && !data.unitId) throw new Error("UNIT_REQUIRED");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName, full_name_ar: data.fullNameAr || data.fullName },
    });
    if (error || !created.user)
      throw new Error(/already/i.test(error?.message ?? "") ? "EMAIL_TAKEN" : "USER_CREATE_FAILED");
    const userId = created.user.id;
    // Role, profile and unit link are written as the signed-in admin, so the audit log names the real actor.
    const rollback = async (message: string) => {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw new Error(message);
    };
    const role = await context.supabase
      .from("user_roles")
      .insert({ user_id: userId, role: data.role, assigned_by: context.userId });
    if (role.error) await rollback(role.error.message);
    const profile = await context.supabase
      .from("profiles")
      .update({
        full_name: data.fullName,
        full_name_ar: data.fullNameAr || null,
        phone: data.phone || null,
        preferred_language: data.preferredLanguage,
      })
      .eq("id", userId);
    if (profile.error) await rollback(profile.error.message);
    if (data.role === "client" && data.unitId) {
      const link = await context.supabase.rpc("link_client_to_unit", {
        _client_id: userId,
        _unit_id: data.unitId,
      });
      if (link.error) await rollback(link.error.message);
    }
    return { success: true };
  });

export const updateManagedUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => profileSchema.extend({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const current = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", data.userId)
      .maybeSingle();
    fail(current.error);
    fail(
      (
        await context.supabase
          .from("profiles")
          .update({
            full_name: data.fullName,
            full_name_ar: data.fullNameAr || null,
            phone: data.phone || null,
            preferred_language: data.preferredLanguage,
          })
          .eq("id", data.userId)
      ).error,
    );
    if (current.data?.role !== data.role) {
      if (data.userId === context.userId) throw new Error("CANNOT_DEACTIVATE_SELF");
      if (current.data?.role === "client")
        fail(
          (await context.supabase.from("unit_clients").delete().eq("client_id", data.userId)).error,
        );
      const write = current.data
        ? await context.supabase
            .from("user_roles")
            .update({ role: data.role, assigned_by: context.userId })
            .eq("user_id", data.userId)
        : await context.supabase
            .from("user_roles")
            .insert({ user_id: data.userId, role: data.role, assigned_by: context.userId });
      fail(write.error); // the database refuses to demote the last active Super Admin
    }
    if (data.role === "client" && data.unitId)
      fail(
        (
          await context.supabase.rpc("link_client_to_unit", {
            _client_id: data.userId,
            _unit_id: data.unitId,
          })
        ).error,
      );
    return { success: true };
  });

export const setUserActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ userId: z.string().uuid(), active: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    // The database blocks self-deactivation and the last active Super Admin, in one atomic check.
    fail(
      (
        await context.supabase
          .from("profiles")
          .update({ active: data.active })
          .eq("id", data.userId)
      ).error,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // A ban stops sign-in and session renewal; data access is already cut off by the inactive profile.
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      ban_duration: data.active ? "none" : BAN_FOREVER,
    });
    if (error) throw new Error("SESSION_REVOKE_FAILED");
    return { success: true };
  });

export const softDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    fail(
      (
        await context.supabase
          .from("profiles")
          .update({ active: false, deleted_at: new Date().toISOString() })
          .eq("id", data.userId)
      ).error,
    );
    fail((await context.supabase.from("unit_clients").delete().eq("client_id", data.userId)).error);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      ban_duration: BAN_FOREVER,
    });
    if (error) throw new Error("SESSION_REVOKE_FAILED");
    return { success: true };
  });

export const resetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ userId: z.string().uuid(), password: passwordSchema }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      password: data.password,
    });
    if (error) throw new Error("PASSWORD_RESET_FAILED");
    // Recorded without the password itself.
    await supabaseAdmin.from("audit_logs").insert({
      actor_id: context.userId,
      entity_type: "auth_user",
      entity_id: data.userId,
      entity_key: data.userId,
      action: "password_reset",
    });
    return { success: true };
  });
