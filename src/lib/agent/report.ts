import type { TaskResult } from "./team";
import type { StudioKey } from "@/lib/studio";

/**
 * One document from everything a run handed in, sorted by how far it can be trusted.
 * It adds nothing: a value without a source is listed as such, and only what a person approved is a verified fact.
 */
export type ReportInput = {
  title: string;
  status: string;
  date: string;
  lead: string;
  facts: {
    label: string;
    value: string;
    unit: string | null;
    source: string;
    calculation: string | null;
    state: string;
  }[];
  tasks: { agent: string; title: string; status: string; result: TaskResult | null }[];
};
type Say = (key: StudioKey) => string;

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function reportHtml(input: ReportInput, s: Say, rtl: boolean) {
  const name = (agent: string) => s(`agA_${agent}` as StudioKey);
  const outputs = input.tasks.flatMap((t) =>
    (t.result?.outputs ?? []).map((o) => ({ ...o, agent: t.agent })),
  );
  const said = (key: "assumptions" | "missing" | "needs_engineer" | "conflicts") =>
    input.tasks.flatMap((t) => (t.result?.[key] ?? []).map((text) => [name(t.agent), text]));
  const table = (head: StudioKey[], rows: unknown[][]) =>
    rows.length
      ? `<table><thead><tr>${head.map((h) => `<th>${esc(s(h))}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td dir="auto">${esc(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`
      : `<p class="none">${esc(s("rpNone"))}</p>`;
  const values = (bases: string[]) =>
    table(
      ["rpItem", "rpValue", "rpMethod", "rpSource", "rpBy", "rpState"],
      outputs
        .filter((o) => bases.includes(o.basis))
        .map((o) => [
          o.label_ar,
          [o.value, o.unit].filter(Boolean).join(" "),
          s(`agB_${o.basis}` as StudioKey),
          o.source,
          name(o.agent),
          s("rpProposed"),
        ]),
    );
  const part = (key: StudioKey, body: string, note?: StudioKey) =>
    `<section><h2>${esc(s(key))}</h2>${note ? `<p class="note">${esc(s(note))}</p>` : ""}${body}</section>`;
  const approved = input.facts.filter((f) => f.state === "approved");
  return `<!doctype html><html lang="${rtl ? "ar" : "en"}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${esc(input.title)}</title><style>
body{font:14px/1.6 system-ui,"Segoe UI",Tahoma,sans-serif;color:#1a1a1a;max-width:60rem;margin:2rem auto;padding:0 1rem}
h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:2rem}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:.35rem .5rem;text-align:start;vertical-align:top;overflow-wrap:anywhere}
.warn{border:2px solid #1a1a1a;padding:.75rem}.note,.none{color:#555}.lead{white-space:pre-wrap}tr{break-inside:avoid}
</style></head><body><h1>${esc(s("rpTitle"))}: <bdi>${esc(input.title)}</bdi></h1><p><bdi dir="ltr">${esc(input.date)}</bdi> · ${esc(input.status)}</p><p class="warn">${esc(s("rpWarning"))}</p>${[
    part("agL_report", `<p class="lead" dir="auto">${esc(input.lead || s("rpNone"))}</p>`),
    part(
      "rpVerified",
      table(
        ["rpItem", "rpValue", "rpMethod", "rpSource"],
        approved.map((f) => [
          f.label,
          [f.value, f.unit].filter(Boolean).join(" "),
          f.calculation || "-",
          f.source,
        ]),
      ),
      "rpVerifiedNote",
    ),
    part("rpRead", values(["drawing", "owner"]), "rpReadNote"),
    part("rpCalculated", values(["calculated", "library"])),
    part("rpProposals", values(["proposed"])),
    part(
      "agAssumed",
      [
        outputs.some((o) => o.basis === "estimated") && values(["estimated"]),
        said("assumptions").length > 0 && table(["rpBy", "agAssumed"], said("assumptions")),
      ]
        .filter(Boolean)
        .join("") || table([], []),
      "rpAssumedNote",
    ),
    part("agNeedsEngineer", table(["rpBy", "rpItem"], said("needs_engineer"))),
    part("agMissing", table(["rpBy", "rpItem"], said("missing"))),
    part("agConflicts", table(["rpBy", "rpItem"], said("conflicts"))),
    part(
      "agL_audit",
      table(
        ["rpBy", "rpItem", "rpEvidence"],
        input.tasks.flatMap((t) =>
          (t.result?.findings ?? []).map((f) => [name(f.agent), f.text, f.evidence]),
        ),
      ),
      "rpAuditNote",
    ),
    part(
      "agTeam",
      table(
        ["rpBy", "rpItem", "rpState"],
        input.tasks.map((t) => {
          const r = t.result;
          const state = r?.verdict ? `agV_${r.verdict}` : `agT_${r?.status ?? t.status}`;
          return [name(t.agent), t.title, s(state as StudioKey)];
        }),
      ),
    ),
  ].join("")}</body></html>`;
}
