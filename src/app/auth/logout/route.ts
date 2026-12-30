import { NextResponse } from "next/server";

import { hasSameOrigin, siteOrigin } from "@/lib/auth";
import { createSupabase } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403, headers });
  }
  let failed = false;
  try {
    const supabase = await createSupabase();
    failed = Boolean((await supabase.auth.signOut({ scope: "local" })).error);
  } catch {
    failed = true;
  }
  return NextResponse.redirect(
    new URL(failed ? "/login?error=logout" : "/login", siteOrigin(request.url)),
    {
      status: 303,
      headers,
    },
  );
}
