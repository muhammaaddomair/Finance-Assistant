import { NextRequest, NextResponse } from "next/server";
import { listTransactions } from "@/lib/finance/queries";
import { createSupabaseAdminClient, requireUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { user, error } = await requireUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  try {
    const transactions = await listTransactions(createSupabaseAdminClient(), user.id, 500);
    return NextResponse.json({ transactions });
  } catch {
    return NextResponse.json({ error: "Could not load transactions." }, { status: 500 });
  }
}
