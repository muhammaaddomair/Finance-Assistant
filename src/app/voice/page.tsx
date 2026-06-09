import { AppShell } from "@/components/app-shell";
import { VoiceAssistant } from "@/components/voice-assistant";

export default function VoicePage() {
  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Voice</h1>
        <p className="text-sm text-muted-foreground">Ask by microphone and hear the assistant answer aloud.</p>
      </div>
      <VoiceAssistant />
    </AppShell>
  );
}
