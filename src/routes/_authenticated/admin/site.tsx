import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { errorKey } from "@/lib/db";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/admin/site")({ component: SiteTab });

type Row = { key: string; section: string; sort: number; ar: string; en: string };

const sectionLabels: Record<string, TranslationKey> = {
  hero: "sectionHero",
  services: "sectionServices",
  process: "sectionProcess",
  projects: "sectionProjects",
  contact: "sectionContact",
};

// The generated Supabase types do not include site_content, so the table is untyped here.
const table = () => (supabase as unknown as { from: (name: string) => any }).from("site_content");

function SiteTab() {
  const { t } = useLanguage();
  const query = useQuery({
    queryKey: ["admin", "site-content"],
    queryFn: async () => {
      const { data, error } = await table().select("key,section,sort,ar,en").order("sort");
      if (error) throw error;
      return data as Row[];
    },
  });
  const rows = query.data ?? [];
  const sections = Object.keys(sectionLabels).filter((s) => rows.some((r) => r.section === s));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t("websiteContentHint")}</p>
        <Button asChild variant="outline" size="sm">
          <a href="/site.html" target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" aria-hidden />
            {t("openWebsite")}
          </a>
        </Button>
      </div>
      {sections.map((section) => (
        <section key={section} className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">{t(sectionLabels[section]!)}</h2>
          {rows
            .filter((r) => r.section === section)
            .map((row) => (
              <ContentRow key={row.key} row={row} />
            ))}
        </section>
      ))}
    </div>
  );
}

function ContentRow({ row }: { row: Row }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [ar, setAr] = useState(row.ar);
  const [en, setEn] = useState(row.en);
  const [busy, setBusy] = useState(false);
  const dirty = ar !== row.ar || en !== row.en;
  const save = async () => {
    setBusy(true);
    const { error } = await table().update({ ar, en }).eq("key", row.key);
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
