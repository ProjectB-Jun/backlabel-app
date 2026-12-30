"use client";

import { useMemo, useSyncExternalStore } from "react";
import { browserStorageKey } from "@/lib/contracts/continuity";
import { parseSaved, type Saved } from "./saved";

const KEY = browserStorageKey("watch");
const watchers = new Set<() => void>();

function subscribe(watcher: () => void) {
  watchers.add(watcher);
  window.addEventListener("storage", watcher);
  return () => {
    watchers.delete(watcher);
    window.removeEventListener("storage", watcher);
  };
}

/** 저장을 막아 둔 브라우저에서는 읽기만 해도 오류가 나요. */
function read(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** 남겼으면 true. */
export function save(saved: Saved): boolean {
  try {
    if (Object.keys(saved).length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    return false;
  }
  for (const watcher of watchers) watcher();
  return true;
}

export const current = (): Saved => parseSaved(read() || null);

/** 지켜보는 이름. 서버와 첫 그리기에서는 null이에요. */
export function useWatch(): Saved | null {
  const raw = useSyncExternalStore<string | null>(subscribe, read, () => null);
  return useMemo(() => (raw === null ? null : parseSaved(raw || null)), [raw]);
}
