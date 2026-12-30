import { NextResponse } from "next/server";

import { isEmailAllowed } from "@/lib/allowed-emails";
import { isConfirmedGoogleUser, siteOrigin } from "@/lib/auth";
import { createSupabase } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = siteOrigin(request.url);
  const headers = { "Cache-Control": "private, no-store" };
  const to = (path: string) =>
    NextResponse.redirect(new URL(path, origin), { status: 303, headers });
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return to("/login?error=oauth");

  try {
    const supabase = await createSupabase();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    if (!data.session || !isConfirmedGoogleUser(data.user) || !isEmailAllowed(data.user?.email)) {
      // Signing out clears the session cookies the exchange just set.
      await supabase.auth.signOut({ scope: "local" });
      return to("/login?error=unauthorized");
    }
    return to("/");
  } catch {
    return to("/login?error=oauth");
  }
}
