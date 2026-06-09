import { FinanceIntent } from "@/types/finance";

export function classifyIntent(message: string): FinanceIntent {
  const lower = message.toLowerCase();

  if (/(i get paid|don't count|do not count|remember|my payday|my rent)/.test(lower)) return "memory_statement";
  if (/(budget|limit|over budget|under budget)/.test(lower)) return "budget_status";
  if (/(subscription|recurring|monthly charge|repeat)/.test(lower)) return "recurring_charges";
  if (/(cut back|save money|reduce|where can i cut)/.test(lower)) return "cutback_suggestions";
  if (/(summarize|summary|overview|how am i doing)/.test(lower)) return "summary";
  if (/(more than usual|compare|versus|vs|last month|usual)/.test(lower)) return "compare_periods";
  if (/(biggest|largest|highest|most expensive)/.test(lower)) return "biggest_purchase";
  if (/(item|purchase|transaction|thing|merchant).*(spend|spent|cost).*(most|highest|largest|biggest)/.test(lower)) return "biggest_purchase";
  if (/(spend|spent|cost).*(most|highest|largest|biggest).*(item|purchase|transaction|thing|merchant)/.test(lower)) return "biggest_purchase";
  if (/(spend|spent|how much|total).*(groceries|grocery|food|restaurant|transport|shopping|rent|utilities|coffee|category)/.test(lower)) {
    return "spending_by_category";
  }
  if (/(how much|total|spend|spent)/.test(lower)) return "spending_by_category";

  return "unknown";
}

export function extractCategory(message: string) {
  const lower = message.toLowerCase();
  const categories = [
    "groceries",
    "grocery",
    "restaurants",
    "restaurant",
    "food",
    "transport",
    "shopping",
    "rent",
    "utilities",
    "coffee",
    "travel",
    "health",
  ];
  const found = categories.find((category) => lower.includes(category));

  if (!found) return null;
  if (found === "grocery") return "Groceries";
  if (found === "restaurant") return "Restaurants";
  return found.replace(/\b\w/g, (letter) => letter.toUpperCase());
}
