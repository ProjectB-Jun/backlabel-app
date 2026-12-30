"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import type { BottleView } from "./engine";
import type { BottleFace } from "./label";
import { prepareSound } from "./sound";

/** 브라우저가 그리는 도구를 거둬 갔을 때 다시 그려 보는 횟수. */
const MAX_RETRIES = 2;

/**
 * 화면이 움직일 준비를 마칠 때까지 기다리지 않고 3D 파일을 먼저 받아요. 통이 있는 부품의 파일에서만 불러요.
 * 받지 못했을 때의 처리는 `useBottleView`가 다시 부를 때 해요.
 */
export function fetchEngineEarly() {
  if (typeof window !== "undefined") import("./engine").catch(() => {});
}

export function prefersStill(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const never = () => false;

/** 3D 통을 그리지 못했는지. 통 밖의 안내 글(`BottleIntro`)도 알아야 해서 부품 밖에 둬요. */
let flat = false;
/** 지금 화면에 3D 통이 있는지. 머리의 소리 단추가 알아야 해요. */
let drawn = false;
const watchers = new Set<() => void>();

function setDrawn(next: boolean) {
  if (drawn === next) return;
  drawn = next;
  for (const watcher of watchers) watcher();
}

function setFlat(next: boolean) {
  if (flat === next) return;
  flat = next;
  for (const watcher of watchers) watcher();
}

function watchView(watcher: () => void) {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}

/** 3D 통을 그리지 못했거나 그리던 것을 잃었으면 true. 그려 보기 전과 서버에서는 false이고, 다시 그리면 false로 돌아와요. */
export const useFlat = () => useSyncExternalStore(watchView, () => flat, () => false);

/** 지금 화면에 돌릴 수 있는 3D 통이 있으면 true. 서버에서는 false예요. */
export const useDrawn = () => useSyncExternalStore(watchView, () => drawn, () => false);

/**
 * 약통을 그리는 자리를 준비해요. 3D 파일을 받아 다 그리면 그 화면을 돌려주고, 그 전이나 그리지
 * 못하는 기기에서는 null이에요. null인 동안 부품은 같은 자리에 글자를 보여 줘요.
 *
 * `columns`가 바뀌면(화면을 돌리거나 창을 넓히면) 선반을 새로 짜요.
 */
export function useBottleView(
  host: RefObject<HTMLElement | null>,
  faces: readonly BottleFace[],
  columns: number | null,
  big = false,
  /** 처음 그릴 때 통이 책상 밖에서 들어올지 물어요. */
  enters: () => boolean = never,
): BottleView | null {
  const [view, setView] = useState<BottleView | null>(null);
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    const element = host.current;
    if (!element || columns === null || faces.length === 0) return;
    let gone = false;
    let mounted: BottleView | null = null;
    let waitForReturn: (() => void) | null = null;

    const onLost = () => {
      mounted = null;
      setView(null);
      setDrawn(false);
      setFlat(true);
      if (retries >= MAX_RETRIES) return;
      // 다른 앱에 다녀오면 문맥을 잃는 휴대폰이 있어요. 화면이 다시 보일 때 한 번 더 그려요.
      waitForReturn = () => {
        if (document.visibilityState === "visible") setRetries((n) => n + 1);
      };
      document.addEventListener("visibilitychange", waitForReturn);
    };

    // 그리지 못했을 때 어디에서 멈췄는지 콘솔에 남겨요.
    let step = "load";
    // 3D 파일을 받는 동안 소리를 만들어 둬요. 통이 나타나는 때를 늦추지 않아요.
    prepareSound();
    import("./engine")
      .then(async ({ BottleView: View, loadDesk }) => {
        await loadDesk();
        if (gone) return;
        step = "webgl";
        const next = new View(element, faces, { columns, big, enter: enters(), font: getComputedStyle(element).fontFamily, onLost });
        mounted = next;
        step = "draw";
        await next.start();
        // 기다리는 사이에 화면을 떠났거나 그리는 도구를 잃었으면 쓰지 않아요.
        if (mounted !== next || gone) return;
        setFlat(false);
        setView(next);
        setDrawn(true);
      })
      .catch((error: unknown) => {
        // 3D 파일을 받지 못했거나 WebGL이 없는 기기. 글자를 그대로 둬요.
        if (gone) return;
        console.warn(`Bottle view failed at ${step}`, error);
        setFlat(true);
        setView(null);
      });

    const observer = new ResizeObserver(() => mounted?.resize());
    observer.observe(element);
    return () => {
      gone = true;
      observer.disconnect();
      if (waitForReturn) document.removeEventListener("visibilitychange", waitForReturn);
      mounted?.dispose();
      setView(null);
      setDrawn(false);
    };
  }, [host, faces, columns, big, enters, retries]);

  return view;
}
