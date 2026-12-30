import { NextResponse } from "next/server";

import { parseAllowedEmails } from "@/lib/allowed-emails";
import { siteOrigin } from "@/lib/auth";
import { createSupabase } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = siteOrigin(request.url);
  const headers = { "Cache-Control": "private, no-store" };
  try {
    if (parseAllowedEmails(process.env.ALLOWED_EMAILS).length === 0) {
      throw new Error("No one is allowed in yet.");
    }
    const supabase = await createSupabase();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error || !data.url) throw new Error("Sign-in could not start.");
    return NextResponse.redirect(data.url, { status: 303, headers });
  } catch {
    return NextResponse.redirect(new URL("/login?error=configuration", origin), {
      status: 303,
      headers,
    });
  }
}
