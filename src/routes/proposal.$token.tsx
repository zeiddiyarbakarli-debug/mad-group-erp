import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/lib/i18n";
import { fs, money, TIERS, useStudio } from "@/lib/studio";
import { visualUrl } from "@/components/studio/visuals";

export const Route = createFileRoute("/proposal/$token")({
  head: () => ({
    meta: [{ title: "Proposal | MAD Group" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: PublicProposal,
});

type Item = {
  item_code: string;
  description: string;
  unit: string;
  net_quantity: number;
  unit_price: number;
  total_price: number;
  tier: string | null;
  room_id: string | null;
  decision: string | null;
};
type Data = {
  revision: number;
  status: string;
  issued_at: string | null;
  project: {
    code: string;
    title: string;
    client_name: string | null;
    scope: string | null;
    tower: string | null;
    floor_label: string | null;
    gross_area_m2: number | null;
    style_notes: string | null;
    currency: "USD" | "SYP";
  };
  rooms: { id: string; name_ar: string; name_en: string | null; floor_area_m2: number }[];
  drawings: { drawing_number: string; title: string; revision: string; status: string }[];
  boq: Item[];
  total: number;
  overall: string | null;
  chosen_tier: string | null;
  open_flags: string[];
  visuals: { title: string; caption: string | null; path: string; is_generated: boolean }[];
  can_respond: boolean;
};

function PublicProposal() {
  const { token } = Route.useParams();
  const { s, language } = useStudio();
  const { setLanguage } = useLanguage();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["public-proposal", token],
    retry: false,
    queryFn: async () => {
      const { data, error } = await fs.rpc("fs_public_proposal", { _token: token });
      if (error) throw error;
      return (data ?? null) as Data | null;
    },
  });
  const d = q.data;
  const cur = d?.project.currency ?? "USD";

  const respond = async (
    code: string,
    decision: "approved" | "rejected" | "alternative_requested",
  ) => {
    setBusy(true);
    const { data, error } = await fs.rpc("fs_client_respond", {
      _token: token,
      _item_code: code,
      _decision: decision,
      _comment: comment,
      _name: name,
    });
    setBusy(false);
    if (error || data !== true) toast.error(s("failed"));
    else {
      toast.success(s("sent"));
      void qc.invalidateQueries({ queryKey: ["public-proposal", token] });
    }
  };

  const shell = (body: React.ReactNode) => (
    <div className="min-h-screen bg-background px-4 py-8" dir={language === "ar" ? "rtl" : "ltr"}>
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <BrandLogo tone="color" className="h-7 w-auto" />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setLanguage(language === "ar" ? "en" : "ar")}
          >
            {language === "ar" ? "English" : "العربية"}
          </Button>
        </div>
        {body}
      </div>
    </div>
  );

  if (q.isLoading) return shell(<p className="text-sm text-muted-foreground">…</p>);
  if (!d)
    return shell(
      <p className="card-surface p-8 text-center text-sm" role="alert">
        {s("linkInvalid")}
      </p>,
    );

  const p = d.project;
  const baseTotal = d.boq.filter((i) => !i.tier).reduce((a, i) => a + Number(i.total_price), 0);
  const tierList = TIERS.filter((x) => d.boq.some((i) => i.tier === x)).map((x) => ({
    tier: x,
    total:
      baseTotal + d.boq.filter((i) => i.tier === x).reduce((a, i) => a + Number(i.total_price), 0),
  }));
  const roomName = (id: string | null) => {
    const r = d.rooms.find((x) => x.id === id);
    return r ? (language === "ar" ? r.name_ar : r.name_en || r.name_ar) : null;
  };

  return shell(
    <article className="card-surface grid gap-8 bg-white p-6 sm:p-10">
      <div>
        <p className="numeric text-xs text-muted-foreground" dir="ltr">
          {p.code} · R{d.revision}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {s("proposalFor")} {p.client_name || p.title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {[
            p.title,
            p.tower,
            p.floor_label,
            p.gross_area_m2 ? `${p.gross_area_m2} m²` : null,
            p.scope ? s(`sc_${p.scope}`) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {p.style_notes && <p className="text-sm leading-7">{p.style_notes}</p>}
      {d.visuals.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {d.visuals.map((v) => (
            <figure key={v.path}>
              <img
                src={visualUrl(v.path)}
                alt={v.title}
                loading="lazy"
                className="aspect-[4/3] w-full rounded-md object-cover"
              />
              <figcaption className="mt-1 text-xs text-muted-foreground">
                {v.title}
                {v.is_generated ? ` · ${s("illustrative")}` : ""}
                {v.caption ? ` — ${v.caption}` : ""}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {d.rooms.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("roomsSection")}
          </h2>
          <ul className="text-sm">
            {d.rooms.map((r) => (
              <li key={r.id} className="flex justify-between border-b py-1.5">
                <span>{language === "ar" ? r.name_ar : r.name_en || r.name_ar}</span>
                <span className="numeric" dir="ltr">
                  {r.floor_area_m2} m²
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.drawings.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("drawingsSection")}
          </h2>
          <ul className="text-sm">
            {d.drawings.map((x) => (
              <li
                key={x.drawing_number + x.revision}
                className="flex justify-between border-b py-1.5"
              >
                <span>
                  <span className="numeric" dir="ltr">
                    {x.drawing_number} · {x.revision}
                  </span>{" "}
                  {x.title}
                </span>
                <span className="text-xs text-muted-foreground">{s(`ds_${x.status}`)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.boq.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("boqSection")}
          </h2>
          <ul className="grid gap-3">
            {d.boq.map((i) => (
              <li key={i.item_code} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{i.description}</span>
                  <span className="numeric" dir="ltr">
                    {Number(i.total_price) > 0 ? money(Number(i.total_price), cur, language) : "—"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="numeric" dir="ltr">
                    {i.item_code}
                  </span>{" "}
                  ·{" "}
                  <span className="numeric" dir="ltr">
                    {Number(i.net_quantity).toFixed(2)} {i.unit}
                  </span>
                  {roomName(i.room_id) ? ` · ${roomName(i.room_id)}` : ""}
                  {i.tier ? ` · ${s(`tier_${i.tier}`)}` : ""}
                </p>
                {i.decision && (
                  <p className="mt-2 text-xs font-medium">
                    {s("yourDecision")}: {s(`dec_${i.decision}`)}
                  </p>
                )}
                {d.can_respond && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void respond(i.item_code, "approved")}
                    >
                      {s("dec_approved")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void respond(i.item_code, "alternative_requested")}
                    >
                      {s("dec_alternative_requested")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void respond(i.item_code, "rejected")}
                    >
                      {s("dec_rejected")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {tierList.length > 0 ? (
            <div className="mt-6 grid gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {s("tierCompare")}
              </h3>
              <p className="flex justify-between text-xs text-muted-foreground">
                <span>{s("tierBase")}</span>
                <span className="numeric" dir="ltr">
                  {money(baseTotal, cur, language)}
                </span>
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                {tierList.map((x) => (
                  <div
                    key={x.tier}
                    className={`rounded-md border p-3 text-sm ${d.chosen_tier === x.tier ? "border-foreground" : ""}`}
                  >
                    <p className="font-medium">{s(`tier_${x.tier}`)}</p>
                    <p className="numeric mt-1 text-lg font-semibold" dir="ltr">
                      {money(x.total, cur, language)}
                    </p>
                    {d.chosen_tier === x.tier ? (
                      <p className="mt-2 text-xs font-medium">{s("chosenTier")}</p>
                    ) : (
                      d.can_respond && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-2"
                          disabled={busy}
                          onClick={() => void respond(`__tier__${x.tier}`, "approved")}
                        >
                          {s("chooseTier")}
                        </Button>
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-4 flex justify-between text-sm font-semibold">
              <span>{s("total")}</span>
              <span className="numeric" dir="ltr">
                {money(Number(d.total), cur, language)}
              </span>
            </p>
          )}
        </section>
      )}
      {d.open_flags.length > 0 && (
        <section className="rounded-md border p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("openFlags")}
          </h2>
          <ul className="list-disc ps-5 text-sm">
            {d.open_flags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>
      )}
      {d.can_respond ? (
        <section className="grid gap-3 rounded-md border bg-muted/40 p-4">
          <Input
            placeholder={s("yourName")}
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
          <Textarea
            placeholder={s("yourComment")}
            value={comment}
            maxLength={1000}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy} onClick={() => void respond("__all__", "approved")}>
              {s("approveAll")}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void respond("__all__", "alternative_requested")}
            >
              {s("dec_alternative_requested")}
            </Button>
            {d.overall && (
              <span className="text-xs font-medium">
                {s("yourDecision")}: {s(`dec_${d.overall}`)}
              </span>
            )}
          </div>
        </section>
      ) : (
        <p className="text-xs text-muted-foreground">{s("readOnly")}</p>
      )}
      <p className="text-[11px] text-muted-foreground">{s("publicNote")}</p>
    </article>,
  );
}
