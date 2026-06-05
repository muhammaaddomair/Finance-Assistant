import { NextRequest, NextResponse } from "next/server";
import { answerFinanceQuestion } from "@/lib/ai/finance-assistant";
import { getApiUser } from "@/lib/auth/get-api-user";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export async function POST(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const body = (await request.json()) as { message?: string };
  const message = body.message?.trim();

  if (!message) {
    return NextResponse.json({ error: "Ask a finance question first." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    await supabase.from("chat_messages").insert({ user_id: user.id, role: "user", content: message });
    const answer = await answerFinanceQuestion(supabase, user.id, message);
    await supabase.from("chat_messages").insert({ user_id: user.id, role: "assistant", content: answer.answer });
    return NextResponse.json(answer);
  } catch {
    return NextResponse.json({ error: "The assistant could not answer that question right now." }, { status: 500 });
  }
}
