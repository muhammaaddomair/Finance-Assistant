import { createClient } from "@supabase/supabase-js";

function createTokenValidationClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("Missing public Supabase environment variables.");
  }

  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getApiUser(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "").trim();

  if (!token) {
    return { user: null, error: "Missing authorization token." };
  }

  const supabase = createTokenValidationClient();
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    return { user: null, error: "Invalid or expired session." };
  }

  return { user: data.user, error: null };
}
