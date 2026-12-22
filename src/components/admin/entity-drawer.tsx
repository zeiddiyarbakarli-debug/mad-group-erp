import { useEffect, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ZodType } from "zod";
import { translationKeys, useLanguage, type TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type Field = {
  name: string;
  label: TranslationKey;
  type?: "text" | "textarea" | "number" | "date" | "select" | "switch" | "password" | "email";
  options?: { value: string; label: string }[];
  optional?: boolean;
  dir?: "rtl" | "ltr";
  section?: TranslationKey;
  half?: boolean;
  disabled?: boolean;
  hint?: TranslationKey;
  step?: string;
};
type Values = Record<string, unknown>;
const keySet = new Set<string>(translationKeys);

/** Shared create / edit drawer: grouped fields, validation, and a visible unsaved-changes state. */
export function EntityDrawer({
  open,
  onOpenChange,
  title,
  description,
  fields,
  schema,
  defaults,
  onSubmit,
  saving,
  submitLabel,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fields: Field[];
  schema: ZodType;
  defaults: Values;
  onSubmit: (values: Values) => void | Promise<void>;
  saving?: boolean;
  submitLabel?: string;
  children?: ReactNode;
}) {
  const { t, language } = useLanguage();
  const form = useForm<Values>({
    resolver: zodResolver(schema as never) as never,
    defaultValues: defaults,
  });
  const { reset } = form;
  useEffect(() => {
    if (open) reset(defaults); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, reset]);
  const errors = form.formState.errors;
  const message = (name: string) => {
    const raw = errors[name]?.message;
    if (!raw) return null;
    const text = String(raw);
    return t(keySet.has(text) ? (text as TranslationKey) : "vInvalid");
  };
  const sections = [...new Set(fields.map((field) => field.section))];
  const control = (field: Field) => {
    const id = `field-${field.name}`;
    const invalid = !!errors[field.name];
    if (field.type === "select")
      return (
        <Controller
          control={form.control}
          name={field.name}
          render={({ field: input }) => (
            <Select
              value={
                input.value === null || input.value === undefined || input.value === ""
                  ? field.optional
                    ? "_none"
                    : ""
                  : String(input.value)
              }
              onValueChange={(value) => input.onChange(value === "_none" ? null : value)}
              disabled={!!field.disabled}
            >
              <SelectTrigger id={id} aria-invalid={invalid} className="h-10">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {field.optional && <SelectItem value="_none">—</SelectItem>}
                {field.options?.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      );
    if (field.type === "switch")
      return (
        <Controller
          control={form.control}
          name={field.name}
          render={({ field: input }) => (
            <div className="flex h-10 items-center">
              <Switch
                id={id}
                checked={!!input.value}
                onCheckedChange={input.onChange}
                disabled={!!field.disabled}
              />
            </div>
          )}
        />
      );
    if (field.type === "textarea")
      return (
        <Textarea
          id={id}
          rows={3}
          dir={field.dir}
          aria-invalid={invalid}
          disabled={!!field.disabled}
          {...form.register(field.name)}
        />
      );
    return (
      <Input
        id={id}
        type={field.type === "number" ? "number" : (field.type ?? "text")}
        inputMode={field.type === "number" ? "decimal" : undefined}
        step={field.type === "number" ? (field.step ?? "any") : undefined}
        dir={
          field.dir ??
          (field.type === "number" ||
          field.type === "date" ||
          field.type === "email" ||
          field.type === "password"
            ? "ltr"
            : undefined)
        }
        autoComplete={field.type === "password" ? "new-password" : "off"}
        aria-invalid={invalid}
        disabled={!!field.disabled}
        className={cn("h-10", field.type === "number" && "numeric")}
        {...form.register(field.name)}
      />
    );
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
    >
      <SheetContent
        side={language === "ar" ? "left" : "right"}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-lg"
      >
        <SheetHeader className="border-b p-5 pe-12 text-start">
          <SheetTitle className="text-base">{title}</SheetTitle>
          <SheetDescription>{description ?? t("formHint")}</SheetDescription>
        </SheetHeader>
        <form
          onSubmit={(event) =>
            void form.handleSubmit(async (values) => {
              await onSubmit(values);
            })(event)
          }
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
            {sections.map((section) => (
              <fieldset key={section ?? "main"} className="space-y-4">
                {section && (
                  <legend className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {t(section)}
                  </legend>
                )}
                <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                  {fields
                    .filter((field) => field.section === section)
                    .map((field) => (
                      <div
                        key={field.name}
                        className={cn("space-y-1.5", field.half ? "col-span-1" : "col-span-2")}
                      >
                        <Label htmlFor={`field-${field.name}`}>{t(field.label)}</Label>
                        {control(field)}
                        {message(field.name) ? (
                          <p className="text-[11px] text-destructive" role="alert">
                            {message(field.name)}
                          </p>
                        ) : field.hint ? (
                          <p className="text-[11px] text-muted-foreground">{t(field.hint)}</p>
                        ) : null}
                      </div>
                    ))}
                </div>
              </fieldset>
            ))}
            {children}
          </div>
          <div className="flex items-center justify-between gap-3 border-t p-4">
            <p className="text-[11px] text-muted-foreground" aria-live="polite">
              {form.formState.isDirty ? t("unsavedChanges") : ""}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={!!saving}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={!!saving}>
                {saving ? t("saving") : (submitLabel ?? t("save"))}
              </Button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
