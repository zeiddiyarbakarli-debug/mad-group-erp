import type { Currency } from "@/lib/payments";

export type QuoteLine = {
  key: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  overridden: boolean;
};
export type Milestone = { label_ar: string; label_en: string; percent: number; offset_days: number };

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Margin here is profit over internal cost (a markup), so price and margin convert both ways without a division by zero at 100%. */
export const priceFromMargin = (cost: number, marginPercent: number) =>
  round2(cost * (1 + marginPercent / 100));
export const marginFromPrice = (cost: number, price: number) =>
  cost > 0 ? round2(((price - cost) / cost) * 100) : 0;

/**
 * Internal unit cost in the quotation's currency. A cost stored only in the other currency is
 * converted with the manually entered rate (SYP per 1 USD) and flagged, never silently.
 */
export function unitCostIn(
  currency: Currency,
  cost: { cost_usd: number | null; cost_syp: number | null } | undefined,
  manualRate: number,
): { value: number; converted: boolean } {
  if (!cost) return { value: 0, converted: false };
  const own = currency === "USD" ? cost.cost_usd : cost.cost_syp;
  if (own !== null && own !== undefined) return { value: Number(own), converted: false };
  const other = currency === "USD" ? cost.cost_syp : cost.cost_usd;
  if (other === null || other === undefined || !(manualRate > 0)) return { value: 0, converted: false };
  return {
    value: round2(currency === "USD" ? Number(other) / manualRate : Number(other) * manualRate),
    converted: true,
  };
}

/** A new margin reprices every line except those whose selling price was set by hand. */
export const applyMargin = (lines: QuoteLine[], marginPercent: number): QuoteLine[] =>
  lines.map((line) =>
    line.overridden ? line : { ...line, unitPrice: priceFromMargin(line.unitCost, marginPercent) },
  );

export function quoteTotals(lines: readonly QuoteLine[], areaSqm: number) {
  const cost = round2(lines.reduce((sum, line) => sum + round2(line.quantity * line.unitCost), 0));
  const selling = round2(
    lines.reduce((sum, line) => sum + round2(line.quantity * line.unitPrice), 0),
  );
  const area = areaSqm > 0 ? areaSqm : 0;
  return {
    cost,
    selling,
    profit: round2(selling - cost),
    margin: marginFromPrice(cost, selling),
    costPerSqm: area ? round2(cost / area) : 0,
    pricePerSqm: area ? round2(selling / area) : 0,
  };
}

/** The margin that makes the grand total hit a target, leaving hand-priced lines untouched. Null when it cannot be reached. */
export function marginForTarget(lines: readonly QuoteLine[], targetTotal: number): number | null {
  const fixed = lines
    .filter((line) => line.overridden)
    .reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const flexibleCost = lines
    .filter((line) => !line.overridden)
    .reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
  if (!(flexibleCost > 0)) return null;
  return round2(((targetTotal - fixed) / flexibleCost - 1) * 100);
}

export const scheduleTotal = (milestones: readonly { percent: number }[]) =>
  round2(milestones.reduce((sum, item) => sum + Number(item.percent || 0), 0));
export const scheduleValid = (milestones: readonly { percent: number }[]) =>
  milestones.length > 0 && scheduleTotal(milestones) === 100;

/** Installment amounts; the last one takes the rounding remainder so they always add up to the total. */
export function scheduleAmounts(total: number, milestones: readonly { percent: number }[]) {
  let assigned = 0;
  return milestones.map((item, index) => {
    const amount =
      index === milestones.length - 1
        ? round2(total - assigned)
        : round2((total * item.percent) / 100);
    assigned = round2(assigned + amount);
    return amount;
  });
}

/** Display-only equivalent in the other currency, always with the manual rate that produced it. */
export function otherCurrency(amount: number, currency: Currency, manualRate: number) {
  if (!(manualRate > 0)) return null;
  return currency === "USD"
    ? { currency: "SYP" as Currency, amount: round2(amount * manualRate) }
    : { currency: "USD" as Currency, amount: round2(amount / manualRate) };
}
