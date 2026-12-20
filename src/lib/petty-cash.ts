import type { Currency } from "@/lib/payments";

export type PettyLike = {
  holder_id: string | null;
  entry_type: string;
  amount: number | string;
  currency: Currency;
  status: string;
  voided_at: string | null;
};
export type HolderBalance = {
  holderId: string;
  currency: Currency;
  advanced: number;
  spent: number;
  returned: number;
  pending: number;
  balance: number;
};

/** Cash still held by each person, per currency: advances minus approved expenses minus returns. Voided and rejected rows do not count; pending expenses are shown apart. */
export function holderBalances(rows: readonly PettyLike[]): HolderBalance[] {
  const map = new Map<string, HolderBalance>();
  for (const row of rows) {
    if (!row.holder_id || row.voided_at || row.status === "rejected") continue;
    const key = `${row.holder_id}|${row.currency}`;
    const item = map.get(key) ?? {
      holderId: row.holder_id,
      currency: row.currency,
      advanced: 0,
      spent: 0,
      returned: 0,
      pending: 0,
      balance: 0,
    };
    const amount = Number(row.amount);
    if (row.entry_type === "advance") item.advanced += amount;
    else if (row.entry_type === "return") item.returned += amount;
    else if (row.status === "pending") item.pending += amount;
    else item.spent += amount;
    item.balance = item.advanced - item.spent - item.returned;
    map.set(key, item);
  }
  return [...map.values()];
}
