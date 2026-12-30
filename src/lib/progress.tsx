"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import catalog from "@/data/catalog.json";
import { dateHere, empty, plan } from "./plan";
import type { StudyData, ChapterRecord, Attempt, Chapter } from "./types";

const KEY = "reliability.study.v1";
const chapters: Chapter[] = catalog;
const listeners = new Set<() => void>();
const initial = { data: empty, ready: false, today: chapters[0].date, warning: "" };
let state = initial;
const get = () => state;
const server = () => initial;
const emit = () => listeners.forEach((l) => l());
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
export function parseStudy(raw: string | null): StudyData {
  if (!raw) return empty;
  const parsed = JSON.parse(raw);
  if (
    !parsed ||
    parsed.version !== 1 ||
    !parsed.records ||
    !parsed.attempts ||
    Object.values(parsed.attempts).some((v) => !Array.isArray(v))
  )
    throw Error("Different study format");
  return parsed as StudyData;
}
function restore() {
  let data = state.data,
    warning = "";
  try {
    data = parseStudy(localStorage.getItem(KEY));
  } catch {
    warning = "Saved work could not be loaded. This session will stay in memory.";
  }
  state = { data, ready: true, today: dateHere(new Date()), warning };
  emit();
}
function mutate(fn: (d: StudyData) => StudyData) {
  if (!state.ready) restore();
  let base = state.data;
  if (!state.warning) {
    try {
      base = parseStudy(localStorage.getItem(KEY));
    } catch {
      /* use in-memory state */
    }
  }
  const data = fn(base);
  if (data === base) return;
  let warning = state.warning;
  if (!warning) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      warning =
        "Storage is full or disabled. New work is in memory until you leave. Export notes from Course content.";
    }
  }
  state = { ...state, data, warning };
  emit();
}
/** Replace everything saved on this device, or clear it with null. */
export function replaceStudy(next: StudyData | null) {
  if (!state.ready) restore();
  const data = next ?? { ...empty };
  let warning = "";
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    warning =
      "Storage is full or disabled. New work is in memory until you leave. Export notes from Course content.";
  }
  state = { ...state, data, warning };
  emit();
}
export function saveRecord(id: string, patch: ChapterRecord, focus = false) {
  mutate((data) => {
    const prev = data.records[id] || {};
    if (
      (!focus || data.last === id) &&
      Object.keys(patch).every(
        (key) => prev[key as keyof ChapterRecord] === patch[key as keyof ChapterRecord],
      )
    )
      return data;
    return {
      ...data,
      records: { ...data.records, [id]: { ...prev, ...patch } },
      last: focus ? id : data.last,
    };
  });
}
export function saveAttempt(id: string, attempt: Attempt, replaceId?: string) {
  mutate((data) => {
    const list = data.attempts[id] ?? [];
    const index = list.findIndex((r) => r.spec.sessionId === (replaceId ?? attempt.spec.sessionId));
    // An open tab can't turn a completed attempt back into a draft.
    if (index >= 0 && list[index].submitted) return data;
    const updated = list.slice();
    if (index >= 0) updated[index] = attempt;
    else updated.push(attempt);
    return { ...data, attempts: { ...data.attempts, [id]: updated } };
  });
}

export function StudySync() {
  const current = useSyncExternalStore(subscribe, get, server);
  useEffect(() => {
    if (!state.ready) restore();
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY && !state.warning) restore();
    };
    let timer: ReturnType<typeof setTimeout>;
    const midnight = () => {
      clearTimeout(timer);
      const now = new Date();
      const tomorrow = new Date(now);
      tomorrow.setHours(24, 0, 0, 20);
      const today = dateHere(now);
      if (today !== state.today) {
        state = { ...state, today };
        emit();
      }
      timer = setTimeout(midnight, tomorrow.getTime() - now.getTime());
    };
    midnight();
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", midnight);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", midnight);
    };
  }, []);
  return current.warning ? (
    <p role="status" className="storage-warning">
      {current.warning}
    </p>
  ) : null;
}

export function useCourse() {
  const { data, ready, today } = useSyncExternalStore(subscribe, get, server);
  return useMemo(() => ({ ...plan(chapters, data, today), data, ready }), [data, ready, today]);
}
