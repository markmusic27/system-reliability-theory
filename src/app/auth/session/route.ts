import { NextResponse } from "next/server";

import { isEmailAllowed } from "@/lib/allowed-emails";
import { isGoogleClaims, readerFromClaims } from "@/lib/auth";
import { createSupabase } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/** Who is signed in, for the nav bar. Null for anyone who couldn't enter. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const supabase = await createSupabase();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!error && claims && isGoogleClaims(claims) && isEmailAllowed(claims.email)) {
      return NextResponse.json({ reader: readerFromClaims(claims) }, { headers });
    }
  } catch {
    // Not configured, or the session can't be checked: nobody is signed in.
  }
  return NextResponse.json({ reader: null }, { headers });
}
