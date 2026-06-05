import OpenAI from "openai";
import { classifyIntent, extractCategory } from "@/lib/ai/classify-intent";
import { currentMonthRange, resolveDateRange } from "@/lib/finance/dates";
import { detectRecurring } from "@/lib/finance/detect-recurring";
import {
  getBudgetUsage,
  getComparison,
  getDashboardData,
  getSpendingByCategory,
  listTransactions,
  listTransactionsInRange,
} from "@/lib/finance/queries";
import { formatCurrency } from "@/lib/utils";
import { FinanceIntent } from "@/types/finance";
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

export async function answerFinanceQuestion(supabase: SupabaseClient, userId: string, message: string): Promise<{ response: string; intent: FinanceIntent }> {
  const intent = classifyIntent(message);

  if (intent === "memory_statement") {
    await supabase.from("user_memories").insert({ user_id: userId, key: "preference", value: message });
    return { intent, response: "Got it. I saved that as a simple finance preference for future context." };
  }

  if (intent === "unknown") {
    return {
      intent,
      response: "I can answer questions about spending totals, biggest purchases, monthly comparisons, budgets, recurring charges, and summaries once transactions are imported.",
    };
  }

  const totalRows = await listTransactions(supabase, userId, 1);
  if (totalRows.length === 0) {
    return { intent, response: "I do not have transaction data yet. Upload a CSV or save a receipt first, then I can answer this." };
  }

  if (intent === "spending_by_category") {
    const range = resolveDateRange(message);
    const category = extractCategory(message);
    const categories = await getSpendingByCategory(supabase, userId, range.start, range.end);
    const matching = category
      ? categories.filter((item) => item.category.toLowerCase().includes(category.toLowerCase()))
      : categories;
    const total = matching.reduce((sum, item) => sum + item.amount, 0);

    if (matching.length === 0 || total === 0) {
      return { intent, response: `I did not find matching spending for ${category ?? "that category"} in ${range.label}.` };
    }

    return {
      intent,
      response: await plainEnglish(message, { range: range.label, category: category ?? "all categories", total: formatCurrency(total), matching }),
    };
  }

  if (intent === "biggest_purchase") {
    const range = resolveDateRange(message);
    const transactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
    const biggest = transactions.sort((a, b) => Number(b.amount) - Number(a.amount))[0];

    if (!biggest) return { intent, response: `I did not find purchases in ${range.label}.` };

    return {
      intent,
      response: await plainEnglish(message, {
        range: range.label,
        merchant: biggest.merchant,
        amount: formatCurrency(Number(biggest.amount)),
        date: biggest.date,
        category: biggest.category ?? "Uncategorized",
      }),
    };
  }

  if (intent === "compare_periods") {
    const comparison = await getComparison(supabase, userId);
    return {
      intent,
      response: await plainEnglish(message, {
        thisMonth: formatCurrency(comparison.currentTotal),
        lastMonth: formatCurrency(comparison.previousTotal),
        difference: formatCurrency(comparison.difference),
      }),
    };
  }

  if (intent === "budget_status") {
    const budgets = await getBudgetUsage(supabase, userId);
    if (budgets.length === 0) return { intent, response: "You have not set any category budgets yet." };
    return { intent, response: await plainEnglish(message, { budgets }) };
  }

  if (intent === "recurring_charges") {
    const transactions = await listTransactions(supabase, userId, 500);
    const recurring = detectRecurring(transactions);
    if (recurring.length === 0) return { intent, response: "I did not detect recurring monthly charges yet." };
    return { intent, response: await plainEnglish(message, { recurring }) };
  }

  if (intent === "cutback_suggestions") {
    const range = currentMonthRange();
    const categories = await getSpendingByCategory(supabase, userId, range.start, range.end);
    return { intent, response: await plainEnglish(message, { topCategories: categories.slice(0, 5), range: range.label }) };
  }

  const dashboard = await getDashboardData(supabase, userId);
  return {
    intent,
    response: await plainEnglish(message, {
      totalThisMonth: formatCurrency(dashboard.totalSpendingThisMonth),
      topCategories: dashboard.spendingByCategory.slice(0, 5),
      budgetUsage: dashboard.budgetUsage,
      recurringCharges: dashboard.recurringCharges,
    }),
  };
}
