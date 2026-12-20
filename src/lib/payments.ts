export type Currency = "USD" | "SYP";
export type ComputedPaymentStatus = "paid" | "cancelled" | "overdue" | "pending";

/** Same rule as the payments_status database view: overdue is derived from the due date, never stored. */
export function computedPaymentStatus(
  status: string,
  dueDate: string,
  today: string,
): ComputedPaymentStatus {
  if (status === "paid") return "paid";
  if (status === "cancelled") return "cancelled";
  return dueDate < today ? "overdue" : "pending";
}

/** USD and SYP are never added together: totals are always kept per currency. */
export function sumByCurrency(
  rows: readonly { amount: number | string | null; currency: Currency | null }[],
): Record<Currency, number> {
  const totals: Record<Currency, number> = { USD: 0, SYP: 0 };
  for (const row of rows) if (row.currency) totals[row.currency] += Number(row.amount ?? 0);
  return totals;
}

/** A conversion is only ever shown with the manually recorded rate of that transaction. */
export function convertWithManualRate(
  amountUsd: number,
  manualRate: number | null | undefined,
): number | null {
  if (manualRate === null || manualRate === undefined || !(manualRate > 0)) return null;
  return Math.round(amountUsd * manualRate * 100) / 100;
}
