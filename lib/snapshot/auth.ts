import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * 수집기 보호. Vercel 예약 실행은 `Authorization: Bearer <CRON_SECRET>`을 실어 보내요
 * (Vercel 문서 "Securing cron jobs"). 비밀 값이 없거나 머리말이 다르면 거절해요.
 * 길이가 다른 값도 같은 시간에 견주도록 해시를 비교해요.
 */
export function isAuthorizedCron(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization) return false;
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const received = createHash("sha256").update(authorization).digest();
  return timingSafeEqual(expected, received);
}
