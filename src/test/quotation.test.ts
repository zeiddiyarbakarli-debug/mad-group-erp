import { describe, expect, it } from "vitest";
import { quotationDocumentSchema, documentParagraphs } from "@/lib/quotation-pdf";
import { quoteTotals, scheduleAmounts, scheduleValid, unitCostIn } from "@/lib/quotation-math";

describe("quotation document safety", () => {
  it("strips internal costs and profit from the printable document", () => {
    const doc = quotationDocumentSchema.parse({
      currency: "USD",
      items: [{ name_ar: "دهان", quantity: 2, unit_cost: 999 }],
      total_internal_cost: 999,
      profit_margin_percentage: 20,
    });
    expect(doc).not.toHaveProperty("total_internal_cost");
    expect(doc).not.toHaveProperty("profit_margin_percentage");
    expect(doc.items?.[0]).not.toHaveProperty("unit_cost");
  });
  it("keeps long Arabic terms intact when split into printable blocks", () => {
    const terms = "شروط التشطيب المعتمدة من مجموعة ماد. ".repeat(200);
    expect(documentParagraphs(terms).join("")).toBe(terms);
    expect(documentParagraphs(terms).every((part) => part.length <= 501)).toBe(true);
  });
});
describe("quotation amounts", () => {
  it("calculates line totals and price per square metre", () => {
    expect(
      quoteTotals([{ key: "a", quantity: 3, unitCost: 10, unitPrice: 15, overridden: true }], 5),
    ).toMatchObject({ selling: 45, cost: 30, pricePerSqm: 9 });
  });
  it("requires payment percentages to total 100 and preserves rounding remainder", () => {
    expect(scheduleValid([{ percent: 50 }, { percent: 40 }])).toBe(false);
    expect(scheduleValid([{ percent: 50 }, { percent: 50 }])).toBe(true);
    expect(
      scheduleAmounts(100, [{ percent: 33.33 }, { percent: 33.33 }, { percent: 33.34 }]),
    ).toEqual([33.33, 33.33, 33.34]);
  });
  it("converts another currency only with a manually entered rate", () => {
    expect(unitCostIn("USD", { cost_usd: null, cost_syp: 100000 }, 0)).toEqual({
      value: 0,
      converted: false,
    });
    expect(unitCostIn("USD", { cost_usd: null, cost_syp: 100000 }, 10000)).toEqual({
      value: 10,
      converted: true,
    });
  });
});
