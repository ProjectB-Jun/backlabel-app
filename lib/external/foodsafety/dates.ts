/**
 * 식품안전나라 응답의 날짜 칸을 `YYYY-MM-DD`로 읽어요.
 *
 * 품목제조 신고사항은 `20231215` 꼴로 와요. 다른 자료는 꼴이 다를 수 있어서 흔한 꼴 몇 가지(`20231215103000`,
 * `2023-12-15`, `2023-12-15 10:00:00.0`)도 받고, 읽을 수 없으면 null을 돌려줘요. 없는 날짜(2월 30일 같은 것)도
 * null이에요.
 */

// 날짜 뒤에 시분(4자리)이나 시분초(6자리)가 붙은 꼴도 받아요.
const COMPACT = /^(\d{4})(\d{2})(\d{2})(?:\d{4}|\d{6})?(?!\d)/;
const SEPARATED = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/;

export function toIsoDate(value: unknown): string | null {
  const text = typeof value === "number" && Number.isInteger(value) ? String(value) : value;
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  const match = COMPACT.exec(trimmed) ?? SEPARATED.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

/** 증분 인자(CHNG_DT)로 보낼 꼴 `YYYYMMDD`. `YYYY-MM-DD`가 아니면 null. */
export function toChangedSinceParam(isoDate: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || toIsoDate(isoDate) !== isoDate) return null;
  return isoDate.replace(/-/g, "");
}
