import { NextRequest, NextResponse } from "next/server";
import { getDashboardData } from "@/lib/finance/queries";
import { getApiUser } from "@/lib/auth/get-api-user";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export async function GET(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  try {
    const dashboard = await getDashboardData(createSupabaseServiceClient(), user.id);
    return NextResponse.json(dashboard);
  } catch {
    return NextResponse.json({ error: "Could not load dashboard data." }, { status: 500 });
  }
}
