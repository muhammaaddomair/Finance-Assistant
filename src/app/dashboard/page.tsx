"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiFetch } from "@/components/api";
import { DashboardCard } from "@/components/dashboard-card";
import { SpendingChart } from "@/components/spending-chart";
import { TransactionTable } from "@/components/transaction-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { DashboardData } from "@/types/finance";

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<DashboardData>("/api/dashboard")
      .then(setData)
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Could not load dashboard."));
  }, []);

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">A monthly view of spending, budgets, and recurring charges.</p>
      </div>
      {error ? <Card className="mb-6 p-5 text-sm text-destructive">{error}</Card> : null}
      {!data ? (
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <DashboardCard title="This month" value={formatCurrency(data.totalSpendingThisMonth)} detail="Total imported and receipt spending" />
            <DashboardCard title="Categories" value={String(data.spendingByCategory.length)} detail="Active spending categories" />
            <DashboardCard title="Subscriptions" value={String(data.recurringCharges.length)} detail="Heuristic recurring charges detected" />
          </div>
          <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <Card>
              <CardHeader><CardTitle>Spending by category</CardTitle></CardHeader>
              <CardContent><SpendingChart data={data.spendingByCategory} /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Budget usage</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {data.budgetUsage.length === 0 ? <p className="text-sm text-muted-foreground">No budgets set.</p> : null}
                {data.budgetUsage.map((budget) => (
                  <div key={budget.category} className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span>{budget.category}</span>
                      <span>{Math.round(budget.percent)}%</span>
                    </div>
                    <Progress value={budget.percent} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <Card>
              <CardHeader><CardTitle>Recent transactions</CardTitle></CardHeader>
              <CardContent><TransactionTable transactions={data.recentTransactions} /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Recurring subscriptions</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {data.recurringCharges.length === 0 ? <p className="text-sm text-muted-foreground">No recurring charges detected yet.</p> : null}
                {data.recurringCharges.map((charge) => (
                  <div key={`${charge.merchant}-${charge.amount}`} className="rounded-md border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium">{charge.merchant}</div>
                      <Badge variant="secondary">{formatCurrency(charge.amount)}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{charge.occurrences} occurrences, last on {charge.lastDate}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
