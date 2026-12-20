import { describe, expect, it } from "vitest";
import { homeFor } from "@/lib/navigation";
import { computedPaymentStatus, convertWithManualRate, sumByCurrency } from "@/lib/payments";
import { generateUnits, validateUnitsCsv, UNIT_CSV_HEADER } from "@/lib/units-import";
import {
  parentPercent,
  stagePercent,
  templatePreview,
  validateIssueNote,
  weightShares,
} from "@/lib/workflow";
import { sniffMime } from "@/lib/files";

describe("landing page per role", () => {
  it("sends each role to its own workspace", () => {
    expect(homeFor("super_admin")).toBe("/dashboard");
    expect(homeFor("accountant")).toBe("/dashboard");
    expect(homeFor("engineering_supervisor")).toBe("/dashboard");
    expect(homeFor("site_engineer")).toBe("/finishing");
    expect(homeFor("contractor")).toBe("/field");
    expect(homeFor("craftsman")).toBe("/field");
    expect(homeFor("client")).toBe("/portal");
  });
});

describe("payments", () => {
  it("is overdue only when unpaid and past its due date", () => {
    expect(computedPaymentStatus("pending", "2026-01-10", "2026-01-11")).toBe("overdue");
    expect(computedPaymentStatus("pending", "2026-01-10", "2026-01-10")).toBe("pending");
    expect(computedPaymentStatus("paid", "2026-01-10", "2026-03-01")).toBe("paid");
    expect(computedPaymentStatus("cancelled", "2026-01-10", "2026-03-01")).toBe("cancelled");
  });
  it("never adds USD and SYP together", () => {
    expect(
      sumByCurrency([
        { amount: 100, currency: "USD" },
        { amount: 5000, currency: "SYP" },
        { amount: "50", currency: "USD" },
      ]),
    ).toEqual({ USD: 150, SYP: 5000 });
  });
  it("converts only with a manually entered rate", () => {
    expect(convertWithManualRate(100, null)).toBeNull();
    expect(convertWithManualRate(100, 0)).toBeNull();
    expect(convertWithManualRate(100, 13000)).toBe(1300000);
  });
});

describe("progress", () => {
  it("weights completed tasks within a stage", () => {
    expect(
      stagePercent([
        { status: "done", completion_weight: 1 },
        { status: "in_progress", completion_weight: 3 },
      ]),
    ).toBe(25);
    expect(stagePercent([])).toBe(0);
  });
  it("weights stages within a unit and stays between 0 and 100", () => {
    expect(
      parentPercent([
        { completion_percentage: 100, weight: 1 },
        { completion_percentage: 0, weight: 1 },
      ]),
    ).toBe(50);
    expect(parentPercent([{ completion_percentage: 250, weight: 1 }])).toBe(100);
  });
  it("splits weights into shares of 100", () => {
    expect(weightShares([1, 1, 2])).toEqual([25, 25, 50]);
  });
  it("previews a template beside existing stages without changing them", () => {
    const preview = templatePreview(
      [1],
      [
        {
          name_ar: "أ",
          name_en: "A",
          weight: 1,
          tasks: [{ title_ar: "م", title_en: "T", completion_weight: 1 }],
        },
      ],
    );
    expect(preview.valid).toBe(true);
    expect(preview.existingShare).toBe(50);
    expect(templatePreview([], []).valid).toBe(false);
  });
  it("requires a real note when reporting an issue", () => {
    expect(validateIssueNote("   ")).toBe("tooShort");
    expect(validateIssueNote("abc")).toBe("tooShort");
    expect(validateIssueNote("Water leak in bathroom")).toBe("ok");
    expect(validateIssueNote("x".repeat(1001))).toBe("tooLong");
  });
});

describe("units import", () => {
  const header = UNIT_CSV_HEADER.join(",");
  it("generates one unit per floor slot", () => {
    const units = generateUnits({ prefix: "A-", floorFrom: 1, floorTo: 3, perFloor: 2, area: 120 });
    expect(units).toHaveLength(6);
    expect(new Set(units.map((unit) => unit.unit_number)).size).toBe(6);
    expect(
      generateUnits({ prefix: "A-", floorFrom: 3, floorTo: 1, perFloor: 2, area: 120 }),
    ).toHaveLength(0);
  });
  it("accepts valid rows", () => {
    const result = validateUnitsCsv(`${header}\nC-101,1,120,,,150000,,available`, new Set());
    expect(result.hasErrors).toBe(false);
    expect(result.valid).toHaveLength(1);
  });
  it("rejects the whole file when any row is wrong", () => {
    const result = validateUnitsCsv(
      `${header}\nC-101,1,120,,,150000,,available\nC-101,x,-5,,,abc,,gone\nB-1,1,90,,,,,sold`,
      new Set(["b-1"]),
    );
    expect(result.hasErrors).toBe(true);
    expect(result.rows[1]?.errors).toEqual(
      expect.arrayContaining(["badFloor", "badArea", "badPrice", "badStatus", "duplicateInFile"]),
    );
    expect(result.rows[2]?.errors).toContain("duplicateExisting");
  });
  it("rejects a wrong header", () => {
    expect(validateUnitsCsv("number,floor\n1,1", new Set()).headerOk).toBe(false);
  });
});

describe("file checks", () => {
  it("recognises files by content, not by name", () => {
    expect(sniffMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe("application/pdf");
    expect(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      "image/png",
    );
    expect(sniffMime(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
  });
});
