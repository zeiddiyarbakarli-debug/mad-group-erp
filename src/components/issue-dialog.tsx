import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { NameRow } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { ISSUE_NOTE_MAX, validateIssueNote } from "@/lib/workflow";
import { StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

/** Reporting an issue always needs a short note; the backend refuses the status change without it. */
export function IssueDialog({
  task,
  onClose,
  onSubmit,
}: {
  task: { id: string; title: string } | null;
  onClose: () => void;
  onSubmit: (taskId: string, note: string) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (task) {
      setNote("");
      setTouched(false);
    }
  }, [task]);
  const state = validateIssueNote(note);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!task || state !== "ok") return;
    setSending(true);
    const ok = await onSubmit(task.id, note.trim());
    setSending(false);
    if (ok) onClose();
  };
  return (
    <Dialog
      open={!!task}
      onOpenChange={(open) => {
        if (!open && !sending) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("reportIssue")}</DialogTitle>
          <DialogDescription>{task?.title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-3" noValidate>
          <Label htmlFor="issue-note">{t("issueNote")}</Label>
          <Textarea
            id="issue-note"
            autoFocus
            rows={4}
            maxLength={ISSUE_NOTE_MAX}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            aria-invalid={touched && state !== "ok"}
            aria-describedby="issue-note-help"
          />
          <p
            id="issue-note-help"
            className={
              touched && state !== "ok"
                ? "text-xs text-destructive"
                : "text-xs text-muted-foreground"
            }
            role={touched && state !== "ok" ? "alert" : undefined}
          >
            {t("errIssueNote")}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={onClose}
              disabled={sending}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" className="min-h-11" disabled={sending}>
              {sending ? t("saving") : t("reportIssue")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Read-only progress history of a task: who changed the status, when, and their note. */
export function TaskHistory({ taskId }: { taskId: string }) {
  const { t, language, localize } = useLanguage();
  const query = useQuery({
    queryKey: ["task-activity", taskId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_activity")
        .select("*")
        .eq("task_id", taskId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      const ids = [...new Set(data.flatMap((entry) => (entry.author_id ? [entry.author_id] : [])))];
      const names = ids.length
        ? await supabase.rpc("display_names", { _ids: ids })
        : { data: [] as NameRow[], error: null };
      return { entries: data, names: (names.data ?? []) as NameRow[] };
    },
  });
  if (query.isLoading) return <Skeleton className="mt-3 h-12" />;
  if (query.isError)
    return (
      <p className="mt-3 text-xs text-destructive" role="alert">
        {t("error")}
      </p>
    );
  if (!query.data || query.data.entries.length === 0)
    return <p className="mt-3 text-xs text-muted-foreground">{t("noHistory")}</p>;
  return (
    <ol className="mt-3 space-y-2 border-s ps-3">
      {query.data.entries.map((entry) => {
        const author = query.data.names.find((item) => item.id === entry.author_id);
        return (
          <li key={entry.id} className="text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={entry.new_status} />
              <span className="font-medium">
                {author ? localize(author.full_name_ar, author.full_name) : "—"}
              </span>
              <span className="numeric text-[10px] text-muted-foreground">
                {formatDateTime(entry.created_at, language)}
              </span>
            </div>
            {entry.note && (
              <p className="mt-1 whitespace-pre-wrap leading-5 text-foreground/85">{entry.note}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
