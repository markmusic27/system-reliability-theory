"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { Reader } from "@/lib/auth";

import styles from "./Header.module.css";
import Mark from "./Mark";

const THEME_KEY = "reliability.theme";

type Theme = "light" | "dark";

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function serverTheme(): Theme {
  return "dark";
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

/** Who is signed in, or a way to. It sits left of the theme switch, so nothing shifts when it arrives. */
function Account() {
  const [reader, setReader] = useState<Reader | null>();
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const pressOutside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", pressOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", pressOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    let live = true;
    fetch("/auth/session")
      .then((response) => response.json() as Promise<{ reader: Reader | null }>)
      .then(
        (session) => live && setReader(session.reader),
        // Offline, say: better to show nothing than the wrong answer.
        () => {},
      );
    return () => {
      live = false;
    };
  }, []);

  if (reader === undefined) return null;

  if (!reader) {
    return (
      <a
        href="/login"
        className={`${styles.control} ${styles.account}`}
        aria-label="Sign in"
        title="Not signed in"
      >
        <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="5.25" r="3" />
          <path d="M2.25 14.25a5.75 5.75 0 0 1 11.5 0" />
        </svg>
        <span className={styles.label}>Sign in</span>
      </a>
    );
  }

  return (
    <div
      ref={menu}
      className={`${styles.account} ${styles.menu}`}
      onBlur={(event) => {
        // Tabbing past the last item closes it.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={`${styles.control} ${styles.reader}`}
        onClick={() => setOpen(!open)}
        aria-label={`Account: ${reader.name}`}
        aria-expanded={open}
        aria-controls="account-menu"
      >
        {reader.picture && !broken ? (
          // A small picture from Google's own CDN; nothing for next/image to gain.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.picture}
            src={reader.picture}
            alt=""
            onError={() => setBroken(true)}
          />
        ) : (
          <span className={styles.picture}>{reader.name.charAt(0).toUpperCase()}</span>
        )}
        <span className={styles.label}>{reader.name}</span>
      </button>
      <div id="account-menu" className={styles.panel} hidden={!open}>
        <p className={styles.email}>{reader.email}</p>
        <form action="/auth/logout" method="post">
          <button type="submit" className={styles.item}>
            <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6.25 1.75h-4.5v12.5h4.5M10.5 4.75 13.75 8l-3.25 3.25M13.75 8h-8" />
            </svg>
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, currentTheme, serverTheme);
  const dark = theme === "dark";

  useEffect(() => {
    const followOtherTabs = (event: StorageEvent) => {
      if (event.key !== THEME_KEY && event.key !== null) return;
      applyTheme(event.newValue === "light" ? "light" : "dark");
    };
    window.addEventListener("storage", followOtherTabs);
    return () => window.removeEventListener("storage", followOtherTabs);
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

/**
 * The same bar on every page. On the home page it floats over the dark cover
 * and takes the page's colors once the cover has passed. There and on chapter
 * pages it steps aside while reading down. Everywhere, the mark gives way to
 * the course name on scroll.
 */
function useBarScroll(home: boolean, hides: boolean) {
  const [state, setState] = useState({ past: false, away: false, named: false });

  useEffect(() => {
    let last = window.scrollY;
    const read = () => {
      const y = window.scrollY;
      const past = !home || y > window.innerHeight - 68;
      const named = y > (home ? window.innerHeight * 0.4 : 48);
      const moved = y - last;
      last = y;
      if (home) document.documentElement.toggleAttribute("data-past-cover", past);
      setState((prev) => {
        const away = !hides || y < 160 ? false : moved > 4 ? true : moved < -4 ? false : prev.away;
        return prev.past === past && prev.away === away && prev.named === named
          ? prev
          : { past, away, named };
      });
    };
    const frame = requestAnimationFrame(read);
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
      document.documentElement.removeAttribute("data-past-cover");
    };
  }, [home, hides]);

  return state;
}

export default function Header() {
  const pathname = usePathname() ?? "/";
  const home = pathname === "/";
  // The lesson and quiz pin their own bar at 52px, directly under this one.
  // While this one is away, that bar rises to the top by --nav-shift (globals.css).
  const compact = pathname.startsWith("/chapter/");
  const { past, away, named } = useBarScroll(home, home || compact);
  const onQuiz = pathname === "/review" || pathname.startsWith("/review/");
  const onLibrary = pathname === "/library" || pathname.startsWith("/library/");

  // The login page is a cover of its own.
  if (pathname === "/login") return null;

  return (
    <header
      className={[
        styles.header,
        compact ? styles.compact : "",
        home ? styles.floating : "",
        home && !past ? styles.overCover : "",
        away ? styles.away : "",
        named ? styles.named : "",
      ].join(" ")}
      data-away={(compact && away) || undefined}
    >
      <div className={styles.rail}>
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
        <Link href="/" className={styles.center} aria-label="System Reliability Theory home">
          <Mark className={styles.mark} />
          <span className={styles.wordmark} aria-hidden="true">
            System Reliability Theory
          </span>
        </Link>
        <div className={styles.side}>
          <Account />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
