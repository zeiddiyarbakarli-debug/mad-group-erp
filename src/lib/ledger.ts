import type { Currency } from "@/lib/payments";

export type LedgerLike = {
  amount: number | string;
  currency: Currency;
  direction: string;
  reverses_id?: string | null;
};
export type CurrencyFlow = { in: number; out: number; balance: number };

/** A reversing entry cancels its original: it counts as a negative amount on the original side. */
export function effect(entry: LedgerLike): { side: "in" | "out"; amount: number } {
  const amount = Number(entry.amount);
  if (!entry.reverses_id) return { side: entry.direction === "in" ? "in" : "out", amount };
  return { side: entry.direction === "in" ? "out" : "in", amount: -amount };
}

/** In, out and balance per currency. USD and SYP are never added together. */
export function ledgerTotals(rows: readonly LedgerLike[]): Record<Currency, CurrencyFlow> {
  const totals: Record<Currency, CurrencyFlow> = {
    USD: { in: 0, out: 0, balance: 0 },
    SYP: { in: 0, out: 0, balance: 0 },
  };
  for (const row of rows) {
    const { side, amount } = effect(row);
    totals[row.currency][side] += amount;
  }
  for (const currency of ["USD", "SYP"] as const)
    totals[currency].balance = totals[currency].in - totals[currency].out;
  return totals;
}

/** Sums amounts into buckets (for example week or month) while keeping the two currencies apart. */
export function periodTotals<T extends { amount: number | string; currency: Currency }>(
  rows: readonly T[],
  bucket: (row: T) => string,
): { period: string; USD: number; SYP: number }[] {
  const map = new Map<string, { period: string; USD: number; SYP: number }>();
  for (const row of rows) {
    const period = bucket(row);
    const item = map.get(period) ?? { period, USD: 0, SYP: 0 };
    item[row.currency] += Number(row.amount);
    map.set(period, item);
  }
  return [...map.values()].sort((a, b) => b.period.localeCompare(a.period));
}

/** ISO week label such as 2026-W51. */
export function isoWeek(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export const SUPERVISOR_CATEGORIES = [
  "materials",
  "construction",
  "finishing",
  "supplier_bill",
  "labor",
  "petty_cash",
] as const;
export const LEDGER_CATEGORIES = [
  "client_installment",
  "change_order",
  "supplier_bill",
  "contractor_payout",
  "labor",
  "petty_cash",
  "materials",
  "construction",
  "finishing",
  "other",
] as const;
