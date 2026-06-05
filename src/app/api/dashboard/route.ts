import { NextRequest, NextResponse } from "next/server";
import { getDashboardData } from "@/lib/finance/queries";
import { createSupabaseAdminClient, requireUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { user, error } = await requireUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  try {
    const dashboard = await getDashboardData(createSupabaseAdminClient(), user.id);
    return NextResponse.json(dashboard);
  } catch {
    return NextResponse.json({ error: "Could not load dashboard data." }, { status: 500 });
  }
}
