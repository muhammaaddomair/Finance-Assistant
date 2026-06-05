import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { normalizeTransactionRow, transactionFingerprint } from "@/lib/finance/normalize-transaction";
import { getApiUser } from "@/lib/auth/get-api-user";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { CsvImportResult, NormalizedTransaction } from "@/types/finance";

function importErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "PGRST205") {
    return "The transactions table does not exist in Supabase yet. Run supabase/schema.sql in the Supabase SQL Editor, then try importing again.";
  }

  if (error instanceof Error && error.message.includes("Missing Supabase")) {
    return "Supabase server environment variables are missing. Check .env.local and restart the dev server.";
  }

  return "Could not import transactions.";
}

export async function POST(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Upload a CSV file." }, { status: 400 });
  }

  const text = await file.text();
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return NextResponse.json({ error: "Could not parse this CSV." }, { status: 400 });
  }

  const result: CsvImportResult = { imported: 0, skipped: 0, errors: [] };
  const seen = new Set<string>();
  const transactions: NormalizedTransaction[] = [];

  parsed.data.forEach((row, index) => {
    const normalized = normalizeTransactionRow(row);
    if (!normalized.transaction) {
      result.skipped += 1;
      result.errors.push(`Row ${index + 2}: ${normalized.error}`);
      return;
    }

    const fingerprint = transactionFingerprint(normalized.transaction);
    if (seen.has(fingerprint)) {
      result.skipped += 1;
      result.errors.push(`Row ${index + 2}: duplicate-looking row skipped.`);
      return;
    }

    seen.add(fingerprint);
    transactions.push(normalized.transaction);
  });

  try {
    if (transactions.length > 0) {
      const supabase = createSupabaseServiceClient();
      const { error: insertError } = await supabase.from("transactions").insert(
        transactions.map((transaction) => ({
          ...transaction,
          user_id: user.id,
        })),
      );

      if (insertError) throw insertError;
    }

    result.imported = transactions.length;
    return NextResponse.json(result);
  } catch (insertError) {
    return NextResponse.json({ error: importErrorMessage(insertError) }, { status: 500 });
  }
}
