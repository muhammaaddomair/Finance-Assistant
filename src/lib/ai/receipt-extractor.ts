import { aiProviders } from "@/lib/ai/providers";
import { ReceiptExtraction } from "@/types/finance";

export async function extractReceiptDetails(imageUrl: string): Promise<ReceiptExtraction> {
  const fallback: ReceiptExtraction = {
    merchant: null,
    date: null,
    total: null,
    category: null,
    confidence: 0,
  };

  const providers = aiProviders();
  if (providers.length === 0) return fallback;

  for (const provider of providers) {
    try {
      const response = await provider.client.chat.completions.create({
        model: provider.visionModel,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Extract receipt expense details as JSON with keys merchant, date, total, category, confidence. Use ISO date when visible. Use null for unreadable fields. Confidence is 0 to 1.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Extract the receipt details." },
              { type: "image_url", image_url: { url: imageUrl } },
            ],
          },
        ],
      });

      const parsed = JSON.parse(response.choices[0]?.message.content ?? "{}") as Partial<ReceiptExtraction>;
      return {
        merchant: parsed.merchant ?? null,
        date: parsed.date ?? null,
        total: typeof parsed.total === "number" ? parsed.total : null,
        category: parsed.category ?? null,
        confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0,
      };
    } catch {
      continue;
    }
  }

  return fallback;
}
