import { describe, expect, it } from "vitest";
import { reportHtml, type ReportInput } from "@/lib/agent/report";

const output = (label_ar: string, basis: "drawing" | "proposed" | "estimated") => ({
  key: "k",
  label_ar,
  value: "4.00",
  unit: "m",
  basis,
  source: "A-01",
});
const input: ReportInput = {
  title: "<b>Flat</b>",
  status: "Finished",
  date: "2026-12-23",
  lead: "All done",
  facts: [
    {
      label: "Height",
      value: "2.80",
      unit: "m",
      source: "Owner",
      calculation: null,
      state: "approved",
    },
    {
      label: "Load",
      value: "5",
      unit: "kW",
      source: "Guess",
      calculation: null,
      state: "proposed",
    },
  ],
  tasks: [
    {
      agent: "architect",
      title: "Plan",
      status: "done",
      result: {
        status: "partial",
        outputs: [
          output("Bedroom", "drawing"),
          output("Sofa", "proposed"),
          output("Sill", "estimated"),
        ],
        needs_engineer: ["Beam over the opening"],
      },
    },
  ],
};
const section = (html: string, heading: string) =>
  html.split("<section>").find((x) => x.startsWith(`<h2>${heading}`)) ?? "";

describe("unified report", () => {
  const html = reportHtml(input, (k) => k, false);
  it("keeps facts, readings, proposals, assumptions and engineer's items apart", () => {
    expect(section(html, "rpVerified")).toContain("Height");
    expect(section(html, "rpVerified")).not.toContain("Bedroom");
    expect(section(html, "rpRead")).toContain("Bedroom");
    expect(section(html, "rpProposals")).toContain("Sofa");
    expect(section(html, "agAssumed")).toContain("Sill");
    expect(section(html, "agNeedsEngineer")).toContain("Beam");
  });
  it("never shows an undecided fact as verified and calls every value proposed", () => {
    expect(html).not.toContain("Load");
    expect(section(html, "rpRead")).toContain("rpProposed");
    expect(html).toContain("rpWarning");
  });
  it("escapes text from files and models", () => {
    expect(html).not.toContain("<b>Flat");
  });
});
