import { NextRequest, NextResponse } from "next/server";
import { listTransactions } from "@/lib/finance/queries";
import { getApiUser } from "@/lib/auth/get-api-user";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export async function GET(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  try {
    const transactions = await listTransactions(createSupabaseServiceClient(), user.id, 500);
    return NextResponse.json({ transactions });
  } catch {
    return NextResponse.json({ error: "Could not load transactions." }, { status: 500 });
  }
}
