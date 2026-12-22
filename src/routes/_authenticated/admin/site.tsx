import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { errorKey } from "@/lib/db";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ConfirmDrawer } from "@/components/admin/confirm-drawer";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/admin/site")({ component: SiteTab });

// The generated Supabase types do not include these tables, so they are untyped here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => (supabase as unknown as { from: (n: string) => any }).from(name);

type Kind = "service" | "why" | "step" | "project" | "faq";
type Panel = "texts" | "inquiries" | Kind;

const panels: { id: Panel; label: TranslationKey }[] = [
  { id: "texts", label: "siteTexts" },
  { id: "service", label: "siteServices" },
  { id: "why", label: "siteWhy" },
  { id: "step", label: "siteSteps" },
  { id: "project", label: "siteProjectsList" },
  { id: "faq", label: "siteFaq" },
  { id: "inquiries", label: "siteInquiries" },
];

function SiteTab() {
  const { t } = useLanguage();
  const [panel, setPanel] = useState<Panel>("texts");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t("websiteContentHint")}</p>
        <Button asChild variant="outline" size="sm">
          <a href="/site.html" target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" aria-hidden />
            {t("openWebsite")}
          </a>
        </Button>
      </div>
      <div
        role="tablist"
        className="flex gap-x-0.5 overflow-x-auto border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {panels.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={panel === p.id}
            onClick={() => setPanel(p.id)}
            className={cn(
              "-mb-px min-h-10 whitespace-nowrap border-b-2 px-3 text-xs font-medium transition-colors",
              panel === p.id
                ? "border-brass-deep text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(p.label)}
          </button>
        ))}
      </div>
      {panel === "texts" ? (
        <TextsPanel />
      ) : panel === "inquiries" ? (
        <InquiriesPanel />
      ) : (
        <ItemsPanel key={panel} kind={panel} />
      )}
    </div>
  );
}

/* ---------- plain texts ---------- */

type TextRow = { key: string; section: string; sort: number; ar: string; en: string };

const sectionLabels: Record<string, TranslationKey> = {
  nav: "sectionNav",
  hero: "sectionHero",
  about: "sectionAbout",
  services: "sectionServices",
  why: "sectionWhy",
  process: "sectionProcess",
  projects: "sectionProjects",
  portal: "sectionPortal",
  faq: "sectionFaq",
  contact: "sectionContact",
  footer: "sectionFooter",
};

function TextsPanel() {
  const { t } = useLanguage();
  const query = useQuery({
    queryKey: ["admin", "site-content"],
    queryFn: async () => {
      const { data, error } = await table("site_content")
        .select("key,section,sort,ar,en")
        .order("sort");
      if (error) throw error;
      return data as TextRow[];
    },
  });
  const rows = query.data ?? [];
  const sections = Object.keys(sectionLabels).filter((s) => rows.some((r) => r.section === s));
  return (
    <div className="flex flex-col gap-6">
      {sections.map((section) => (
        <section key={section} className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">{t(sectionLabels[section]!)}</h2>
          {rows
            .filter((r) => r.section === section)
            .map((row) => (
              <TextRowEditor key={row.key} row={row} />
            ))}
        </section>
      ))}
    </div>
  );
}

function TextRowEditor({ row }: { row: TextRow }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [ar, setAr] = useState(row.ar);
  const [en, setEn] = useState(row.en);
  const [busy, setBusy] = useState(false);
  const dirty = ar !== row.ar || en !== row.en;
  const save = async () => {
    setBusy(true);
    const { error } = await table("site_content").update({ ar, en }).eq("key", row.key);
    setBusy(false);
    if (error) {
      toast.error(t(errorKey(error)));
      return;
    }
    toast.success(t("saved"));
    await queryClient.invalidateQueries({ queryKey: ["admin", "site-content"] });
  };
  const rowsFor = (value: string) => Math.min(5, Math.max(1, Math.ceil(value.length / 60)));
  return (
    <div className="card-surface flex flex-col gap-3 p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${row.key}-ar`}>{t("arabicText")}</Label>
          <Textarea
            id={`${row.key}-ar`}
            dir="rtl"
            rows={rowsFor(ar)}
            value={ar}
            onChange={(e) => setAr(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${row.key}-en`}>{t("englishText")}</Label>
          <Textarea
            id={`${row.key}-en`}
            dir="ltr"
            rows={rowsFor(en)}
            value={en}
            onChange={(e) => setEn(e.target.value)}
          />
        </div>
      </div>
      {dirty && (
        <div className="flex justify-end">
          <Button size="sm" onClick={save} disabled={busy}>
            {t("save")}
          </Button>
        </div>
      )}
    </div>
  );
}

/* ---------- lists: services, steps, projects ---------- */

type Item = {
  id: string;
  kind: Kind;
  sort: number;
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
  tag_ar: string;
  tag_en: string;
  loc_ar: string;
  loc_en: string;
  icon: string;
  image_url: string | null;
  published: boolean;
};

const serviceIcons: { id: string; label: TranslationKey }[] = [
  { id: "building", label: "iconBuilding" },
  { id: "home", label: "iconHome" },
  { id: "clipboard", label: "iconClipboard" },
  { id: "tools", label: "iconTools" },
  { id: "key", label: "iconKey" },
  { id: "pencil", label: "iconPencil" },
];
const projectIcons: { id: string; label: TranslationKey }[] = [
  { id: "tower", label: "iconTower" },
  { id: "complex", label: "iconComplex" },
];
const addLabel: Record<Kind, TranslationKey> = {
  service: "addService",
  why: "addWhy",
  step: "addStep",
  project: "addProject",
  faq: "addFaq",
};

function ItemsPanel({ kind }: { kind: Kind }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const key = ["admin", "site-items", kind];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await table("site_items")
        .select("*")
        .eq("kind", kind)
        .order("sort", { ascending: true });
      if (error) throw error;
      return data as Item[];
    },
  });
  const items = query.data ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const add = async () => {
    const next = items.reduce((m, i) => Math.max(m, i.sort), 0) + 1;
    const icon = kind === "project" ? "tower" : "building";
    const { error } = await table("site_items").insert({ kind, sort: next, icon });
    if (error) return void toast.error(t(errorKey(error)));
    await refresh();
  };
  const swap = async (a: Item, b: Item) => {
    const first = await table("site_items").update({ sort: b.sort }).eq("id", a.id);
    const second = await table("site_items").update({ sort: a.sort }).eq("id", b.id);
    const error = first.error ?? second.error;
    if (error) toast.error(t(errorKey(error)));
    await refresh();
  };
  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 && !query.isLoading && (
        <p className="text-sm text-muted-foreground">{t("noItemsYet")}</p>
      )}
      {items.map((item, index) => (
        <ItemEditor
          key={item.id}
          item={item}
          onChanged={refresh}
          onUp={index > 0 ? () => swap(item, items[index - 1]!) : undefined}
          onDown={index < items.length - 1 ? () => swap(item, items[index + 1]!) : undefined}
        />
      ))}
      <div>
        <Button variant="outline" size="sm" onClick={add}>
          <Plus className="size-4" aria-hidden />
          {t(addLabel[kind])}
        </Button>
      </div>
    </div>
  );
}

function ItemEditor({
  item,
  onChanged,
  onUp,
  onDown,
}: {
  item: Item;
  onChanged: () => Promise<unknown>;
  onUp?: (() => void) | undefined;
  onDown?: (() => void) | undefined;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(item);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const fields: (keyof Item)[] = [
    "title_ar",
    "title_en",
    "body_ar",
    "body_en",
    "tag_ar",
    "tag_en",
    "loc_ar",
    "loc_en",
    "icon",
    "image_url",
    "published",
  ];
  const dirty = fields.some((f) => draft[f] !== item[f]);
  const set = <K extends keyof Item>(k: K, v: Item[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const save = async () => {
    setBusy(true);
    const patch = Object.fromEntries(fields.map((f) => [f, draft[f]]));
    const { error } = await table("site_items").update(patch).eq("id", item.id);
    setBusy(false);
    if (error) return void toast.error(t(errorKey(error)));
    toast.success(t("saved"));
    await onChanged();
  };
  const remove = async () => {
    setBusy(true);
    const { error } = await table("site_items").delete().eq("id", item.id);
    setBusy(false);
    setDeleting(false);
    if (error) return void toast.error(t(errorKey(error)));
    await onChanged();
  };
  const upload = async (file: File) => {
    const ext =
      file.name
        .split(".")
        .pop()
        ?.toLowerCase()
        .replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${item.kind}/${item.id}-${Date.now()}.${ext}`;
    setBusy(true);
    const { error } = await supabase.storage.from("site-media").upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    setBusy(false);
    if (error) return void toast.error(t(errorKey(error)));
    set("image_url", supabase.storage.from("site-media").getPublicUrl(path).data.publicUrl);
  };
  const icons = item.kind === "project" ? projectIcons : serviceIcons;
  const isStep = item.kind === "step" || item.kind === "why" || item.kind === "faq";
  const isProject = item.kind === "project";
  const text = (
    id: string,
    label: TranslationKey,
    k: keyof Item,
    dir: "rtl" | "ltr",
    area = false,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${item.id}-${id}`}>{t(label)}</Label>
      {area ? (
        <Textarea
          id={`${item.id}-${id}`}
          dir={dir}
          rows={3}
          value={String(draft[k] ?? "")}
          onChange={(e) => set(k, e.target.value as never)}
        />
      ) : (
        <Input
          id={`${item.id}-${id}`}
          dir={dir}
          value={String(draft[k] ?? "")}
          onChange={(e) => set(k, e.target.value as never)}
        />
      )}
    </div>
  );
  return (
    <div className="card-surface flex flex-col gap-4 p-4">
      <div className="grid gap-3 md:grid-cols-2">
        {text("tar", "titleAr", "title_ar", "rtl")}
        {text("ten", "titleEn", "title_en", "ltr")}
        {!isProject && text("bar", "bodyAr", "body_ar", "rtl", true)}
        {!isProject && text("ben", "bodyEn", "body_en", "ltr", true)}
        {(isProject || item.kind === "service") && text("gar", "tagAr", "tag_ar", "rtl")}
        {(isProject || item.kind === "service") && text("gen", "tagEn", "tag_en", "ltr")}
        {isProject && text("lar", "locAr", "loc_ar", "rtl")}
        {isProject && text("len", "locEn", "loc_en", "ltr")}
      </div>
      {!isStep && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label>{t("iconLabel")}</Label>
            <Select value={draft.icon} onValueChange={(v) => set("icon", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {icons.map((i) => (
                  <SelectItem key={i.id} value={i.id}>
                    {t(i.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isProject && (
            <div className="flex flex-col gap-1.5">
              <Label>{t("imageLabel")}</Label>
              <div className="flex items-center gap-3">
                {draft.image_url && (
                  <img
                    src={draft.image_url}
                    alt=""
                    className="h-12 w-20 rounded-md border object-cover"
                  />
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void upload(f);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus className="size-4" aria-hidden />
                  {t("upload")}
                </Button>
                {draft.image_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => set("image_url", null)}
                  >
                    {t("remove")}
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">{t("uploadImageHint")}</p>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <label className="flex items-center gap-2 text-xs">
          <Switch checked={draft.published} onCheckedChange={(v) => set("published", v)} />
          {t("showOnSite")}
        </label>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("moveUp")}
            disabled={!onUp}
            onClick={onUp}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("moveDown")}
            disabled={!onDown}
            onClick={onDown}
          >
            <ArrowDown className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("delete")}
            onClick={() => setDeleting(true)}
          >
            <Trash2 className="size-4" />
          </Button>
          {dirty && (
            <Button size="sm" onClick={save} disabled={busy}>
              {t("save")}
            </Button>
          )}
        </div>
      </div>
      <ConfirmDrawer
        open={deleting}
        onOpenChange={setDeleting}
        title={t("deleteItemTitle")}
        description={t("deleteItemDesc")}
        confirmLabel={t("delete")}
        onConfirm={remove}
        pending={busy}
      />
    </div>
  );
}

/* ---------- inquiries from the public contact form ---------- */

type Inquiry = {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  email: string | null;
  service: string | null;
  location: string | null;
  details: string;
  handled: boolean;
};

function InquiriesPanel() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<Inquiry | null>(null);
  const [busy, setBusy] = useState(false);
  const key = ["admin", "site-inquiries"];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await table("site_inquiries")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Inquiry[];
    },
  });
  const rows = query.data ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const toggle = async (row: Inquiry, handled: boolean) => {
    const { error } = await table("site_inquiries").update({ handled }).eq("id", row.id);
    if (error) return void toast.error(t(errorKey(error)));
    await refresh();
  };
  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const { error } = await table("site_inquiries").delete().eq("id", removing.id);
    setBusy(false);
    if (error) return void toast.error(t(errorKey(error)));
    setRemoving(null);
    await refresh();
  };
  return (
    <div className="flex flex-col gap-4">
      {rows.length === 0 && !query.isLoading && (
        <p className="text-sm text-muted-foreground">{t("inquiriesEmpty")}</p>
      )}
      {rows.map((row) => (
        <div key={row.id} className="card-surface flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <p className="font-medium">{row.name}</p>
              <p className="text-xs text-muted-foreground numeric" dir="ltr">
                {new Date(row.created_at).toLocaleString()}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor={"h-" + row.id} className="text-xs">
                {t("inquiryHandled")}
              </Label>
              <Switch
                id={"h-" + row.id}
                checked={row.handled}
                onCheckedChange={(v) => void toggle(row, v)}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("delete")}
                onClick={() => setRemoving(row)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <a
              href={"tel:" + row.phone}
              dir="ltr"
              className="numeric underline-offset-2 hover:underline"
            >
              {row.phone}
            </a>
            {row.email && (
              <a
                href={"mailto:" + row.email}
                dir="ltr"
                className="underline-offset-2 hover:underline"
              >
                {row.email}
              </a>
            )}
            {row.service && (
              <span className="text-muted-foreground">
                {t("inquiryService")}: {row.service}
              </span>
            )}
            {row.location && (
              <span className="text-muted-foreground">
                {t("inquiryLocation")}: {row.location}
              </span>
            )}
          </div>
          <p className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm">
            {row.details}
          </p>
        </div>
      ))}
      <ConfirmDrawer
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t("deleteItemTitle")}
        description={t("deleteItemDesc")}
        confirmLabel={t("delete")}
        onConfirm={remove}
        pending={busy}
      />
    </div>
  );
}
