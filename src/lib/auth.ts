import type { User } from "@supabase/supabase-js";

/** Sign-in guards every copy of the site. Only `npm run dev` can be opened up, with SKIP_SIGN_IN=1. */
export function signInRequired() {
  return process.env.NODE_ENV === "production" || process.env.SKIP_SIGN_IN !== "1";
}

export function supabaseEnvironment() {
  const url = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) throw new Error("Supabase is not configured.");
  return { url: new URL(url).origin, publishableKey };
}

/** Where Google sends the reader back to. Set SITE_URL once the site has its address. */
export function siteOrigin(requestUrl: string | URL) {
  const configured = process.env.SITE_URL?.trim();
  return configured ? new URL(configured).origin : new URL(requestUrl).origin;
}

export function hasSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!origin || (site !== null && site !== "same-origin")) return false;
  try {
    return new URL(origin).origin === siteOrigin(request.url);
  } catch {
    return false;
  }
}

function fromGoogle(appMetadata: unknown) {
  if (!appMetadata || typeof appMetadata !== "object" || Array.isArray(appMetadata)) return false;
  const metadata = appMetadata as Record<string, unknown>;
  return (
    metadata.provider === "google" &&
    Array.isArray(metadata.providers) &&
    metadata.providers.includes("google")
  );
}

/** Whether a verified token came from a Google sign-in. Who may enter is decided by the email list. */
export function isGoogleClaims(
  claims: { sub?: unknown; email?: unknown; app_metadata?: unknown } | null | undefined,
) {
  return Boolean(
    claims &&
      typeof claims.sub === "string" &&
      claims.sub &&
      typeof claims.email === "string" &&
      claims.email.trim() &&
      fromGoogle(claims.app_metadata),
  );
}

export type Reader = { name: string; email: string; picture: string | null };

/** The name and picture Google gave, from claims `isGoogleClaims` has passed. */
export function readerFromClaims(claims: { email?: unknown; user_metadata?: unknown }): Reader {
  const metadata = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const text = (...values: unknown[]) =>
    values.find((value): value is string => typeof value === "string" && value.trim() !== "")?.trim();
  const email = text(claims.email) ?? "";
  const picture = text(metadata.avatar_url, metadata.picture);
  return {
    name: text(metadata.full_name, metadata.name) ?? email,
    email,
    picture: picture?.startsWith("https://") ? picture : null,
  };
}

export function isConfirmedGoogleUser(user: User | null | undefined) {
  return Boolean(
    user &&
      !user.is_anonymous &&
      user.email_confirmed_at &&
      typeof user.email === "string" &&
      user.email.trim() &&
      fromGoogle(user.app_metadata) &&
      user.identities?.some((identity) => identity.provider === "google"),
  );
}
