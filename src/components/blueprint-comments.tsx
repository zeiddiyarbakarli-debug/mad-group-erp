import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { errorKey, type NameRow } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

/** Comment thread of one blueprint. Internal comments never reach a client: the backend filters them out. */
export function BlueprintComments({
  blueprintId,
  canWrite,
}: {
  blueprintId: string;
  canWrite: boolean;
}) {
  const { t, language, localize } = useLanguage();
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const staff = role !== null && role !== "client" && role !== "contractor" && role !== "craftsman";
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const query = useQuery({
    queryKey: ["blueprint-comments", blueprintId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("blueprint_comments")
        .select("*")
        .eq("blueprint_id", blueprintId)
        .order("created_at")
        .limit(200);
      if (error) throw error;
      const ids = [...new Set(data.map((comment) => comment.author_id))];
      const names = ids.length
        ? await supabase.rpc("display_names", { _ids: ids })
        : { data: [] as NameRow[], error: null };
      if (names.error) throw names.error;
      return { comments: data, names: (names.data ?? []) as NameRow[] };
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("NOT_ALLOWED");
      const { error } = await supabase.from("blueprint_comments").insert({
        blueprint_id: blueprintId,
        author_id: user.id,
        body: body.trim(),
        is_internal: staff && internal,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setBody("");
      void queryClient.invalidateQueries({ queryKey: ["blueprint-comments", blueprintId] });
    },
    onError: (error) => toast.error(t(errorKey(error))),
  });
  const nameOf = (id: string) => {
    const row = query.data?.names.find((item) => item.id === id);
    return row ? localize(row.full_name_ar, row.full_name) : "—";
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (body.trim().length > 0) add.mutate();
  };

  return (
    <section aria-label={t("comments")} className="mt-3 rounded-md border bg-background/60 p-3">
      <h4 className="text-xs font-semibold">{t("comments")}</h4>
      {query.isLoading ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : query.isError ? (
        <div
          className="mt-3 flex items-center justify-between gap-3 text-xs text-destructive"
          role="alert"
        >
          <span>{t("error")}</span>
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
            {t("retry")}
          </Button>
        </div>
      ) : query.data && query.data.comments.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">{t("noComments")}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {query.data?.comments.map((comment) => (
            <li key={comment.id} className="text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{nameOf(comment.author_id)}</span>
                <span className="numeric text-[10px] text-muted-foreground">
                  {formatDateTime(comment.created_at, language)}
                </span>
                {comment.is_internal && (
                  <span className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    <Lock className="size-2.5" />
                    {t("internal")}
                  </span>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap leading-6 text-foreground/85">
                {comment.body}
              </p>
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <form onSubmit={submit} className="mt-3 space-y-2">
          <Label htmlFor={`comment-${blueprintId}`} className="sr-only">
            {t("addComment")}
          </Label>
          <Textarea
            id={`comment-${blueprintId}`}
            value={body}
            maxLength={2000}
            rows={2}
            placeholder={t("commentPlaceholder")}
            onChange={(event) => setBody(event.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {staff ? (
              <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <Switch checked={internal} onCheckedChange={setInternal} />
                {t("internalComment")}
              </label>
            ) : (
              <span />
            )}
            <Button type="submit" size="sm" disabled={add.isPending || body.trim().length === 0}>
              <Send className="size-3.5 rtl:-scale-x-100" />
              {add.isPending ? t("saving") : t("addComment")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
