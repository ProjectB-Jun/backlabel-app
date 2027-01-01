"use client";

import { useMemo, useSyncExternalStore } from "react";
import { browserStorageKey } from "@/lib/contracts/continuity";
import { SCALE_KEY, SCALE_RANGE } from "./scale";

/** 이 브라우저에만 적어 두는 값: 지금 드시는 알의 크기, 카드로 맞춘 크기, 담은 알. 서버로 보내지 않아요. */

interface Stored<T> {
  key: string;
  parse(raw: string): T | null;
}
const watchers = new Set<() => void>();

function subscribe(watcher: () => void) {
  watchers.add(watcher);
  window.addEventListener("storage", watcher);
  return () => {
    watchers.delete(watcher);
    window.removeEventListener("storage", watcher);
  };
}

/** 저장을 막아 둔 브라우저에서는 이 화면을 여는 동안만 들고 있어요. */
const kept = new Map<string, string>();
function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? kept.get(key) ?? "";
  } catch {
    return kept.get(key) ?? "";
  }
}

/** 브라우저에 남겼으면 true. */
export function store<T>({ key }: Stored<T>, value: T | null): boolean {
  let saved = true;
  const text = value === null ? "" : JSON.stringify(value);
  if (value === null) kept.delete(key);
  else kept.set(key, text);
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, text);
  } catch {
    saved = false;
  }
  for (const watcher of watchers) watcher();
  return saved;
}

function useStored<T>(stored: Stored<T>): T | null {
  const raw = useSyncExternalStore(subscribe, () => read(stored.key), () => "");
  return useMemo(() => {
    if (raw === "") return null;
    try {
      return stored.parse(raw);
    } catch {
      return null;
    }
  }, [raw, stored]);
}

export interface MyPill {
  length: number;
  width: number;
}
export const MY_LENGTH = { min: 6, max: 30, step: 0.5 } as const;
export const MY_WIDTH = { min: 4, max: 14, step: 0.5 } as const;
const within = (value: unknown, { min, max }: { min: number; max: number }): value is number => typeof value === "number" && value >= min && value <= max;

export const MY_PILL: Stored<MyPill> = {
  key: browserStorageKey("my-pill"),
  parse(raw) {
    const { length, width } = JSON.parse(raw) as Partial<MyPill>;
    return within(length, MY_LENGTH) && within(width, MY_WIDTH) ? { length, width } : null;
  },
};
export const useMyPill = () => useStored(MY_PILL);

export const SCALE: Stored<number> = {
  key: SCALE_KEY,
  parse(raw) {
    const value = Number(raw);
    return within(value, SCALE_RANGE) ? value : null;
  },
};
export const useScale = () => useStored(SCALE);

export const PICKED: Stored<string[]> = {
  key: browserStorageKey("picked"),
  parse(raw) {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) && value.every((id) => typeof id === "string") ? value : null;
  },
};
const NONE: string[] = [];
/** 담은 알의 신고번호. */
export const usePicked = () => useStored(PICKED) ?? NONE;
