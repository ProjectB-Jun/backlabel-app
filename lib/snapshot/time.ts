import { previousWeekStart, type WeekStart } from "@/lib/contracts";

/**
 * 한국 시간 기준의 날짜와 주.
 *
 * GenRank.com 한국어 지수의 주와 한도는 한국 시간(UTC+9, 서머타임 없음)을 따라요.
 * 서버는 UTC로 돌므로, 날짜를 셀 때는 9시간을 더한 뒤 UTC 날짜를 읽어요.
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 한국 날짜 `YYYY-MM-DD`. 하루 호출 수를 셀 때 써요. */
export function kstDate(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 그 시각이 속한 측정 주(한국 시간 일요일 0시에 시작). 주 호출 수를 셀 때 써요. */
export function kstWeekStart(now: Date): WeekStart {
  const shifted = new Date(now.getTime() + KST_OFFSET_MS);
  const sunday = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() - shifted.getUTCDay()),
  );
  return sunday.toISOString().slice(0, 10) as WeekStart;
}

/** 다음 한국 자정(UTC 시각). 하루 한도에 걸렸을 때 쉬는 끝으로 써요. */
export function nextKstMidnight(now: Date): Date {
  const shifted = new Date(now.getTime() + KST_OFFSET_MS);
  const nextDay = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1);
  return new Date(nextDay - KST_OFFSET_MS);
}

/** 두 측정 주 가운데 늦은 쪽. 날짜 문자열이라 글자 비교가 곧 날짜 비교예요. */
export function laterWeek(a: WeekStart | null, b: WeekStart | null): WeekStart | null {
  if (a === null) return b;
  if (b === null) return a;
  return a >= b ? a : b;
}

export { previousWeekStart };
