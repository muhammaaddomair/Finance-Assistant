import { aiProviders } from "@/lib/ai/providers";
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

type AnswerOptions = {
  onToken?: (token: string) => void | Promise<void>;
};

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("LLM provider timed out.")), timeoutMs);
    promise
      .then(resolve)
      .catch(reject)
      .finally(() => clearTimeout(timeout));
  });
}

async function emitToken(options: AnswerOptions | undefined, token: string) {
  if (options?.onToken) await options.onToken(token);
}

async function plainEnglish(message: string, facts: Record<string, unknown>, options?: AnswerOptions) {
  const fallback = JSON.stringify(facts);
  const providers = aiProviders();

  if (providers.length === 0) {
    return `Here is what I found: ${fallback}`;
  }

  for (const provider of providers) {
    try {
      if (options?.onToken) {
        const response = await withTimeout(
          provider.client.chat.completions.create({
            model: provider.chatModel,
            temperature: 0.2,
            stream: true,
            messages: [
              {
                role: "system",
                content:
                  "You are a concise personal finance assistant. Convert compact deterministic finance results into clear plain English. Do not invent facts or imply access to raw transactions beyond the supplied facts.",
              },
              { role: "user", content: `Question: ${message}\nFacts: ${fallback}` },
            ],
          }),
          Number(process.env.LLM_TIMEOUT_MS ?? 8000),
        );
        let streamed = "";
        for await (const chunk of response) {
          const token = chunk.choices[0]?.delta?.content ?? "";
          if (!token) continue;
          streamed += token;
          await emitToken(options, token);
        }
        if (streamed) return streamed;
        continue;
      }

      const response = await withTimeout(
        provider.client.chat.completions.create({
          model: provider.chatModel,
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content:
                "You are a concise personal finance assistant. Convert compact deterministic finance results into clear plain English. Do not invent facts or imply access to raw transactions beyond the supplied facts.",
            },
            { role: "user", content: `Question: ${message}\nFacts: ${fallback}` },
          ],
        }),
        Number(process.env.LLM_TIMEOUT_MS ?? 8000),
      );
      const content = response.choices[0]?.message.content;
      if (content) return content;
    } catch {
      continue;
    }
  }

  return `Here is what I found: ${fallback}`;
}

function baseTrace(intent: FinanceIntent, overrides: Partial<AssistantTrace> = {}): AssistantTrace {
  return {
    intent,
    dataSource: "transactions",
    llmInputPolicy: "aggregate_only",
    rawTransactionsSentToLLM: false,
    notes: ["Queried Postgres first.", "Only compact aggregate results were sent to the LLM provider."],
    ...overrides,
  };
}

function answer(intent: FinanceIntent, text: string, trace: AssistantTrace): AssistantAnswer {
  return { intent, answer: text, response: text, trace };
}

function compareText(currentTotal: number, previousTotal: number, difference: number) {
  if (difference > 0) {
    return `You spent ${formatCurrency(currentTotal)} this month, which is ${formatCurrency(difference)} more than last month's ${formatCurrency(previousTotal)}.`;
  }

  if (difference < 0) {
    return `You spent ${formatCurrency(currentTotal)} this month, which is ${formatCurrency(Math.abs(difference))} less than last month's ${formatCurrency(previousTotal)}.`;
  }

  return `You spent ${formatCurrency(currentTotal)} this month, exactly the same as last month.`;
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

export async function answerFinanceQuestion(
  supabase: SupabaseClient,
  userId: string,
  message: string,
  options: AnswerOptions = {},
): Promise<AssistantAnswer> {
  const intent = classifyIntent(message);

  if (intent === "memory_statement") {
    await supabase.from("user_memories").insert({ user_id: userId, key: "preference", value: message });
    const text = "Got it. I saved that as a simple finance preference for future context.";
    await emitToken(options, text);
    return answer(
      intent,
      text,
      baseTrace(intent, {
        dataSource: "user_memories",
        llmInputPolicy: "none",
        rowsScanned: 0,
        notes: ["Stored a simple user memory after verifying the authenticated user."],
      }),
    );
  }

  if (intent === "unknown") {
    const text =
      "I can answer questions about spending totals, biggest purchases, monthly comparisons, budgets, recurring charges, and summaries once transactions are imported.";
    await emitToken(options, text);
    return answer(
      intent,
      text,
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
    const text = "I do not have transaction data yet. Upload a CSV or save a receipt first, then I can answer this.";
    await emitToken(options, text);
    return answer(
      intent,
      text,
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
      const text = `I did not find matching spending for ${category ?? "that category"} in ${range.label}.`;
      await emitToken(options, text);
      return answer(intent, text, trace);
    }

    const target = category ?? "all categories";
    const text = `You spent ${formatCurrency(total)} on ${target} in ${range.label}.`;
    await emitToken(options, text);
    return answer(intent, text, trace);
  }

  if (intent === "biggest_purchase") {
    const range = resolveDateRange(message);
    const transactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
    const biggest = transactions.sort((a, b) => Number(b.amount) - Number(a.amount))[0];
    const trace = baseTrace(intent, {
      dateRange: { start: range.start, end: range.end },
      rowsScanned: transactions.length,
    });

    if (!biggest) {
      const text = `I did not find purchases in ${range.label}.`;
      await emitToken(options, text);
      return answer(intent, text, trace);
    }

    const text = `Your biggest purchase in ${range.label} was ${formatCurrency(Number(biggest.amount))} at ${biggest.merchant} on ${biggest.date} in ${biggest.category ?? "Uncategorized"}.`;
    await emitToken(options, text);
    return answer(intent, text, trace);
  }

  if (intent === "compare_periods") {
    const comparison = await getComparison(supabase, userId);
    const text = compareText(comparison.currentTotal, comparison.previousTotal, comparison.difference);
    await emitToken(options, text);
    return answer(
      intent,
      text,
      baseTrace(intent, { rowsScanned: comparison.rowsScanned }),
    );
  }

  if (intent === "budget_status") {
    const budgets = await getBudgetUsage(supabase, userId);
    const trace = baseTrace(intent, { dataSource: "budgets + transactions", rowsScanned: budgets.length });
    if (budgets.length === 0) {
      const text = "You have not set any category budgets yet.";
      await emitToken(options, text);
      return answer(intent, text, trace);
    }
    const exceeded = budgets.filter((budget) => budget.status === "exceeded");
    const warning = budgets.filter((budget) => budget.status === "warning");
    const text =
      exceeded.length > 0
        ? `You are over budget in ${exceeded.map((budget) => budget.category).join(", ")}.`
        : warning.length > 0
          ? `You are close to your budget in ${warning.map((budget) => budget.category).join(", ")}.`
          : "You are currently within all tracked category budgets.";
    await emitToken(options, text);
    return answer(intent, text, trace);
  }

  if (intent === "recurring_charges") {
    const transactions = await listTransactions(supabase, userId, 500);
    const recurring = detectRecurring(transactions);
    const trace = baseTrace(intent, { rowsScanned: transactions.length });
    if (recurring.length === 0) {
      const text = "I did not detect recurring monthly charges yet.";
      await emitToken(options, text);
      return answer(intent, text, trace);
    }
    const topRecurring = recurring.slice(0, 5).map((charge) => `${charge.merchant} (${formatCurrency(charge.amount)})`).join(", ");
    const text = `I found recurring charges for ${topRecurring}.`;
    await emitToken(options, text);
    return answer(intent, text, trace);
  }

  if (intent === "cutback_suggestions") {
    const range = currentMonthRange();
    const transactions = await listTransactionsInRange(supabase, userId, range.start, range.end);
    const categories = groupSpendingByCategory(transactions);
    return answer(
      intent,
      await plainEnglish(message, { topCategories: categories.slice(0, 5), range: range.label }, options),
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
    }, options),
    baseTrace(intent, {
      dataSource: "transactions + budgets",
      rowsScanned: dashboard.recentTransactions.length,
    }),
  );
}
