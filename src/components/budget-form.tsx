"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { apiFetch } from "@/components/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { formatCurrency } from "@/lib/utils";
import { BudgetUsage } from "@/types/finance";

export function BudgetForm() {
  const [category, setCategory] = useState("");
  const [monthlyLimit, setMonthlyLimit] = useState("");
  const [budgets, setBudgets] = useState<BudgetUsage[]>([]);
  const [message, setMessage] = useState("");

  async function loadBudgets() {
    const payload = await apiFetch<{ budgets: BudgetUsage[] }>("/api/budgets");
    setBudgets(payload.budgets);
  }

  useEffect(() => {
    loadBudgets().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not load budgets."));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await apiFetch<{ ok: true }>("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, monthly_limit: Number(monthlyLimit) }),
      });
      setCategory("");
      setMonthlyLimit("");
      await loadBudgets();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save budget.");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Monthly budget</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={save}>
            <Input placeholder="Category" value={category} onChange={(event) => setCategory(event.target.value)} required />
            <Input
              placeholder="Monthly limit"
              type="number"
              min="0"
              step="0.01"
              value={monthlyLimit}
              onChange={(event) => setMonthlyLimit(event.target.value)}
              required
            />
            <Button className="w-full">
              <Save className="h-4 w-4" />
              Save budget
            </Button>
          </form>
          {message ? (
            <Alert className="mt-4">
              <AlertDescription>{message}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Usage this month</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {budgets.length === 0 ? <p className="text-sm text-muted-foreground">No budgets yet.</p> : null}
          {budgets.map((budget) => (
            <div key={budget.category} className="space-y-2 rounded-md border p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="font-medium">{budget.category}</div>
                <div className="text-sm text-muted-foreground">
                  {formatCurrency(budget.spent)} / {formatCurrency(budget.monthly_limit)}
                </div>
              </div>
              <Progress value={budget.percent} />
              <p className={budget.status === "exceeded" ? "text-sm text-destructive" : budget.status === "warning" ? "text-sm text-amber-700" : "text-sm text-muted-foreground"}>
                {Math.round(budget.percent)}% used
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
