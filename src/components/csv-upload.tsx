"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { apiFetch } from "@/components/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CsvImportResult } from "@/types/finance";

export function CsvUpload() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function upload() {
    if (!file) return;
    setIsLoading(true);
    setError("");
    setResult(null);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const payload = await apiFetch<CsvImportResult>("/api/upload-csv", {
        method: "POST",
        body: formData,
      });
      setResult(payload);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "CSV upload failed.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import transactions</CardTitle>
        <CardDescription>CSV files should include date, merchant or description, amount, and optionally category.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Input accept=".csv,text/csv" type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        <Button onClick={upload} disabled={!file || isLoading}>
          <Upload className="h-4 w-4" />
          {isLoading ? "Importing..." : "Import CSV"}
        </Button>
        {result ? (
          <Alert>
            <AlertTitle>Import complete</AlertTitle>
            <AlertDescription>
              Imported {result.imported} rows, skipped {result.skipped}. {result.errors.slice(0, 3).join(" ")}
            </AlertDescription>
          </Alert>
        ) : null}
        {error ? (
          <Alert>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
