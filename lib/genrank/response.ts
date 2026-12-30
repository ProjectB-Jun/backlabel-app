import type { GenRankFailureKind, RateRemaining } from "@/lib/contracts";

/**
 * 응답 코드와 머리말을 읽는 순수 함수들. 네트워크를 쓰지 않아서 시험에서 바로 불러요.
 *
 * 오류 코드, 머리말 이름과 값의 꼴은 GenRank.com API 문서 2.11.2판에서 읽은 것이에요. 200과 304는
 * 실제 응답으로 확인했고, 오류 응답은 확인 전이에요.
 */

/** 문서의 오류 코드 가운데 실패 종류를 가르는 데 쓰는 것. */
export const ERROR_CODES = {
  rateLimited: "RATE_LIMITED",
  quotaExceeded: "QUOTA_EXCEEDED",
  weekNotMeasured: "WEEK_NOT_MEASURED",
} as const;

/**
 * 응답 코드(와 본문의 code)를 실패 종류로 바꿔요. 실패가 아니면 null.
 *
 * - 401, 403 → unauthorized. 403은 그 키가 그 경로를 부를 수 없다는 뜻이고, 고치려면
 *   키 쪽을 봐야 하는 점이 401과 같아서 함께 묶어요.
 * - 404 + WEEK_NOT_MEASURED → week_not_measured, 그 밖의 404 → not_found
 * - 410(색인에서 빠진 개체) → not_found
 * - 400(매개변수가 틀리거나 없는 지역) → bad_request. 같은 요청을 다시 보내도 결과가 같아요.
 * - 429 + QUOTA_EXCEEDED → quota, 그 밖의 429 → rate_limited
 * - 301(합쳐진 개체) → moved
 * - 503, 500, 그 밖의 코드 → unavailable
 */
export function classifyStatus(httpStatus: number, code: string | null): GenRankFailureKind | null {
  if (httpStatus === 200 || httpStatus === 304) return null;
  switch (httpStatus) {
    case 301:
      return "moved";
    case 400:
      return "bad_request";
    case 410:
      return "not_found";
    case 401:
    case 403:
      return "unauthorized";
    case 404:
      return code === ERROR_CODES.weekNotMeasured ? "week_not_measured" : "not_found";
    case 429:
      return code === ERROR_CODES.quotaExceeded ? "quota" : "rate_limited";
    default:
      return "unavailable";
  }
}

/** 음이 아닌 정수 문자열만 숫자로 바꿔요. 그 밖에는 null. */
function nonNegativeInt(value: string | null | undefined): number | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

/** 머리말이 알려 준 남은 호출 수. 셋 다 없으면 null. */
export function readRemaining(headers: Headers): RateRemaining | null {
  const remaining: RateRemaining = {
    perMinute: nonNegativeInt(headers.get("X-RateLimit-Remaining")),
    perDay: nonNegativeInt(headers.get("X-Quota-Remaining")),
    perMonth: nonNegativeInt(headers.get("X-Quota-Month-Remaining")),
  };
  if (remaining.perMinute === null && remaining.perDay === null && remaining.perMonth === null) {
    return null;
  }
  return remaining;
}

/**
 * 429 본문의 remaining(하루, 한 달)으로 머리말에 없는 값을 채워요.
 * 머리말 값이 있으면 그것을 먼저 써요.
 */
export function mergeBodyRemaining(
  fromHeaders: RateRemaining | null,
  body: { remaining?: { day?: number | null; month?: number | null } } | null,
): RateRemaining | null {
  const day = typeof body?.remaining?.day === "number" ? body.remaining.day : null;
  const month = typeof body?.remaining?.month === "number" ? body.remaining.month : null;
  if (fromHeaders === null && day === null && month === null) return null;
  return {
    perMinute: fromHeaders?.perMinute ?? null,
    perDay: fromHeaders?.perDay ?? day,
    perMonth: fromHeaders?.perMonth ?? month,
  };
}

/** Retry-After 머리말. 문서는 초 단위라고 적었어요. 초가 아니면 null. */
export function readRetryAfterSeconds(headers: Headers): number | null {
  return nonNegativeInt(headers.get("Retry-After"));
}

/** X-RateLimit-Reset 머리말: 분 단위 창이 넘어가는 시각(유닉스 초). 밀리초로 돌려줘요. */
export function readRateLimitResetMs(headers: Headers): number | null {
  const seconds = nonNegativeInt(headers.get("X-RateLimit-Reset"));
  return seconds === null ? null : seconds * 1000;
}

/**
 * 429에서 기다릴 초를 정해요. 머리말의 Retry-After, 본문의 retry_after_seconds,
 * 본문의 retry_at 순서로 봐요. 하나도 없으면 null.
 */
export function retryAfterFrom429(
  headers: Headers,
  body: { retry_after_seconds?: unknown; retry_at?: unknown } | null,
  nowMs: number,
): number | null {
  const fromHeader = readRetryAfterSeconds(headers);
  if (fromHeader !== null) return fromHeader;
  const fromBody = body?.retry_after_seconds;
  if (typeof fromBody === "number" && Number.isFinite(fromBody) && fromBody >= 0) {
    return Math.ceil(fromBody);
  }
  if (typeof body?.retry_at === "string") {
    const at = Date.parse(body.retry_at);
    if (Number.isFinite(at)) return Math.max(0, Math.ceil((at - nowMs) / 1000));
  }
  return null;
}

/** 본문에서 오류 코드를 읽어요. 없으면 null. */
export function readErrorCode(body: unknown): string | null {
  if (body && typeof body === "object" && typeof (body as { code?: unknown }).code === "string") {
    return (body as { code: string }).code;
  }
  return null;
}

/**
 * 301에서 새 ID를 찾아요. 본문의 redirected_to.id를 먼저 보고, 없으면 Location 머리말의
 * `/entities/{id}` 부분을 읽어요. 둘 다 없으면 null.
 */
export function readMovedToId(body: unknown, location: string | null): string | null {
  if (body && typeof body === "object") {
    const target = (body as { redirected_to?: { id?: unknown } }).redirected_to;
    if (target && typeof target.id === "string" && target.id.length > 0) return target.id;
  }
  if (location) {
    const match = /\/entities\/([^/?#]+)/.exec(location);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
  }
  return null;
}

/** 응답 본문이나 meta에서 측정 방법의 판을 읽어요. */
export function readMethodologyVersion(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const top = (body as { methodology_version?: unknown }).methodology_version;
  if (typeof top === "string" && top.length > 0) return top;
  const meta = (body as { meta?: { methodology_version?: unknown } }).meta;
  if (meta && typeof meta.methodology_version === "string" && meta.methodology_version.length > 0) {
    return meta.methodology_version;
  }
  return null;
}
