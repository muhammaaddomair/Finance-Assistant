import { NormalizedTransaction } from "@/types/finance";
import { titleCase } from "@/lib/utils";

const dateKeys = ["date", "transaction date", "posted date", "posted", "created"];
const merchantKeys = ["merchant", "description", "name", "vendor", "payee"];
const amountKeys = ["amount", "debit", "total", "value"];
const categoryKeys = ["category", "type", "classification"];

function getValue(row: Record<string, unknown>, keys: string[]) {
  const normalizedEntries = Object.entries(row).map(([key, value]) => [
    key.trim().toLowerCase(),
    value,
  ]);
  const match = normalizedEntries.find(([key]) => keys.includes(String(key)));
  return match?.[1];
}

function parseDate(value: unknown) {
  if (!value) return null;
  const text = String(value).trim();
  const direct = new Date(text);

  if (!Number.isNaN(direct.getTime())) {
    return direct.toISOString().slice(0, 10);
  }

  const slash = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!slash) return null;

  const first = Number(slash[1]);
  const second = Number(slash[2]);
  const year = Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]);
  const month = first > 12 ? second : first;
  const day = first > 12 ? first : second;
  const parsed = new Date(year, month - 1, day);

  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function parseAmount(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const cleaned = String(value).replace(/[$,\s]/g, "");
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? Math.abs(amount) : null;
}

export function normalizeTransactionRow(row: Record<string, unknown>) {
  const date = parseDate(getValue(row, dateKeys));
  const merchant = String(getValue(row, merchantKeys) ?? "").trim();
  const amount = parseAmount(getValue(row, amountKeys));
  const rawCategory = String(getValue(row, categoryKeys) ?? "Uncategorized").trim();

  if (!date) return { transaction: null, error: "Missing or invalid date." };
  if (!merchant) return { transaction: null, error: "Missing merchant." };
  if (!amount) return { transaction: null, error: "Missing or invalid amount." };

  const transaction: NormalizedTransaction = {
    date,
    merchant,
    amount,
    category: rawCategory ? titleCase(rawCategory) : "Uncategorized",
    source: "csv",
    raw: row,
  };

  return { transaction, error: null };
}

export function transactionFingerprint(transaction: Pick<NormalizedTransaction, "date" | "merchant" | "amount">) {
  return `${transaction.date}|${transaction.merchant.toLowerCase().replace(/\s+/g, " ")}|${transaction.amount.toFixed(2)}`;
}
