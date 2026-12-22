import { describe, expect, it } from "vitest";
import { boqTotals, roomMetrics, tierTotals, type FsBoq } from "@/lib/studio";
import cases from "../../.claude/skills/quantity-calculation/cases.json";

const item = (total_price: number, total_cost: number, tier: string | null = null) =>
  ({ total_price, total_cost, tier }) as FsBoq;

describe("studio quantities", () => {
  // The same cases run against the skill's Python script, so the two cannot drift apart.
  it.each(cases)("room metrics %#", (c) => {
    expect(roomMetrics(c.in)).toEqual(c.out);
  });
});

describe("studio totals", () => {
  it("adds common items to every tier and leaves absent tiers out", () => {
    const t = tierTotals([item(100, 60), item(50, 30, "essential"), item(80, 40, "premium")]);
    expect(t).toEqual({
      basePrice: 100,
      baseCost: 60,
      tiers: { essential: 150, premium: 180 },
      hasTiers: true,
    });
  });

  it("reports no margin when nothing is priced", () => {
    expect(boqTotals([item(0, 10)]).margin).toBeNull();
    expect(boqTotals([item(200, 150)]).margin).toBe(25);
  });
});
