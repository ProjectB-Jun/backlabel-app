import type { WeekStart } from "@/lib/contracts";

/**
 * 화면에 내는 날짜와 숫자의 표기. 측정 주는 그 주가 시작하는 일요일(한국 날짜)로 적어요.
 * 시각은 한국 시간으로 바꿔 적어요. 서버와 브라우저의 시간대가 달라도 같은 글이 나오게
 * 하려고 시간대를 늘 정해 둬요.
 */

const KST = "Asia/Seoul";

function weekParts(week: WeekStart): { year: number; month: number; day: number } {
  const [year, month, day] = week.split("-").map(Number);
  return { year, month, day };
}

/** 예: 2026년 12월 20일 주 */
export function formatWeek(week: WeekStart): string {
  const { year, month, day } = weekParts(week);
  return `${year}년 ${month}월 ${day}일 주`;
}

/** 예: 12월 20일 주. 같은 해 안에서 줄여 적을 때 써요. */
export function formatWeekShort(week: WeekStart): string {
  const { month, day } = weekParts(week);
  return `${month}월 ${day}일 주`;
}

/** `YYYY-MM-DD`를 2026년 12월 21일로. */
export function formatDate(date: string): string {
  const { year, month, day } = dateParts(date);
  return `${year}년 ${month}월 ${day}일`;
}

/** 큰 날짜 숫자와 그 옆에 적을 해, 달. */
export function dateParts(date: string): { year: number; month: number; day: number } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`날짜를 읽을 수 없어요: ${date}`);
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

const numberFormat = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });

/** 천 단위 쉼표, 소수는 한 자리까지. */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

const dateTimeFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: KST,
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** ISO 8601 시각을 한국 시간으로. 예: 12월 21일 09:05 */
export function formatKstDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`시각을 읽을 수 없어요: ${iso}`);
  }
  const parts = Object.fromEntries(dateTimeFormat.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.month} ${parts.day}일 ${parts.hour}:${parts.minute}`;
}
