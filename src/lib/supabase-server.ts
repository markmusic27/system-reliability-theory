import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { supabaseEnvironment } from "./auth";

/** For route handlers: reads and writes the session cookies of the current request. */
export async function createSupabase() {
  const store = await cookies();
  const { url, publishableKey } = supabaseEnvironment();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        for (const { name, value, options } of list) {
          store.set(name, value, {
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
}
