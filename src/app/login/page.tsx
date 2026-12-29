import type { Metadata } from "next";

import nav from "@/components/Header.module.css";
import Mark from "@/components/Mark";

import styles from "./login.module.css";

export const metadata: Metadata = { title: "Sign in" };

const MESSAGES: Record<string, string> = {
  unauthorized: "That Google account isn’t on the list.",
  configuration: "Sign-in isn’t set up on this deployment yet.",
  logout: "Signed out. Sign in again to continue.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  const message = code ? (MESSAGES[code] ?? "Sign-in didn’t finish. Try again.") : null;

  return (
    <main className={styles.cover}>
      <div className={styles.photo} aria-hidden="true" />
      <Mark className={styles.mark} />
      <p className={styles.term}>Course follows Rausand, Barros & Høyland’s textbook</p>
      <h1 className={styles.title}>
        <span className={styles.line}>System Reliability</span>{" "}
        <span className={styles.line}>
          <i>Theory</i>
        </span>
      </h1>
      <div className={`${styles.entry} ${nav.overCover}`}>
        {message ? (
          <p className={styles.message} role="alert">
            {message}
          </p>
        ) : null}
        {/* The home cover's nav pill. A plain link, so signing in needs no script. */}
        <a className={`${nav.control} ${styles.button}`} href="/auth/login">
          Continue with Google
        </a>
      </div>
    </main>
  );
}
