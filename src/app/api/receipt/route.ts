import { NextRequest, NextResponse } from "next/server";
import { extractReceiptDetails } from "@/lib/ai/receipt-extractor";
import { getApiUser } from "@/lib/auth/get-api-user";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export async function POST(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Upload a receipt image." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const extension = file.name.split(".").pop() ?? "jpg";
    const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from("receipts").upload(path, file, {
      contentType: file.type,
    });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from("receipts").getPublicUrl(path);
    const extracted = await extractReceiptDetails(data.publicUrl);
    const { data: receipt, error: insertError } = await supabase
      .from("receipt_uploads")
      .insert({ user_id: user.id, image_url: data.publicUrl, extracted })
      .select("id")
      .single();

    if (insertError) throw insertError;
    return NextResponse.json({ extracted, receiptId: receipt.id });
  } catch {
    return NextResponse.json({ error: "Could not extract this receipt. Check storage setup and try a clear image." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const { user, error } = await getApiUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const body = (await request.json()) as { receiptId?: string };
  if (!body.receiptId) return NextResponse.json({ error: "Missing receipt id." }, { status: 400 });

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error: selectError } = await supabase
      .from("receipt_uploads")
      .select("*")
      .eq("id", body.receiptId)
      .eq("user_id", user.id)
      .single();

    if (selectError) throw selectError;
    const extracted = data.extracted as { merchant?: string; date?: string; total?: number; category?: string };

    if (!extracted.merchant || !extracted.total) {
      return NextResponse.json({ error: "Receipt extraction is missing merchant or total." }, { status: 400 });
    }

    const { error: insertError } = await supabase.from("transactions").insert({
      user_id: user.id,
      date: extracted.date ?? new Date().toISOString().slice(0, 10),
      merchant: extracted.merchant,
      amount: extracted.total,
      category: extracted.category ?? "Uncategorized",
      source: "receipt",
      raw: extracted,
    });

    if (insertError) throw insertError;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save receipt transaction." }, { status: 500 });
  }
}
