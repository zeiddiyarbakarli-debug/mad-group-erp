import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Every admin action re-checks, on the server, that the caller is an active Super Admin. */
export async function assertSuperAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (error || data !== true) throw new Error("NOT_ALLOWED");
}

export const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};
