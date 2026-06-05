import OpenAI from "openai";
import { ReceiptExtraction } from "@/types/finance";

export async function extractReceiptDetails(imageUrl: string): Promise<ReceiptExtraction> {
  const fallback: ReceiptExtraction = {
    merchant: null,
    date: null,
    total: null,
    category: null,
    confidence: 0,
  };

  if (!process.env.OPENAI_API_KEY) return fallback;

  try {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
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
    return fallback;
  }
}
