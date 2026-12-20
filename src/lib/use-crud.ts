import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { errorKey, type TableName } from "@/lib/db";
import { useLanguage } from "@/lib/i18n";

/** Shared create / update / delete for admin screens. Every call goes through the signed-in user's access rules. */
export function useCrud(
  table: TableName,
  options: { idColumn?: string; extraKeys?: readonly string[] } = {},
) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const idColumn = options.idColumn ?? "id";
  const onSuccess = () => {
    for (const key of [
      "admin",
      "dashboard",
      "development",
      "finishing",
      "portal",
      "field",
      ...(options.extraKeys ?? []),
    ])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success(t("saved"));
  };
  const onError = (error: unknown) => {
    toast.error(t(errorKey(error)));
  };
  // The table name is dynamic, so the row shape is checked by each screen's form schema instead.
  const from = () => supabase.from(table as "projects");
  const create = useMutation({
    mutationFn: async (values: Record<string, unknown> | Record<string, unknown>[]) => {
      const { error } = await from().insert(values as never);
      if (error) throw error;
    },
    onSuccess,
    onError,
  });
  const update = useMutation({
    mutationFn: async ({ id, values }: { id: string; values: Record<string, unknown> }) => {
      const { error } = await from()
        .update(values as never)
        .eq(idColumn as "id", id);
      if (error) throw error;
    },
    onSuccess,
    onError,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await from()
        .delete()
        .eq(idColumn as "id", id);
      if (error) throw error;
    },
    onSuccess,
    onError,
  });
  return {
    create,
    update,
    remove,
    saving: create.isPending || update.isPending,
    removing: remove.isPending,
  };
}
