import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(path) {
  try {
    const env = readFileSync(path, "utf8");
    for (const line of env.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const [key, ...valueParts] = trimmed.split("=");
      if (!process.env[key]) process.env[key] = valueParts.join("=");
    }
  } catch {
    // The script can also run with real environment variables.
  }
}

function randomChoice(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function randomAmount(min, max) {
  return Number((min + Math.random() * (max - min)).toFixed(2));
}

function randomDateWithinMonths(monthsBack) {
  const date = new Date();
  date.setDate(date.getDate() - Math.floor(Math.random() * monthsBack * 30));
  return date.toISOString().slice(0, 10);
}

async function getOrCreateSeedUser(supabase) {
  const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (error) throw error;

  const existingUser = data.users[0];
  if (existingUser) return existingUser;

  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email: "demo.finance@example.com",
    password: "DemoFinance123!",
    email_confirm: true,
  });

  if (createError) throw createError;
  return created.user;
}

loadEnvFile(".env.local");

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const user = await getOrCreateSeedUser(supabase);

const merchantCatalog = [
  { merchant: "FreshMart", category: "Groceries", min: 18, max: 145 },
  { merchant: "Metro Grocery", category: "Groceries", min: 22, max: 160 },
  { merchant: "Shell", category: "Transport", min: 28, max: 95 },
  { merchant: "Uber", category: "Transport", min: 8, max: 42 },
  { merchant: "Netflix", category: "Entertainment", min: 15.49, max: 15.49 },
  { merchant: "Spotify", category: "Entertainment", min: 10.99, max: 10.99 },
  { merchant: "Amazon", category: "Shopping", min: 12, max: 220 },
  { merchant: "Target", category: "Shopping", min: 20, max: 180 },
  { merchant: "Blue Bottle Coffee", category: "Dining", min: 5, max: 24 },
  { merchant: "Chipotle", category: "Dining", min: 12, max: 38 },
  { merchant: "City Electric", category: "Utilities", min: 85, max: 210 },
  { merchant: "Water Utility", category: "Utilities", min: 35, max: 90 },
  { merchant: "CVS Pharmacy", category: "Health", min: 9, max: 75 },
  { merchant: "Gym Monthly", category: "Fitness", min: 39, max: 39 },
];

const budgets = [
  { user_id: user.id, category: "Groceries", monthly_limit: 550 },
  { user_id: user.id, category: "Dining", monthly_limit: 300 },
  { user_id: user.id, category: "Transport", monthly_limit: 240 },
  { user_id: user.id, category: "Shopping", monthly_limit: 350 },
  { user_id: user.id, category: "Entertainment", monthly_limit: 120 },
  { user_id: user.id, category: "Utilities", monthly_limit: 275 },
  { user_id: user.id, category: "Health", monthly_limit: 150 },
  { user_id: user.id, category: "Fitness", monthly_limit: 60 },
];

const transactions = Array.from({ length: 90 }, () => {
  const item = randomChoice(merchantCatalog);
  return {
    user_id: user.id,
    date: randomDateWithinMonths(6),
    merchant: item.merchant,
    amount: randomAmount(item.min, item.max),
    category: item.category,
    source: "manual",
    raw: { seeded: true, seed_name: "random-finance-demo" },
  };
});

const recurringTransactions = [];
for (let offset = 0; offset < 5; offset += 1) {
  const date = new Date();
  date.setMonth(date.getMonth() - offset);
  for (const item of merchantCatalog.filter((merchant) => merchant.min === merchant.max)) {
    recurringTransactions.push({
      user_id: user.id,
      date: new Date(date.getFullYear(), date.getMonth(), 5).toISOString().slice(0, 10),
      merchant: item.merchant,
      amount: item.min,
      category: item.category,
      source: "manual",
      raw: { seeded: true, seed_name: "random-finance-demo", recurring: true },
    });
  }
}

const { error: budgetError } = await supabase
  .from("budgets")
  .upsert(budgets, { onConflict: "user_id,category" });

if (budgetError) {
  if (budgetError.code === "PGRST205" || budgetError.message?.includes("schema cache")) {
    throw new Error("The app tables do not exist yet. Run supabase/schema.sql in the Supabase SQL Editor, then run this seed script again.");
  }
  throw budgetError;
}

const { error: transactionError } = await supabase.from("transactions").insert([
  ...transactions,
  ...recurringTransactions,
]);

if (transactionError) throw transactionError;

console.log(
  JSON.stringify(
    {
      userId: user.id,
      userEmail: user.email,
      budgetsUpserted: budgets.length,
      transactionsInserted: transactions.length + recurringTransactions.length,
    },
    null,
    2,
  ),
);
