import type { WeekStart } from "./week";

/**
 * GenRank 접근 함수의 약속. 1번 묶음(lib/genrank/)이 만들고 2번 묶음(수집기)이 써요.
 *
 * - 경로마다 함수 하나를 두고, 성공이든 실패든 값으로 돌려줘요. 예외를 던지지 않아요.
 * - 결과는 `status`로 세 갈래를 나눠요. 받는 쪽은 `status`로 갈라 읽어요.
 *   - `fresh`: 새 응답을 받음. `data`와 `weekStart`가 있어요.
 *   - `not_modified`: 304, 저장본과 바뀐 것이 없음. `data`는 없고 `weekStart`가 있어요.
 *   - `failed`: 실패. `kind`로 까닭을 알려요.
 * - `ok`는 `failed`가 아니면 true예요. 실패만 걸러 낼 때 써도 되지만, 응답 본문을
 *   읽으려면 `status === "fresh"`로 갈라야 해요.
 *
 * 필드 이름과 응답 코드의 뜻은 API 문서 2.11.2판(2026-12-20)에서 읽은 것이에요. 측정 상태와
 * 카테고리 순위는 실제 응답으로 확인했고, 나머지 경로와 오류 응답은 확인 전이에요.
 */

/** 경로마다 하나씩 두는 접근 함수의 이름. 각 경로의 매개변수와 응답 모양은 1번 묶음이 정해요. */
export const GENRANK_ENDPOINTS = [
  "measurementStatus", // 측정 상태
  "categoryRanking", // 카테고리 순위
  "rankingHistory", // 순위 이력
  "aiBreakdown", // AI 서비스별 표
  "citationSources", // 인용 출처
  "entityDetail", // 개체 상세
  "questionResults", // 질문 하나의 답
] as const;

export type GenRankEndpoint = (typeof GENRANK_ENDPOINTS)[number];

/** 결과의 세 갈래. */
export const GENRANK_RESULT_STATUSES = ["fresh", "not_modified", "failed"] as const;

export type GenRankResultStatus = (typeof GENRANK_RESULT_STATUSES)[number];

/**
 * 실패 종류. 응답과의 대응:
 * - 400, 부르기 전에 매개변수가 잘못된 것을 알아챈 경우 → `bad_request`
 *   (다시 불러도 결과가 같으므로 다시 부르지 않아요)
 * - 401, 403 → `unauthorized`
 * - 404, 410 → `not_found`
 * - 분당 한도 초과 429 → `rate_limited`
 * - 하루·한 달 한도 초과 429 → `quota`
 * - 측정이 없거나 끝나지 않은 주 → `week_not_measured`
 * - 503, 그 밖의 서버 오류, 연결 실패, 시간 초과 → `unavailable`
 * - 합쳐진 개체의 301 → `moved`
 */
export const GENRANK_FAILURE_KINDS = [
  "bad_request",
  "rate_limited",
  "quota",
  "unauthorized",
  "not_found",
  "week_not_measured",
  "unavailable",
  "moved",
] as const;

export type GenRankFailureKind = (typeof GENRANK_FAILURE_KINDS)[number];

/**
 * 응답이 알려 준 남은 호출 수. 1번 묶음이 응답 머리말에서 읽어 채워요.
 * 머리말 이름은 API 문서를 따르고, 응답에 없는 값은 null이에요.
 */
export interface RateRemaining {
  perMinute: number | null;
  perDay: number | null;
  perMonth: number | null;
}

/**
 * 응답마다 붙는 정보. 세 갈래 모두에 있어요. 수집기는 이 값을 저장해 두었다가
 * 상태 경로(app/api/status)로 마지막 응답 코드와 남은 한도를 내보내요.
 */
export interface GenRankResponseMeta {
  /** 받은 HTTP 상태 코드(200, 304, 429 같은 것). 연결이 안 돼 응답이 없으면 null. */
  httpStatus: number | null;
  /** 응답 머리말에서 읽은 남은 호출 수. 머리말이 없으면 null. */
  remaining: RateRemaining | null;
  /** 받은 시각, ISO 8601. 응답이 없었으면 포기한 시각. */
  receivedAt: string;
}

/**
 * 조건부 요청 값. 지난 응답이 준 값을 다음 요청에 실어 보내면, 바뀐 것이 없을 때
 * 서버가 본문 없이 304로 답할 수 있어요.
 *
 * 측정 상태에서 304를 받는 것은 실제 응답으로 확인했어요. 문서는 ETag와 If-None-Match만 적었고,
 * Last-Modified로도 304가 되는지는 확인 전이에요. 그래서 두 값을 모두 담을 자리를 두고, 응답에
 * 없는 값은 null로 둬요.
 */
export interface GenRankValidators {
  /** 응답 머리말 ETag 값. 다음 요청의 If-None-Match에 실어요. */
  etag: string | null;
  /** 응답 머리말 Last-Modified 값. 다음 요청의 If-Modified-Since에 실어요. */
  lastModified: string | null;
}

/**
 * 조건부 요청 한 번에 넘기는 값: 저장본에 담아 둔 조건부 요청 값과 그 저장본의 측정 주.
 *
 * 304에는 본문이 없어서 접근 함수가 응답만 보고는 어느 주의 저장본과 같은지 알 수 없어요.
 * 그래서 부르는 쪽이 저장본의 측정 주를 함께 넘기고, 접근 함수는 304를 받으면 이 값을
 * `not_modified` 결과의 `weekStart`로 돌려줘요.
 */
export interface GenRankConditionalRequest extends GenRankValidators {
  /**
   * 이 조건부 요청 값을 담고 있던 저장본의 측정 주. 304에는 본문이 없어서 접근 함수는 이 값을
   * `not_modified` 결과의 측정 주로 돌려줘요. 그래서 꼭 넘겨요. 값이 측정 주(일요일)가 아니면
   * 304가 어느 주인지 알 수 없어서, 접근 함수는 조건부 요청을 보내지 않고 새로 받아요.
   */
  weekStart: WeekStart;
}

/** 접근 함수의 두 번째 매개변수. 경로마다 다른 매개변수(첫 번째)와 따로 둬요. */
export interface GenRankCallOptions {
  /** 저장본에 담아 둔 지난 응답의 조건부 요청 값과 그 측정 주. 없으면 늘 새로 받아요. */
  conditional?: GenRankConditionalRequest;
}

/** 새 응답을 받았어요. */
export interface GenRankFresh<T> {
  ok: true;
  status: "fresh";
  data: T;
  /** 이 응답이 속한 측정 주. */
  weekStart: WeekStart;
  /** 이 응답의 조건부 요청 값. 수집기가 저장본에 함께 담아 다음 요청에 써요. */
  validators: GenRankValidators;
  meta: GenRankResponseMeta;
}

/**
 * 304: 저장본과 바뀐 것이 없어요. API 문서는 바뀌지 않은 응답을 304로 알려 준다고 적고 있어요.
 * 본문이 없으므로 `data`도 없어요. 수집기는 저장본을 그대로 두고 받은 시각만 새로 적어요.
 */
export interface GenRankNotModified {
  ok: true;
  status: "not_modified";
  /** 그대로인 저장본의 측정 주. 조건부 요청을 보낼 때 쓴 저장본의 주예요. */
  weekStart: WeekStart;
  meta: GenRankResponseMeta;
}

/** 실패의 공통 모양. 예외 대신 이 값으로 돌려줘요. */
interface GenRankFailureBase {
  ok: false;
  status: "failed";
  /** 응답이 알려 준 기다릴 초. 429가 아니거나 알려 주지 않았으면 null. */
  retryAfterSeconds: number | null;
  meta: GenRankResponseMeta;
}

/**
 * 301: 합쳐진 개체. API 문서가 새 ID를 돌려주고 그 ID를 저장하라고 적고 있어요.
 * 수집기는 이 ID로 저장해 두고 다시 불러요. `movedToId`는 이 갈래에만 있어요.
 */
export interface GenRankMoved extends GenRankFailureBase {
  kind: "moved";
  /** 응답이 알려 준 새 ID. */
  movedToId: string;
}

/** 301이 아닌 실패. 새 ID가 없으므로 `movedToId`를 실을 수 없어요. */
export interface GenRankOtherFailure extends GenRankFailureBase {
  kind: Exclude<GenRankFailureKind, "moved">;
  movedToId?: never;
}

export type GenRankFailure = GenRankMoved | GenRankOtherFailure;

export type GenRankResult<T> = GenRankFresh<T> | GenRankNotModified | GenRankFailure;

/**
 * 경로 하나를 부르는 함수의 모양. 예외를 던지지 않고 결과를 값으로 돌려줘요.
 * `options.conditional`이 있으면 조건부 요청을 보내고, 바뀐 것이 없으면 `not_modified`를 돌려줘요.
 */
export type GenRankCall<Params, Data> = (
  params: Params,
  options?: GenRankCallOptions,
) => Promise<GenRankResult<Data>>;
