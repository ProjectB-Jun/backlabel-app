"use client";

import type { DrawnPill } from "@/lib/pill";
import { rememberSeen } from "./stored";

/** 지금 드시는 알을 맞추는 화면을 이 사이트 안의 길로 열었는지. 새로 고치거나 주소로 바로 열면 다시 false예요. */
let opened = false;

/** 어느 알을 보다가 가는지도 함께 적어 둬요. 맞추는 화면이 그 알을 뒤에 깔아요. */
export const rememberWay = (pill: DrawnPill & { name: string }) => {
  opened = true;
  rememberSeen(pill);
};

/** 기다려도 화면이 그대로면 앞 화면이 없는 거예요. */
const WAIT_MS = 600;

/** 보던 화면으로 돌아가요. 방문 기록이 늘지 않게 뒤로 가고, 앞 화면이 없으면 `fallback`으로 가요. */
export function goBack(router: { back(): void; push(href: string): void }, fallback: string) {
  if (!opened) return router.push(fallback);
  const { pathname } = window.location;
  router.back();
  setTimeout(() => {
    if (window.location.pathname === pathname) router.push(fallback);
  }, WAIT_MS);
}
