import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, Printer } from "lucide-react";
import { toast } from "sonner";
import {
  boqFlags,
  boqTotals,
  fs,
  money,
  printNode,
  downloadNodePdf,
  tierTotals,
  TIERS,
  useStudio,
  type FsBoq,
  type FsDrawing,
  type FsProject,
  type FsRoom,
  type FsVersion,
  type ProposalSnapshot,
} from "@/lib/studio";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, useRun } from "./kit";
import { Qr } from "./qr";
import { SharePanel, useShareData } from "./share";

export function useVersions(fsId: string) {
  return useQuery({
    queryKey: ["studio", "versions", fsId],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_proposal_versions")
        .select("*")
        .eq("fs_project_id", fsId)
        .order("revision", { ascending: false });
      if (error) throw error;
      return (data ?? []) as FsVersion[];
    },
  });
}

export function ProposalTab({
  project,
  rooms,
  drawings,
  boq,
  canWrite,
}: {
  project: FsProject;
  rooms: FsRoom[];
  drawings: FsDrawing[];
  boq: FsBoq[];
  canWrite: boolean;
}) {
  const { s, language } = useStudio();
  const versions = useVersions(project.id);
  const shares = useShareData(project.id);
  const run = useRun([
    ["studio", "versions", project.id],
    ["studio", "project", project.id],
    ["studio", "projects"],
    ["studio", "boq", project.id],
  ]);
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const docRef = useRef<HTMLDivElement>(null);
  const list = versions.data ?? [];
  const current = list.find((v) => v.id === selected) ?? list[0];
  const liveLink = (shares.data?.links ?? []).find(
    (l) => l.version_id === current?.id && !l.revoked_at,
  );
  const flags = boqFlags(boq);
  const totals = boqTotals(boq);
  const tt = tierTotals(boq);

  const checks = [
    { key: "r_property", ok: !!(project.title && project.unit_id && project.client_name) },
    { key: "r_rooms", ok: rooms.some((r) => r.floor_area_m2 != null) },
    { key: "r_drawings", ok: drawings.length > 0 },
    { key: "r_boq", ok: boq.length > 0 },
    { key: "r_prices", ok: boq.length > 0 && flags.noPrice === 0 },
    { key: "r_sources", ok: boq.length > 0 && flags.noSource === 0 },
    { key: "r_specs", ok: boq.length > 0 && flags.unconfirmed === 0 },
  ];
  const openFlags = checks.filter((c) => !c.ok).map((c) => s(c.key));

  const generate = async () => {
    const snapshot: ProposalSnapshot = {
      project,
      rooms,
      drawings,
      boq,
      totals: tt.hasTiers
        ? { cost: tt.baseCost, price: tt.basePrice, currency: project.currency }
        : { cost: totals.cost, price: totals.price, currency: project.currency },
      ...(tt.hasTiers ? { tiers: tt.tiers } : {}),
      open_flags: openFlags,
      generated_at: new Date().toISOString(),
    };
    const revision = (list[0]?.revision ?? 0) + 1;
    const ok = await run(() =>
      fs
        .from("fs_proposal_versions")
        .insert({ fs_project_id: project.id, revision, snapshot, note: note.trim() || null }),
    );
    if (ok) {
      setNote("");
      setSelected(null);
      await fs
        .from("fs_projects")
        .update({ status: "in_progress", stage: "proposal" })
        .eq("id", project.id)
        .in("status", ["intake", "in_progress"]);
    }
  };

  const setStatus = async (v: FsVersion, status: "issued" | "approved") => {
    const ok = await run(() =>
      fs
        .from("fs_proposal_versions")
        .update({ status, ...(status === "issued" ? { issued_at: new Date().toISOString() } : {}) })
        .eq("id", v.id),
    );
    if (ok)
      await fs
        .from("fs_projects")
        .update({ status: status === "issued" ? "proposal_issued" : "approved" })
        .eq("id", project.id);
  };

  const convert = async () => {
    const ok = await run(() => fs.rpc("fs_convert_to_project", { _fs: project.id }));
    if (ok) toast.success(s("converted"));
  };

  const newRevision = async () => {
    const ok = await run(
      () => fs.from("fs_projects").update({ status: "in_progress" }).eq("id", project.id),
      false,
    );
    if (ok) {
      await Promise.all(
        list
          .filter((v) => v.status !== "draft")
          .map((v) =>
            fs.from("fs_proposal_versions").update({ status: "superseded" }).eq("id", v.id),
          ),
      );
      toast.success(s("saved"));
    }
  };

  return (
    <div className="grid gap-6">
      <section className="card-surface p-5 no-print">
        <h3 className="mb-3 text-sm font-semibold">{s("readiness")}</h3>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {checks.map((c) => (
            <li key={c.key} className="flex items-center gap-2">
              {c.ok ? (
                <CheckCircle2 className="size-4 text-success" aria-hidden />
              ) : (
                <Circle className="size-4 text-muted-foreground" aria-hidden />
              )}
              <span className={c.ok ? "" : "text-muted-foreground"}>{s(c.key)}</span>
            </li>
          ))}
        </ul>
        {canWrite && (
          <div className="mt-5 flex flex-wrap items-end gap-2">
            <Input
              className="max-w-xs"
              placeholder={s("versionNote")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              onClick={() => void generate()}
              disabled={boq.length === 0 || project.status === "approved"}
            >
              {s("generateVersion")}
            </Button>
            {project.status === "approved" && (
              <Button variant="outline" onClick={() => void newRevision()}>
                {s("newRevisionFromApproved")}
              </Button>
            )}
          </div>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          {s("immutable")} {s("phase5")}
        </p>
      </section>

      {(project.status === "approved" || project.status === "converted") && (
        <section className="card-surface no-print p-5">
          {project.status === "converted" ? (
            <p className="text-sm">
              {s("converted")} ·{" "}
              <span className="numeric" dir="ltr">
                {project.converted_at?.slice(0, 10)}
              </span>
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {project.unit_id && project.project_id ? s("convertHint") : s("convertNeeds")}
              </p>
              {canWrite && (
                <Button
                  disabled={!project.unit_id || !project.project_id}
                  onClick={() => void convert()}
                >
                  {s("convert")}
                </Button>
              )}
            </div>
          )}
        </section>
      )}

      <SharePanel fsId={project.id} versions={list} canWrite={canWrite} />

      <section className="no-print">
        <h3 className="mb-3 text-sm font-semibold">{s("versions")}</h3>
        {list.length === 0 ? (
          <Empty text={s("noVersions")} />
        ) : (
          <div className="card-surface divide-y">
            {list.map((v) => (
              <div
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <button
                  type="button"
                  className="text-start font-medium"
                  onClick={() => setSelected(v.id)}
                >
                  R{v.revision}{" "}
                  <span className="ms-2 text-xs font-normal text-muted-foreground">
                    {s(
                      `stat_${v.status === "issued" ? "proposal_issued" : v.status === "draft" ? "intake" : v.status === "superseded" ? "cancelled" : "approved"}`,
                    )}{" "}
                    · {v.created_at.slice(0, 10)}
                  </span>
                  {v.note && (
                    <span className="ms-2 text-xs font-normal text-muted-foreground">{v.note}</span>
                  )}
                </button>
                {canWrite && (
                  <div className="flex gap-2">
                    {v.status === "draft" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void setStatus(v, "issued")}
                      >
                        {s("issueVersion")}
                      </Button>
                    )}
                    {v.status === "issued" && (
                      <Button size="sm" onClick={() => void setStatus(v, "approved")}>
                        {s("approveVersion")}
                      </Button>
                    )}
                    {v.status === "draft" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          void run(
                            () => fs.from("fs_proposal_versions").delete().eq("id", v.id),
                            false,
                          )
                        }
                      >
                        {s("delete")}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {current && (
        <section>
          <div className="no-print mb-3 flex justify-end">
            <Button
              size="sm"
              variant="outline"
              onClick={() => docRef.current && printNode(docRef.current, language)}
            >
              <Printer className="size-4" /> {s("printPdf")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="ms-2"
              onClick={() =>
                docRef.current &&
                void downloadNodePdf(
                  docRef.current,
                  `${project.code}-R${current.revision}.pdf`,
                ).catch(() => toast.error(s("pdfFailed")))
              }
            >
              {s("downloadPdf")}
            </Button>
          </div>
          <div ref={docRef}>
            <ProposalDocument
              snap={current.snapshot}
              revision={current.revision}
              language={language}
              s={s}
              {...(liveLink
                ? { shareUrl: `${window.location.origin}/proposal/${liveLink.token}` }
                : {})}
            />
          </div>
        </section>
      )}
    </div>
  );
}

/** Customer-facing sheet: built only from stored data, every section is skipped when empty, and internal costs never appear. */
export function ProposalDocument({
  snap,
  revision,
  language,
  s,
  shareUrl,
}: {
  snap: ProposalSnapshot;
  revision: number;
  language: "ar" | "en";
  s: (k: string) => string;
  shareUrl?: string;
}) {
  const p = snap.project;
  const items = snap.boq;
  const cur = snap.totals.currency;
  const rooms = snap.rooms.filter((r) => r.floor_area_m2 != null);
  return (
    <article
      className="print-sheet card-surface mx-auto max-w-[210mm] bg-white p-10 text-foreground"
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <div className="print-header flex items-start justify-between border-b pb-6">
        <BrandLogo tone="color" className="h-8 w-auto" />
        <div className="text-end text-xs text-muted-foreground">
          <p className="numeric" dir="ltr">
            {p.code} · R{revision}
          </p>
          <p className="numeric" dir="ltr">
            {snap.generated_at.slice(0, 10)}
          </p>
        </div>
      </div>
      <h2 className="mt-8 text-2xl font-semibold tracking-tight">
        {s("proposalFor")} {p.client_name || p.title}
      </h2>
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
      {p.style_notes && (
        <section className="mt-8">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("style")}
          </h3>
          <p className="text-sm leading-7">{p.style_notes}</p>
        </section>
      )}
      {rooms.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("roomsSection")}
          </h3>
          <table className="w-full text-sm">
            <tbody>
              {rooms.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="py-1.5">
                    {language === "ar" ? r.name_ar : r.name_en || r.name_ar}
                  </td>
                  <td className="numeric py-1.5 text-end" dir="ltr">
                    {r.floor_area_m2} m²
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {snap.drawings.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("drawingsSection")}
          </h3>
          <table className="w-full text-sm">
            <tbody>
              {snap.drawings.map((d) => (
                <tr key={d.id} className="border-b">
                  <td className="numeric py-1.5" dir="ltr">
                    {d.drawing_number} · {d.revision}
                  </td>
                  <td className="py-1.5">{d.title}</td>
                  <td className="py-1.5 text-end text-xs text-muted-foreground">
                    {s(`ds_${d.status}`)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {items.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("boqSection")}
          </h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-1.5 text-start font-medium">{s("description")}</th>
                <th className="py-1.5 text-end font-medium">{s("netQty")}</th>
                <th className="py-1.5 text-end font-medium">{s("unitPrice")}</th>
                <th className="py-1.5 text-end font-medium">{s("totalPrice")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-b">
                  <td className="py-1.5">
                    {i.description}
                    {i.tier && (
                      <span className="ms-2 text-[11px] text-muted-foreground">
                        {s(`tier_${i.tier}`)}
                      </span>
                    )}
                  </td>
                  <td className="numeric py-1.5 text-end" dir="ltr">
                    {Number(i.net_quantity).toFixed(2)} {i.unit}
                  </td>
                  <td className="numeric py-1.5 text-end" dir="ltr">
                    {Number(i.selling_unit_price) > 0
                      ? money(Number(i.selling_unit_price), cur, language)
                      : "—"}
                  </td>
                  <td className="numeric py-1.5 text-end" dir="ltr">
                    {Number(i.total_price) > 0 ? money(Number(i.total_price), cur, language) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="pt-3" colSpan={3}>
                  {snap.tiers ? s("tierBase") : s("total")}
                </td>
                <td className="numeric pt-3 text-end" dir="ltr">
                  {money(snap.totals.price, cur, language)}
                </td>
              </tr>
              {snap.tiers &&
                TIERS.filter((t) => snap.tiers?.[t] != null).map((t) => (
                  <tr key={t} className="font-semibold">
                    <td className="pt-2" colSpan={3}>
                      {s("tierTotalLabel")} · {s(`tier_${t}`)}
                    </td>
                    <td className="numeric pt-2 text-end" dir="ltr">
                      {money(snap.tiers?.[t] ?? 0, cur, language)}
                    </td>
                  </tr>
                ))}
              {cur === "USD" && !snap.tiers && p.fx_rate && p.fx_rate_date && (
                <tr className="text-xs text-muted-foreground">
                  <td className="pt-3" colSpan={4}>
                    {s("fxIndicative")}: 1 USD = <span className="numeric">{p.fx_rate}</span> SYP (
                    <span className="numeric">{p.fx_rate_date}</span>) ·{" "}
                    <span className="numeric" dir="ltr">
                      {money(Math.round(snap.totals.price * p.fx_rate), "SYP", language)}
                    </span>
                  </td>
                </tr>
              )}
            </tfoot>
          </table>
        </section>
      )}
      {snap.open_flags.length > 0 && (
        <section className="mt-8 rounded-md border p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {s("openFlags")}
          </h3>
          <ul className="list-disc ps-5 text-sm">
            {snap.open_flags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="print-footer mt-10 flex items-end justify-between gap-4 border-t pt-4 text-[11px] text-muted-foreground">
        <span>{s("illustrationNote")}</span>
        {shareUrl && (
          <span className="flex shrink-0 flex-col items-center gap-1 text-center">
            <Qr value={shareUrl} size={84} />
            <span>{s("scanToOpen")}</span>
          </span>
        )}
      </div>
    </article>
  );
}
