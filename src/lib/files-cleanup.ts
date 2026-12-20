import { supabase } from "@/integrations/supabase/client";

/** Removes a stored file after its record was deleted. If removal fails, the path stays in the cleanup queue for a retry. */
export async function cleanupFile(
  bucket: "project-files" | "site-photos",
  path: string | null | undefined,
) {
  if (!path) return true;
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) return false;
  await supabase.from("file_cleanup_queue").delete().eq("bucket", bucket).eq("path", path);
  return true;
}
