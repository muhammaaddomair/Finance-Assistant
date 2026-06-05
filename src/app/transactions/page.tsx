"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiFetch } from "@/components/api";
import { TransactionTable } from "@/components/transaction-table";
import { Transaction } from "@/types/finance";

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<{ transactions: Transaction[] }>("/api/transactions")
      .then((payload) => setTransactions(payload.transactions))
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Could not load transactions."));
  }, []);

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Transactions</h1>
        <p className="text-sm text-muted-foreground">Imported CSV and saved receipt transactions.</p>
      </div>
      {error ? <div className="mb-4 rounded-lg border bg-card p-4 text-sm text-destructive">{error}</div> : null}
      <TransactionTable transactions={transactions} />
    </AppShell>
  );
}
