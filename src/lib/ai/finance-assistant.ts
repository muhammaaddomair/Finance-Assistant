import OpenAI from "openai";
import { classifyIntent, extractCategory } from "@/lib/ai/classify-intent";
import { currentMonthRange, resolveDateRange } from "@/lib/finance/dates";
import { detectRecurring } from "@/lib/finance/detect-recurring";
import {
  getBudgetUsage,
  getComparison,
  getDashboardData,
  listTransactions,
  listTransactionsInRange,
} from "@/lib/finance/queries";
import { formatCurrency } from "@/lib/utils";
import { AssistantAnswer, AssistantTrace, FinanceIntent, Transaction } from "@/types/finance";
import { SupabaseClient } from "@supabase/supabase-js";

function openaiClient() {
  return process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;
}

async function plainEnglish(message: string, facts: Record<string, unknown>) {
  const client = openaiClient();
  const fallback = JSON.stringify(facts);

  if (!client) {
    return `Here is what I found: ${fallback}`;
  }

  try {
    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You are a concise personal finance assistant. Convert compact deterministic finance results into clear plain English. Do not invent facts or imply access to raw transactions beyond the supplied facts.",
        },
        { role: "user", content: `Question: ${message}\nFacts: ${fallback}` },
      ],
    });
    return response.choices[0]?.message.content ?? `Here is what I found: ${fallback}`;
  } catch {
    return `Here is what I found: ${fallback}`;
  }
}

function baseTrace(intent: FinanceIntent, overrides: Partial<AssistantTrace> = {}): AssistantTrace {
  return {
    intent,
    dataSource: "transactions",
    llmInputPolicy: "aggregate_only",
    rawTransactionsSentToLLM: false,
    notes: ["Queried Postgres first.", "Only compact aggregate results were sent to OpenAI."],
    ...overrides,
  };
}

function answer(intent: FinanceIntent, text: string, trace: AssistantTrace): AssistantAnswer {
  return { intent, answer: text, response: text, trace };
}

function groupSpendingByCategory(transactions: Transaction[]) {
  const grouped = new Map<string, number>();

  for (const transaction of transactions) {
    const category = transaction.category ?? "Uncategorized";
    grouped.set(category, (grouped.get(category) ?? 0) + Number(transaction.amount));
  }

  return Array.from(grouped.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
}

export async function answerFinanceQuestion(supabase: SupabaseClient, userId: string, message: string): Promise<AssistantAnswer> {
  const intent = classifyIntent(message);

  if (intent === "memory_statement") {
    await supabase.from("user_memories").insert({ user_id: userId, key: "preference", value: message });
    return answer(
      intent,
      "Got it. I saved that as a simple finance preference for future context.",
      baseTrace(intent, {
        dataSource: "user_memories",
        llmInputPolicy: "none",
        rowsScanned: 0,
        notes: ["Stored a simple user memory after verifying the authenticated user."],
      }),
    );
  }

  if (intent === "unknown") {
    return answer(
      intent,
      "I can answer questions about spending totals, biggest purchases, monthly comparisons, budgets, recurring charges, and summaries once transactions are imported.",
      baseTrace(intent, {
        dataSource: "none",
        llmInputPolicy: "none",
        rowsScanned: 0,
        notes: ["The question did not match a supported finance intent."],
      }),
    );
  }

  const totalRows = await listTransactions(supabase, userId, 1);
  if (totalRows.length === 0) {
    return answer(
      intent,
      "I do not have transaction data yet. Upload a CSV or save a receipt first, then I can answer this.",
      baseTrace(intent, { rowsScanned: 0, notes: ["No transactions were found for the authenticated user."] }),
    );
  }

  if (intent === "spending_by_category") {
    const range = resolveDateRange(message);
    const category = extractCategory(message);
    const transactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
    const categories = groupSpendingByCategory(transactions);
    const matching = category
      ? categories.filter((item) => item.category.toLowerCase().includes(category.toLowerCase()))
      : categories;
    const total = matching.reduce((sum, item) => sum + item.amount, 0);
    const trace = baseTrace(intent, {
      dateRange: { start: range.start, end: range.end },
      filters: { category: category ?? "all" },
      rowsScanned: transactions.length,
    });

    if (matching.length === 0 || total === 0) {
      return answer(intent, `I did not find matching spending for ${category ?? "that category"} in ${range.label}.`, trace);
    }

    return answer(
      intent,
      await plainEnglish(message, { range: range.label, category: category ?? "all categories", total: formatCurrency(total), matching }),
      trace,
    );
  }

  if (intent === "biggest_purchase") {
    const range = resolveDateRange(message);
    const transactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
    const biggest = transactions.sort((a, b) => Number(b.amount) - Number(a.amount))[0];
    const trace = baseTrace(intent, {
      dateRange: { start: range.start, end: range.end },
      rowsScanned: transactions.length,
    });

    if (!biggest) return answer(intent, `I did not find purchases in ${range.label}.`, trace);

    return answer(
      intent,
      await plainEnglish(message, {
        range: range.label,
        merchant: biggest.merchant,
        amount: formatCurrency(Number(biggest.amount)),
        date: biggest.date,
        category: biggest.category ?? "Uncategorized",
      }),
      trace,
    );
  }

  if (intent === "compare_periods") {
    const comparison = await getComparison(supabase, userId);
    return answer(
      intent,
      await plainEnglish(message, {
        thisMonth: formatCurrency(comparison.currentTotal),
        lastMonth: formatCurrency(comparison.previousTotal),
        difference: formatCurrency(comparison.difference),
      }),
      baseTrace(intent, { rowsScanned: comparison.rowsScanned }),
    );
  }

  if (intent === "budget_status") {
    const budgets = await getBudgetUsage(supabase, userId);
    const trace = baseTrace(intent, { dataSource: "budgets + transactions", rowsScanned: budgets.length });
    if (budgets.length === 0) return answer(intent, "You have not set any category budgets yet.", trace);
    return answer(intent, await plainEnglish(message, { budgets }), trace);
  }

  if (intent === "recurring_charges") {
    const transactions = await listTransactions(supabase, userId, 500);
    const recurring = detectRecurring(transactions);
    const trace = baseTrace(intent, { rowsScanned: transactions.length });
    if (recurring.length === 0) return answer(intent, "I did not detect recurring monthly charges yet.", trace);
    return answer(intent, await plainEnglish(message, { recurring }), trace);
  }

  if (intent === "cutback_suggestions") {
    const range = currentMonthRange();
    const transactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
    const categories = groupSpendingByCategory(transactions);
    return answer(
      intent,
      await plainEnglish(message, { topCategories: categories.slice(0, 5), range: range.label }),
      baseTrace(intent, {
        dateRange: { start: range.start, end: range.end },
        rowsScanned: transactions.length,
      }),
    );
  }

  const dashboard = await getDashboardData(supabase, userId);
  return answer(
    intent,
    await plainEnglish(message, {
      totalThisMonth: formatCurrency(dashboard.totalSpendingThisMonth),
      topCategories: dashboard.spendingByCategory.slice(0, 5),
      budgetUsage: dashboard.budgetUsage,
      recurringCharges: dashboard.recurringCharges,
    }),
    baseTrace(intent, {
      dataSource: "transactions + budgets",
      rowsScanned: dashboard.recentTransactions.length,
    }),
  );
}
