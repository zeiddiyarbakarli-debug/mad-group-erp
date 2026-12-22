import type { ReactNode } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useStudio } from "@/lib/studio";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

export function TextIn({
  label,
  value,
  onChange,
  type = "text",
  ltr,
  className,
}: {
  label: string;
  value: string | number | null | undefined;
  onChange: (v: string) => void;
  type?: string;
  ltr?: boolean;
  className?: string;
}) {
  return (
    <Field label={label} {...(className ? { className } : {})}>
      <Input
        type={type}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        {...(ltr || type === "number" || type === "date" || type === "url" ? { dir: "ltr" } : {})}
      />
    </Field>
  );
}

export function AreaIn({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null | undefined;
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label} className="sm:col-span-2">
      <Textarea rows={3} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function Pick({
  label,
  value,
  onChange,
  options,
  none,
  className,
}: {
  label: string;
  value: string | null | undefined;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  none?: string;
  className?: string;
}) {
  const NONE = "__none";
  return (
    <Field label={label} {...(className ? { className } : {})}>
      <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {none !== undefined && <SelectItem value={NONE}>{none || "—"}</SelectItem>}
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/** Runs a database write, reports the result and refreshes the listed query keys. */
export function useRun(keys: unknown[][]) {
  const qc = useQueryClient();
  const { s } = useStudio();
  return async (
    job: () => PromiseLike<{ error: { message?: string } | null }>,
    okMessage = true,
  ) => {
    const { error } = await job();
    if (error) {
      toast.error(
        error.message && /immutable|approved|currency|reason|cannot be deleted/i.test(error.message)
          ? error.message
          : s("failed"),
      );
      return false;
    }
    keys.forEach((key) => void qc.invalidateQueries({ queryKey: key }));
    if (okMessage) toast.success(s("saved"));
    return true;
  };
}

export function Empty({ text }: { text: string }) {
  return <p className="card-surface p-8 text-center text-sm text-muted-foreground">{text}</p>;
}
