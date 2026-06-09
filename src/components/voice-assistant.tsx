"use client";

import { useRef, useState } from "react";
import { Mic, MicOff, Volume2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AssistantTrace, FinanceIntent } from "@/types/finance";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type VoiceState = "idle" | "listening" | "thinking" | "speaking";

type VoiceMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  intent?: FinanceIntent;
  trace?: AssistantTrace;
};

type SpeechRecognitionEventResult = {
  transcript: string;
};

type SpeechRecognitionResultLike = ArrayLike<SpeechRecognitionEventResult> & {
  isFinal?: boolean;
};

type SpeechRecognitionEventLike = {
  results: ArrayLike<SpeechRecognitionResultLike>;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
};

export function VoiceAssistant() {
  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const [state, setState] = useState<VoiceState>("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTranscriptRef = useRef("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  function updateMessage(id: string, update: (message: VoiceMessage) => VoiceMessage) {
    setMessages((current) => current.map((message) => (message.id === id ? update(message) : message)));
  }

  async function authToken() {
    const supabase = createSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("You are not signed in.");
    return token;
  }

  async function speak(text: string) {
    const token = await authToken();
    audioRef.current?.pause();
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);

    const response = await fetch("/api/tts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ text }),
    });

    if (!response.ok) {
      const payload = (await response.json()) as { error?: string };
      throw new Error(payload.error ?? "Could not generate speech.");
    }

    const audioUrl = URL.createObjectURL(await response.blob());
    audioUrlRef.current = audioUrl;
    const audio = new Audio(audioUrl);
    audioRef.current = audio;

    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error("Could not play the generated audio."));
      audio.play().catch(reject);
    });

    URL.revokeObjectURL(audioUrl);
    audioUrlRef.current = null;
  }

  async function ask(message: string) {
    const cleanMessage = message.trim();
    if (!cleanMessage) return;

    const assistantId = crypto.randomUUID();
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content: cleanMessage },
      { id: assistantId, role: "assistant", content: "" },
    ]);
    setState("thinking");

    try {
      const token = await authToken();
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: cleanMessage }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? "Request failed.");
      }

      if (!response.body) throw new Error("The assistant response was empty.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalAnswer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const event = rawEvent.split("\n").find((line) => line.startsWith("event: "))?.slice(7);
          const dataLine = rawEvent.split("\n").find((line) => line.startsWith("data: "));
          if (!event || !dataLine) continue;
          const data = JSON.parse(dataLine.slice(6)) as {
            token?: string;
            answer?: string;
            response?: string;
            intent?: FinanceIntent;
            trace?: AssistantTrace;
            error?: string;
          };

          if (event === "token" && data.token) {
            finalAnswer += data.token;
            updateMessage(assistantId, (current) => ({ ...current, content: current.content + data.token }));
          }

          if (event === "done") {
            finalAnswer = data.answer ?? data.response ?? finalAnswer;
            updateMessage(assistantId, (current) => ({
              ...current,
              content: finalAnswer,
              intent: data.intent,
              trace: data.trace,
            }));
          }

          if (event === "error") throw new Error(data.error ?? "I could not answer that yet.");
        }
      }

      setState("speaking");
      await speak(finalAnswer);
      setState("idle");
    } catch (askError) {
      setError(askError instanceof Error ? askError.message : "Voice assistant failed.");
      updateMessage(assistantId, (current) => ({
        ...current,
        content: askError instanceof Error ? askError.message : "Voice assistant failed.",
        intent: "unknown",
      }));
      setState("idle");
    }
  }

  function startListening() {
    setError(null);
    setTranscript("");
    finalTranscriptRef.current = "";

    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      setError("Voice input is not supported in this browser. Try Chrome or Edge.");
      return;
    }

    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onresult = (event) => {
      const latest = event.results[event.results.length - 1];
      const spoken = latest?.[0]?.transcript?.trim() ?? "";
      if (!spoken) return;
      setTranscript(spoken);
      finalTranscriptRef.current = spoken;
      if (latest.isFinal) finalTranscriptRef.current = spoken;
    };
    recognition.onerror = () => {
      setError("Could not hear voice input. Check microphone permission and try again.");
      setState("idle");
    };
    recognition.onend = () => {
      const spoken = finalTranscriptRef.current;
      if (spoken.trim()) {
        void ask(spoken);
        return;
      }
      setState("idle");
    };
    recognition.start();
    setState("listening");
  }

  function stopListening() {
    recognitionRef.current?.stop();
    setState("idle");
  }

  const isBusy = state === "thinking" || state === "speaking";
  const statusText =
    state === "listening"
      ? transcript || "Listening..."
      : state === "thinking"
        ? "Thinking..."
        : state === "speaking"
          ? "Speaking..."
          : "Tap the microphone to ask.";

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="min-h-[560px] overflow-hidden">
        <CardContent className="flex min-h-[560px] min-w-0 flex-col items-center justify-center gap-6 p-6 text-center">
          <button
            aria-label={state === "listening" ? "Stop listening" : "Start voice input"}
            className="flex h-32 w-32 shrink-0 items-center justify-center rounded-full border bg-primary text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-60 sm:h-40 sm:w-40"
            disabled={isBusy}
            onClick={state === "listening" ? stopListening : startListening}
            type="button"
          >
            {state === "listening" ? <MicOff className="h-12 w-12 sm:h-16 sm:w-16" /> : <Mic className="h-12 w-12 sm:h-16 sm:w-16" />}
          </button>
          <div className="min-h-24 w-full max-w-xl overflow-hidden px-2">
            <Badge variant="secondary">{state}</Badge>
            <p className="mx-auto mt-3 max-w-full break-words text-base font-medium leading-6 text-foreground sm:text-lg">{statusText}</p>
            {error ? <p className="mx-auto mt-2 max-w-full break-words text-sm text-destructive">{error}</p> : null}
          </div>
        </CardContent>
      </Card>
      <Card className="min-w-0 overflow-hidden">
        <CardContent className="max-h-[560px] min-w-0 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 ? <p className="text-sm text-muted-foreground">No voice turns yet.</p> : null}
          {messages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "min-w-0 rounded-md bg-primary p-3 text-sm text-primary-foreground" : "min-w-0 rounded-md bg-muted p-3 text-sm"}>
              <div className="flex items-start gap-2">
                {message.role === "assistant" ? <Volume2 className="mt-0.5 h-4 w-4 shrink-0" /> : <Mic className="mt-0.5 h-4 w-4 shrink-0" />}
                <p className="min-w-0 flex-1 break-words leading-5">{message.content || "..."}</p>
              </div>
              {message.intent ? <Badge className="mt-2" variant="secondary">{message.intent}</Badge> : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
