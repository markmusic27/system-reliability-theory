"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

import catalog from "@/data/catalog.json";
import { formatDay } from "@/lib/plan";

import styles from "./Header.module.css";

const THEME_KEY = "reliability.theme";
const TERM = `${formatDay(catalog[0].date)} – ${formatDay(catalog[catalog.length - 1].date)}`;
const DARK_QUERY = "(prefers-color-scheme: dark)";

type Theme = "light" | "dark";

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

function readSavedTheme() {
  try {
    return window.localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function serverTheme(): Theme {
  return "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

function subscribeToTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, currentTheme, serverTheme);
  const dark = theme === "dark";

  useEffect(() => {
    const system = window.matchMedia(DARK_QUERY);
    const followSystem = () => {
      if (!isTheme(readSavedTheme())) applyTheme(system.matches ? "dark" : "light");
    };
    const followOtherTabs = (event: StorageEvent) => {
      if (event.key !== THEME_KEY && event.key !== null) return;
      if (isTheme(event.newValue)) applyTheme(event.newValue);
      else followSystem();
    };
    system.addEventListener("change", followSystem);
    window.addEventListener("storage", followOtherTabs);
    return () => {
      system.removeEventListener("change", followSystem);
      window.removeEventListener("storage", followOtherTabs);
    };
  }, []);

  function toggle() {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // The choice still holds for this tab when storage is blocked.
    }
  }

  return (
    <button
      type="button"
      className={`${styles.control} ${styles.square}`}
      onClick={toggle}
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <svg className={`${styles.icon} ${styles.sun}`} viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="2.75" />
        <path d="M8 1v1.75M8 13.25V15M1 8h1.75M13.25 8H15M3.05 3.05l1.24 1.24M11.71 11.71l1.24 1.24M12.95 3.05l-1.24 1.24M4.29 11.71l-1.24 1.24" />
      </svg>
      <svg className={`${styles.icon} ${styles.moon}`} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M13.75 9.6A6 6 0 0 1 6.4 2.25a6 6 0 1 0 7.35 7.35Z" />
      </svg>
    </button>
  );
}

/** The installed module, with a validated spare standing just behind it. */
function ModuleMark() {
  return (
    <svg className={styles.mark} viewBox="0 0 14 14" aria-hidden="true">
      <path className={styles.markSpare} d="M5.5 1.5h7v7h-7z" />
      <path className={styles.markModule} d="M1 5h8v8H1z" />
    </svg>
  );
}

export default function Header() {
  const pathname = usePathname() ?? "/";
  // The lesson and quiz pin their own bar at 52px, directly under this one.
  const compact = pathname.startsWith("/chapter/");
  const onQuiz = pathname === "/review" || pathname.startsWith("/review/");
  const onLibrary = pathname === "/library" || pathname.startsWith("/library/");

  return (
    <header className={`${styles.header} ${compact ? styles.compact : ""}`}>
      <div className={styles.rail}>
        <Link href="/" className={styles.brand} aria-label="Reliability Engineering home">
          <ModuleMark />
          <span className={styles.name}>Reliability</span>
          <span className={styles.term}>{TERM}</span>
        </Link>
        <nav className={styles.nav} aria-label="Course">
          <Link
            href="/review"
            className={styles.control}
            aria-label="Quiz"
            aria-current={onQuiz ? "page" : undefined}
            title="Quiz"
          >
            <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5.75 1.75h8.5v8.5h-4v4h-8.5v-8.5h4zM5.75 5.75h8.5M5.75 5.75v8.5M10 1.75v8.5M1.75 10H10" />
            </svg>
            <span className={styles.label}>Quiz</span>
          </Link>
          <ThemeToggle />
          <span className={styles.divider} aria-hidden="true" />
          <Link
            href="/library"
            className={styles.control}
            aria-label="Course content"
            aria-current={onLibrary ? "page" : undefined}
            title="Course content"
          >
            <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4.75 1.75h5.5l3 3v6.5h-8.5zM10 1.75V5h3.25M2.25 4.5v9.25h8.5" />
            </svg>
            <span className={styles.label}>Course content</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
