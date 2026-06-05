import { NextRequest, NextResponse } from "next/server";
import { getBudgetUsage } from "@/lib/finance/queries";
import { getApiUser } from "@/lib/auth/get-api-user";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { titleCase } from "@/lib/utils";

export async function GET(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  try {
    const budgets = await getBudgetUsage(createSupabaseServiceClient(), user.id);
    return NextResponse.json({ budgets });
  } catch {
    return NextResponse.json({ error: "Could not load budgets." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const body = (await request.json()) as { category?: string; monthly_limit?: number };
  const category = titleCase(body.category ?? "");
  const monthlyLimit = Number(body.monthly_limit);

  if (!category || !Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
    return NextResponse.json({ error: "Enter a category and a positive monthly limit." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { error: upsertError } = await supabase
      .from("budgets")
      .upsert({ user_id: user.id, category, monthly_limit: monthlyLimit }, { onConflict: "user_id,category" });

    if (upsertError) throw upsertError;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save budget." }, { status: 500 });
  }
}
