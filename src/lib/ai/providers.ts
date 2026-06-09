import OpenAI from "openai";

export type AiProviderName = "OpenAI" | "Groq";

export type AiProvider = {
  name: AiProviderName;
  client: OpenAI;
  chatModel: string;
  visionModel: string;
};

const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

export function aiProviders(): AiProvider[] {
  const providers: AiProvider[] = [];
  const openAiKey = process.env.OPENAI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY ?? (openAiKey?.startsWith("gsk_") ? openAiKey : undefined);

  if (groqKey) {
    providers.push({
      name: "Groq",
      client: new OpenAI({
        apiKey: groqKey,
        baseURL: process.env.GROQ_BASE_URL ?? GROQ_BASE_URL,
      }),
      chatModel: process.env.GROQ_MODEL ?? "llama-3.1-8b-instant",
      visionModel: process.env.GROQ_VISION_MODEL ?? process.env.GROQ_MODEL ?? "llama-3.1-8b-instant",
    });
  }

  if (openAiKey && !openAiKey.startsWith("gsk_")) {
    providers.push({
      name: "OpenAI",
      client: new OpenAI({ apiKey: openAiKey }),
      chatModel: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      visionModel: process.env.OPENAI_VISION_MODEL ?? process.env.OPENAI_MODEL ?? "gpt-4o-mini",
    });
  }

  return providers;
}
