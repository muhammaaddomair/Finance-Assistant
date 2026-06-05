"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { apiFetch } from "@/components/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { AssistantTrace, FinanceIntent } from "@/types/finance";

type Message = {
  role: "user" | "assistant";
  content: string;
  intent?: FinanceIntent;
  trace?: AssistantTrace;
};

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

  async function send(message = input) {
    if (!message.trim()) return;
    setIsLoading(true);
    setInput("");
    setMessages((current) => [...current, { role: "user", content: message }]);

    try {
      const payload = await apiFetch<{ answer?: string; response?: string; intent: FinanceIntent; trace?: AssistantTrace }>("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      setMessages((current) => [
        ...current,
        { role: "assistant", content: payload.answer ?? payload.response ?? "", intent: payload.intent, trace: payload.trace },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        { role: "assistant", content: error instanceof Error ? error.message : "I could not answer that yet.", intent: "unknown" },
      ]);
    } finally {
      setIsLoading(false);
    }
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
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={message.role === "user" ? "ml-auto max-w-[80%] rounded-md bg-primary p-3 text-sm text-primary-foreground" : "max-w-[80%] rounded-md bg-muted p-3 text-sm"}>
                <p>{message.content}</p>
                {message.intent ? <Badge className="mt-2" variant="secondary">{message.intent}</Badge> : null}
                {message.trace ? <TraceDetails trace={message.trace} /> : null}
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about spending, budgets, subscriptions, or summaries..." />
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
