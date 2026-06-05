import { SupabaseClient } from "@supabase/supabase-js";
import { currentMonthRange, previousMonthRange } from "@/lib/finance/dates";
import { detectRecurring } from "@/lib/finance/detect-recurring";
import { Budget, BudgetUsage, DashboardData, SpendingCategory, Transaction } from "@/types/finance";

function asTransaction(row: Record<string, unknown>): Transaction {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    date: String(row.date),
    merchant: String(row.merchant),
    amount: Number(row.amount),
    category: row.category ? String(row.category) : null,
    source: row.source as Transaction["source"],
    raw: row.raw as Record<string, unknown> | null,
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

export async function listTransactions(supabase: SupabaseClient, userId: string, limit = 200) {
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("user_id", userId)
    .order("date", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []).map((row) => asTransaction(row));
}

export async function getSpendingByCategory(supabase: SupabaseClient, userId: string, start: string, end: string): Promise<SpendingCategory[]> {
  const transactions = await listTransactionsInRange(supabase, userId, start, end);
  const grouped = new Map<string, number>();

  for (const transaction of transactions) {
    const category = transaction.category ?? "Uncategorized";
    grouped.set(category, (grouped.get(category) ?? 0) + Number(transaction.amount));
  }

  return Array.from(grouped.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
}

export async function listTransactionsInRange(supabase: SupabaseClient, userId: string, start: string, end: string) {
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("user_id", userId)
    .gte("date", start)
    .lte("date", end)
    .order("date", { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => asTransaction(row));
}

export async function getBudgetUsage(supabase: SupabaseClient, userId: string): Promise<BudgetUsage[]> {
  const range = currentMonthRange();
  const { data, error } = await supabase.from("budgets").select("*").eq("user_id", userId).order("category");
  if (error) throw error;

  const transactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
  const totals = new Map<string, number>();

  for (const transaction of transactions) {
    const category = transaction.category ?? "Uncategorized";
    totals.set(category.toLowerCase(), (totals.get(category.toLowerCase()) ?? 0) + Number(transaction.amount));
  }

  return ((data ?? []) as Budget[]).map((budget) => {
    const spent = totals.get(budget.category.toLowerCase()) ?? 0;
    const percent = budget.monthly_limit > 0 ? (spent / Number(budget.monthly_limit)) * 100 : 0;
    return {
      category: budget.category,
      monthly_limit: Number(budget.monthly_limit),
      spent,
      percent,
      status: percent >= 100 ? "exceeded" : percent >= 80 ? "warning" : "ok",
    };
  });
}

export async function getDashboardData(supabase: SupabaseClient, userId: string): Promise<DashboardData> {
  const range = currentMonthRange();
  const currentTransactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
  const spendingByCategory = await getSpendingByCategory(supabase, userId, range.start, range.end);
  const recentTransactions = await listTransactions(supabase, userId, 8);
  const allTransactions = await listTransactions(supabase, userId, 500);
  const budgetUsage = await getBudgetUsage(supabase, userId);

  return {
    totalSpendingThisMonth: currentTransactions.reduce((sum, transaction) => sum + Number(transaction.amount), 0),
    spendingByCategory,
    recentTransactions,
    budgetUsage,
    recurringCharges: detectRecurring(allTransactions),
  };
}

export async function getComparison(supabase: SupabaseClient, userId: string) {
  const current = currentMonthRange();
  const previous = previousMonthRange();
  const [currentTransactions, previousTransactions] = await Promise.all([
    listTransactionsInRange(supabase, userId, current.start, current.end),
    listTransactionsInRange(supabase, userId, previous.start, previous.end),
  ]);
  const currentTotal = currentTransactions.reduce((sum, transaction) => sum + Number(transaction.amount), 0);
  const previousTotal = previousTransactions.reduce((sum, transaction) => sum + Number(transaction.amount), 0);

  return {
    currentTotal,
    previousTotal,
    difference: currentTotal - previousTotal,
    rowsScanned: currentTransactions.length + previousTransactions.length,
  };
}
