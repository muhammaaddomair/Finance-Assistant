import { AppShell } from "@/components/app-shell";
import { BudgetForm } from "@/components/budget-form";

export default function BudgetsPage() {
  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Budgets</h1>
        <p className="text-sm text-muted-foreground">Set monthly category limits and track usage against this month.</p>
      </div>
      <BudgetForm />
    </AppShell>
  );
}
