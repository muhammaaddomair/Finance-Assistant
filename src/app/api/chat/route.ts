import { NextRequest, NextResponse } from "next/server";
import { answerFinanceQuestion } from "@/lib/ai/finance-assistant";
import { getApiUser } from "@/lib/auth/get-api-user";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

function sseEvent(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function logTiming(label: string, start: number) {
  console.info(`[chat timing] ${label}: ${Date.now() - start}ms`);
}

export async function POST(request: NextRequest) {
  const requestStart = Date.now();
  const wantsStream = request.headers.get("accept")?.includes("text/event-stream");
  const authStart = Date.now();
  const { user, error } = await getApiUser(request);
  logTiming("auth", authStart);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const body = (await request.json()) as { message?: string };
  const message = body.message?.trim();

  if (!message) {
    return NextResponse.json({ error: "Ask a finance question first." }, { status: 400 });
  }

  if (wantsStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        function send(event: string, data: unknown) {
          controller.enqueue(encoder.encode(sseEvent(event, data)));
        }

        try {
          const answerStart = Date.now();
          const supabase = createSupabaseServiceClient();
          const answer = await answerFinanceQuestion(supabase, user.id, message, {
            onToken: (token) => send("token", { token }),
          });
          logTiming("answer", answerStart);
          send("done", answer);
        } catch {
          send("error", { error: "The assistant could not answer that question right now." });
        } finally {
          logTiming("total", requestStart);
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  try {
    const answerStart = Date.now();
    const supabase = createSupabaseServiceClient();
    const answer = await answerFinanceQuestion(supabase, user.id, message);
    logTiming("answer", answerStart);
    logTiming("total", requestStart);
    return NextResponse.json(answer);
  } catch {
    logTiming("total", requestStart);
    return NextResponse.json({ error: "The assistant could not answer that question right now." }, { status: 500 });
  }
}
