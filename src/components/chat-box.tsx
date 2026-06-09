"use client";

import { useRef, useState } from "react";
import { Mic, Send, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { AssistantTrace, FinanceIntent } from "@/types/finance";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Message = {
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

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

const prompts = [
  "How much did I spend on groceries last month?",
  "What was my biggest purchase in March?",
  "Am I spending more than usual this month?",
  "Summarize my finances.",
  "Where can I cut back?",
];

export function ChatBox() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  function updateMessage(id: string, update: (message: Message) => Message) {
    setMessages((current) => current.map((message) => (message.id === id ? update(message) : message)));
  }

  async function send(message = input) {
    if (!message.trim()) return;
    setIsLoading(true);
    setInput("");
    const assistantId = crypto.randomUUID();
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content: message },
      { id: assistantId, role: "assistant", content: "" },
    ]);

    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("You are not signed in.");

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? "Request failed.");
      }

      if (!response.body) throw new Error("The assistant response was empty.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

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
            updateMessage(assistantId, (current) => ({ ...current, content: current.content + data.token }));
          }

          if (event === "done") {
            updateMessage(assistantId, (current) => ({
              ...current,
              content: data.answer ?? data.response ?? current.content,
              intent: data.intent,
              trace: data.trace,
            }));
          }

          if (event === "error") {
            throw new Error(data.error ?? "I could not answer that yet.");
          }
        }
      }
    } catch (error) {
      updateMessage(assistantId, (current) => ({
        ...current,
        content: error instanceof Error ? error.message : "I could not answer that yet.",
        intent: "unknown",
      }));
    } finally {
      setIsLoading(false);
    }
  }

  async function speak(message: Message) {
    if (!message.content.trim()) return;
    setVoiceError(null);
    setSpeakingMessageId(message.id);

    try {
      audioRef.current?.pause();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("You are not signed in.");

      const response = await fetch("/api/tts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: message.content }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? "Could not generate speech.");
      }

      const audioUrl = URL.createObjectURL(await response.blob());
      audioUrlRef.current = audioUrl;
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(audioUrl);
        audioUrlRef.current = null;
        setSpeakingMessageId(null);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(audioUrl);
        audioUrlRef.current = null;
        setVoiceError("Could not play the generated audio.");
        setSpeakingMessageId(null);
      };
      await audio.play();
    } catch (error) {
      setVoiceError(error instanceof Error ? error.message : "Could not speak this answer.");
      setSpeakingMessageId(null);
    }
  }

  function toggleVoiceInput() {
    setVoiceError(null);

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError("Voice input is not supported in this browser. Try Chrome or Edge.");
      return;
    }

    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onresult = (event) => {
      const lastResult = event.results[event.results.length - 1];
      const transcript = lastResult?.[0]?.transcript?.trim();
      if (transcript) setInput(transcript);
    };
    recognition.onerror = () => {
      setVoiceError("Could not hear voice input. Check microphone permission and try again.");
      setIsListening(false);
    };
    recognition.onend = () => setIsListening(false);
    recognition.start();
    setIsListening(true);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card className="min-h-[620px]">
        <CardHeader>
          <CardTitle>Finance assistant</CardTitle>
        </CardHeader>
        <CardContent className="flex min-h-[520px] flex-col gap-4">
          <div className="flex-1 space-y-3 overflow-y-auto rounded-lg border bg-background p-4">
            {messages.length === 0 ? <p className="text-sm text-muted-foreground">Ask a question about your spending.</p> : null}
            {messages.map((message) => (
              <div key={message.id} className={message.role === "user" ? "ml-auto max-w-[80%] rounded-md bg-primary p-3 text-sm text-primary-foreground" : "max-w-[80%] rounded-md bg-muted p-3 text-sm"}>
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1">{message.content || "Thinking..."}</p>
                  {message.role === "assistant" && message.content ? (
                    <Button
                      aria-label="Speak answer"
                      className="h-7 w-7 shrink-0"
                      disabled={speakingMessageId === message.id}
                      onClick={() => speak(message)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Volume2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
                {message.intent ? <Badge className="mt-2" variant="secondary">{message.intent}</Badge> : null}
                {message.trace ? <TraceDetails trace={message.trace} /> : null}
              </div>
            ))}
            {voiceError ? <p className="text-xs text-destructive">{voiceError}</p> : null}
          </div>
          <div className="flex gap-2">
            <Textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about spending, budgets, subscriptions, or summaries..." />
            <Button
              aria-label={isListening ? "Stop voice input" : "Start voice input"}
              onClick={toggleVoiceInput}
              size="icon"
              type="button"
              variant={isListening ? "secondary" : "outline"}
            >
              <Mic className="h-4 w-4" />
            </Button>
            <Button size="icon" onClick={() => send()} disabled={isLoading}>
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Try these</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {prompts.map((prompt) => (
            <Button key={prompt} className="h-auto w-full justify-start whitespace-normal text-left" variant="outline" onClick={() => send(prompt)}>
              {prompt}
            </Button>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function TraceDetails({ trace }: { trace: AssistantTrace }) {
  const dateRange = trace.dateRange ? `${trace.dateRange.start} to ${trace.dateRange.end}` : "Not applicable";
  const filters = trace.filters
    ? Object.entries(trace.filters)
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join(", ")
    : "None";

  return (
    <details className="mt-3 rounded-md border border-border/70 bg-background/60 p-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">How this answer was produced</summary>
      <div className="mt-2 space-y-1">
        <p>Intent: {trace.intent}</p>
        <p>Data used: {trace.dataSource}</p>
        <p>Date range: {dateRange}</p>
        <p>Filters: {filters}</p>
        <p>Rows scanned: {trace.rowsScanned ?? 0}</p>
        <p>LLM input policy: {trace.llmInputPolicy.replace("_", " ")}</p>
        <p>Raw transactions sent to LLM: {trace.rawTransactionsSentToLLM ? "yes" : "no"}</p>
      </div>
    </details>
  );
}
