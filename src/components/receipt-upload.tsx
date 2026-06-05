"use client";

import { useState } from "react";
import { Camera, Save } from "lucide-react";
import { apiFetch } from "@/components/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ReceiptExtraction } from "@/types/finance";
import { formatCurrency } from "@/lib/utils";

type ReceiptResponse = {
  extracted: ReceiptExtraction;
  receiptId: string;
};

export function ReceiptUpload() {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<ReceiptResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  async function extract() {
    if (!file) return;
    setIsLoading(true);
    setError("");
    setData(null);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const extracted = await apiFetch<ReceiptResponse>("/api/receipt", { method: "POST", body: formData });
      setData(extracted);
      setIsReviewOpen(true);
    } catch (extractError) {
      setError(extractError instanceof Error ? extractError.message : "Receipt extraction failed.");
    } finally {
      setIsLoading(false);
    }
  }

  async function saveTransaction() {
    if (!data) return;
    setIsSaving(true);
    setError("");

    try {
      await apiFetch<{ ok: true }>("/api/receipt", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receiptId: data.receiptId }),
      });
      setError("Saved as a receipt transaction.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save receipt.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Extract a receipt</CardTitle>
        <CardDescription>Upload a clear image and the assistant will extract merchant, date, total, and category.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Input accept="image/*" type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        <Button onClick={extract} disabled={!file || isLoading}>
          <Camera className="h-4 w-4" />
          {isLoading ? "Extracting..." : "Extract receipt"}
        </Button>
        {data ? (
          <div className="rounded-lg border p-4 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <div><span className="text-muted-foreground">Merchant:</span> {data.extracted.merchant ?? "Unknown"}</div>
              <div><span className="text-muted-foreground">Date:</span> {data.extracted.date ?? "Unknown"}</div>
              <div><span className="text-muted-foreground">Total:</span> {data.extracted.total ? formatCurrency(data.extracted.total) : "Unknown"}</div>
              <div><span className="text-muted-foreground">Category:</span> {data.extracted.category ?? "Uncategorized"}</div>
            </div>
            <Button className="mt-4" onClick={saveTransaction} disabled={isSaving || !data.extracted.total || !data.extracted.merchant}>
              <Save className="h-4 w-4" />
              {isSaving ? "Saving..." : "Save transaction"}
            </Button>
            <Button className="mt-4 sm:ml-2" variant="outline" onClick={() => setIsReviewOpen(true)}>
              Review details
            </Button>
          </div>
        ) : null}
        {error ? (
          <Alert>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
      <Dialog open={isReviewOpen && Boolean(data)} onOpenChange={setIsReviewOpen}>
        <DialogHeader>
          <DialogTitle>Review receipt extraction</DialogTitle>
          <DialogDescription>Confirm the extracted fields before saving this receipt as a transaction.</DialogDescription>
        </DialogHeader>
        {data ? (
          <DialogContent className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><span className="text-muted-foreground">Merchant:</span> {data.extracted.merchant ?? "Unknown"}</div>
              <div><span className="text-muted-foreground">Date:</span> {data.extracted.date ?? "Unknown"}</div>
              <div><span className="text-muted-foreground">Total:</span> {data.extracted.total ? formatCurrency(data.extracted.total) : "Unknown"}</div>
              <div><span className="text-muted-foreground">Category:</span> {data.extracted.category ?? "Uncategorized"}</div>
              <div><span className="text-muted-foreground">Confidence:</span> {Math.round(data.extracted.confidence * 100)}%</div>
            </div>
            <Button onClick={saveTransaction} disabled={isSaving || !data.extracted.total || !data.extracted.merchant}>
              <Save className="h-4 w-4" />
              {isSaving ? "Saving..." : "Save transaction"}
            </Button>
          </DialogContent>
        ) : null}
      </Dialog>
    </Card>
  );
}
