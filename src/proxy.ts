import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isEmailAllowed } from "@/lib/allowed-emails";
import { isGoogleClaims, signInRequired, siteOrigin, supabaseEnvironment } from "@/lib/auth";

const OPEN_PATHS = new Set(["/login", "/auth/login", "/auth/callback", "/auth/logout"]);
/** Vercel serves the build's files from an extra `immutable` folder. */
const STYLE_SHEET = /^\/_next\/static\/(?:immutable\/)?chunks\/.+\.css$/u;

/** Lessons and quiz banks ship in script chunks, so only style sheets are open. */
function isStyleSheet(pathname: string) {
  return STYLE_SHEET.test(pathname);
}

function keepPrivate(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.append("Vary", "Cookie");
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!signInRequired() || OPEN_PATHS.has(pathname) || isStyleSheet(pathname)) {
    return NextResponse.next();
  }

  let response = keepPrivate(NextResponse.next({ request }));
  try {
    const { url, publishableKey } = supabaseEnvironment();
    const supabase = createServerClient(url, publishableKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list) {
          for (const { name, value } of list) request.cookies.set(name, value);
          // Rebuilt so the rest of this request sees the refreshed session.
          response = keepPrivate(NextResponse.next({ request }));
          for (const { name, value, options } of list) {
            response.cookies.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: "lax",
              secure: process.env.NODE_ENV === "production",
              path: "/",
            });
          }
        },
      },
    });
    const { data, error } = await supabase.auth.getClaims();
    if (!error && isGoogleClaims(data?.claims) && isEmailAllowed(data?.claims?.email)) {
      return response;
    }
  } catch {
    // Closed when sign-in is misconfigured or cannot be checked.
  }

  const denied = pathname.startsWith("/_next/")
    ? NextResponse.json({ error: "authentication_required" }, { status: 401 })
    : NextResponse.redirect(new URL("/login", siteOrigin(request.url)), 303);
  for (const cookie of response.cookies.getAll()) denied.cookies.set(cookie);
  return keepPrivate(denied);
}

export const config = {
  // Open: style sheets, fonts, the icon and the login photograph. Everything else needs the session.
  matcher: [
    "/((?!_next/static/css|_next/static/media|_next/static/immutable/media|favicon.ico|icon.svg|fonts/|photographs/login\\.jpg$).*)",
  ],
};
