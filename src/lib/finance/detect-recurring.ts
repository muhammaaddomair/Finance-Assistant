import { RecurringCharge, Transaction } from "@/types/finance";

function normalizeMerchant(merchant: string) {
  return merchant.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
}

export function detectRecurring(transactions: Transaction[]): RecurringCharge[] {
  const groups = new Map<string, Transaction[]>();

  for (const transaction of transactions) {
    const bucket = Math.round(Number(transaction.amount));
    const key = `${normalizeMerchant(transaction.merchant)}-${bucket}`;
    groups.set(key, [...(groups.get(key) ?? []), transaction]);
  }

  return Array.from(groups.values())
    .filter((group) => group.length >= 2)
    .map((group) => group.sort((a, b) => a.date.localeCompare(b.date)))
    .filter((group) => {
      const gaps = group.slice(1).map((transaction, index) => {
        const prev = new Date(group[index].date).getTime();
        const current = new Date(transaction.date).getTime();
        return Math.round((current - prev) / (1000 * 60 * 60 * 24));
      });
      return gaps.some((gap) => gap >= 25 && gap <= 35);
    })
    .map((group) => {
      const latest = group[group.length - 1];
      return {
        merchant: latest.merchant,
        amount: Number(latest.amount),
        category: latest.category ?? "Uncategorized",
        occurrences: group.length,
        lastDate: latest.date,
      };
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);
}
