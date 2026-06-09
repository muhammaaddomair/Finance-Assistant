import { NextRequest, NextResponse } from "next/server";
import { getApiUser } from "@/lib/auth/get-api-user";

const DEFAULT_SUPERTONIC_BASE_URL = "http://127.0.0.1:7788";

function logTiming(label: string, start: number) {
  console.info(`[tts timing] ${label}: ${Date.now() - start}ms`);
}

export async function POST(request: NextRequest) {
  const requestStart = Date.now();
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const body = (await request.json()) as { text?: string };
  const text = body.text?.trim();

  if (!text) {
    return NextResponse.json({ error: "Nothing to speak yet." }, { status: 400 });
  }

  if (text.length > 2000) {
    return NextResponse.json({ error: "This answer is too long to read aloud." }, { status: 400 });
  }

  const baseUrl = process.env.SUPERTONIC_BASE_URL ?? DEFAULT_SUPERTONIC_BASE_URL;
  const url = `${baseUrl.replace(/\/$/, "")}/v1/audio/speech`;

  try {
    const synthStart = Date.now();
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.SUPERTONIC_MODEL ?? "supertonic-3",
        input: text,
        voice: process.env.SUPERTONIC_VOICE ?? "M1",
        response_format: process.env.SUPERTONIC_RESPONSE_FORMAT ?? "wav",
        speed: Number(process.env.SUPERTONIC_SPEED ?? 1.08),
        lang: process.env.SUPERTONIC_LANG ?? "en",
      }),
    });
    logTiming("supertonic", synthStart);

    if (!response.ok) {
      const details = await response.text();
      logTiming("total", requestStart);
      return NextResponse.json(
        {
          error: details
            ? `Supertonic could not generate speech: ${details}`
            : "Supertonic could not generate speech. Make sure the local Supertonic server is running.",
        },
        { status: 502 },
      );
    }

    const audio = await response.arrayBuffer();
    logTiming("total", requestStart);
    return new Response(audio, {
      headers: {
        "Content-Type": response.headers.get("content-type") ?? "audio/wav",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    logTiming("total", requestStart);
    return NextResponse.json(
      { error: "Supertonic is not reachable. Start it on localhost:7788, then try again." },
      { status: 503 },
    );
  }
}
