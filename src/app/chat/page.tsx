import { AppShell } from "@/components/app-shell";
import { ChatBox } from "@/components/chat-box";

export default function ChatPage() {
  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Chat</h1>
        <p className="text-sm text-muted-foreground">Ask focused questions. The app queries aggregates before asking AI to summarize.</p>
      </div>
      <ChatBox />
    </AppShell>
  );
}
