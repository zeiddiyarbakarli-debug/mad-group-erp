import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const credentialsSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(10).max(128),
});

export const getBootstrapStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { count, error } = await supabaseAdmin.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role", "super_admin");
  if (error) throw new Error("Setup status is unavailable");
  return { available: (count ?? 0) === 0 };
});

export const bootstrapSuperAdmin = createServerFn({ method: "POST" })
  .inputValidator((data) => credentialsSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error: statusError } = await supabaseAdmin.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role", "super_admin");
    if (statusError || (count ?? 0) > 0) throw new Error("Initial setup is already complete");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName, full_name_ar: data.fullName },
    });
    if (error || !created.user) throw new Error("The administrator account could not be created");
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({ user_id: created.user.id, role: "super_admin" });
    if (roleError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw new Error("The administrator role could not be assigned");
    }
    return { success: true };
  });

const createUserSchema = credentialsSchema.extend({
  role: z.enum(["super_admin", "accountant", "engineering_supervisor", "site_engineer", "contractor", "craftsman", "client"]),
  unitId: z.string().uuid().optional(),
});

export const createManagedUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => createUserSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: ownRole, error: permissionError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId).single();
    if (permissionError || ownRole?.role !== "super_admin") throw new Error("Only a Super Admin can create users");
    if (data.role === "client" && !data.unitId) throw new Error("A client must be linked to a unit");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName, full_name_ar: data.fullName },
    });
    if (error || !created.user) throw new Error("The user could not be created. Check the email and password.");
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({ user_id: created.user.id, role: data.role, assigned_by: context.userId });
    if (roleError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw new Error("The role could not be assigned");
    }
    if (data.role === "client" && data.unitId) {
      const { error: linkError } = await supabaseAdmin.from("unit_clients").insert({ unit_id: data.unitId, client_id: created.user.id, linked_by: context.userId });
      if (linkError) {
        await supabaseAdmin.auth.admin.deleteUser(created.user.id);
        throw new Error("The unit may already be linked to another client");
      }
      await supabaseAdmin.from("payments").update({ client_id: created.user.id }).eq("unit_id", data.unitId).is("client_id", null);
    }
    return { success: true };
  });
