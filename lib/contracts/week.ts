/**
 * 측정 주(週).
 *
 * GenRank.com 한국어 지수는 주 1회 측정하고, 한 주는 일요일 0시(한국 시간)에 시작해요.
 * 이 약속에서는 측정 주를 그 일요일의 한국 날짜 `YYYY-MM-DD`로 적어요.
 *
 * 주 시작과 표기는 API 문서 2.11.2판(2026-12-20)을 읽은 것이고, 실제 응답의 값도 이 날짜로 읽혀요.
 */
export type WeekStart = string & { readonly __brand: "WeekStart" };

const WEEK_START_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` 꼴이고 실제로 있는 날짜이며 일요일인지 봐요. */
export function isWeekStart(value: string): value is WeekStart {
  const match = WEEK_START_PATTERN.exec(value);
  if (!match) return false;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  const sameDay =
    date.getUTCFullYear() === Number(y) &&
    date.getUTCMonth() === Number(m) - 1 &&
    date.getUTCDate() === Number(d);
  return sameDay && date.getUTCDay() === 0;
}

/** 문자열을 측정 주로 바꿔요. 일요일 날짜가 아니면 오류를 던져요. */
export function asWeekStart(value: string): WeekStart {
  if (!isWeekStart(value)) {
    throw new Error(`측정 주가 아니에요(일요일 YYYY-MM-DD가 아님): ${value}`);
  }
  return value;
}

/** 직전 측정 주(7일 앞 일요일)를 돌려줘요. */
export function previousWeekStart(week: WeekStart): WeekStart {
  const [y, m, d] = week.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - 7));
  return date.toISOString().slice(0, 10) as WeekStart;
}
