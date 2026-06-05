export type TransactionSource = "csv" | "receipt" | "manual";

export type FinanceIntent =
  | "spending_by_category"
  | "biggest_purchase"
  | "compare_periods"
  | "summary"
  | "cutback_suggestions"
  | "budget_status"
  | "recurring_charges"
  | "memory_statement"
  | "unknown";

export type AssistantTrace = {
  intent: string;
  dataSource: string;
  dateRange?: {
    start: string;
    end: string;
  };
  filters?: Record<string, string | number | boolean | null>;
  rowsScanned?: number;
  llmInputPolicy: "aggregate_only" | "receipt_image" | "none";
  rawTransactionsSentToLLM: false;
  notes?: string[];
};

export type AssistantAnswer = {
  answer: string;
  response: string;
  intent: FinanceIntent;
  trace: AssistantTrace;
};

export type Transaction = {
  id: string;
  user_id: string;
  date: string;
  merchant: string;
  amount: number;
  category: string | null;
  source: TransactionSource;
  raw?: Record<string, unknown> | null;
  created_at?: string;
};

export type NormalizedTransaction = {
  date: string;
  merchant: string;
  amount: number;
  category: string;
  source: "csv";
  raw: Record<string, unknown>;
};

export type CsvImportResult = {
  imported: number;
  skipped: number;
  errors: string[];
};

export type Budget = {
  id: string;
  user_id: string;
  category: string;
  monthly_limit: number;
  created_at?: string;
};

export type BudgetUsage = {
  category: string;
  monthly_limit: number;
  spent: number;
  percent: number;
  status: "ok" | "warning" | "exceeded";
};

export type SpendingCategory = {
  category: string;
  amount: number;
};

export type RecurringCharge = {
  merchant: string;
  amount: number;
  category: string;
  occurrences: number;
  lastDate: string;
};

export type ReceiptExtraction = {
  merchant: string | null;
  date: string | null;
  total: number | null;
  category: string | null;
  confidence: number;
};

export type DashboardData = {
  totalSpendingThisMonth: number;
  spendingByCategory: SpendingCategory[];
  recentTransactions: Transaction[];
  budgetUsage: BudgetUsage[];
  recurringCharges: RecurringCharge[];
};
