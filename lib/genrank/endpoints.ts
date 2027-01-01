import { isWeekStart, type GenRankEndpoint, type WeekStart } from "@/lib/contracts";
import {
  DEFAULT_LANGUAGE,
  type AiBreakdownBody,
  type AiBreakdownParams,
  type CategoryRankingBody,
  type CategoryRankingParams,
  type CitationSourcesBody,
  type CitationSourcesParams,
  type CommonParams,
  type EntityDetailBody,
  type EntityDetailParams,
  type MeasurementStatusBody,
  type MeasurementStatusParams,
  type QuestionResultsBody,
  type QuestionResultsParams,
  type RankingHistoryBody,
  type RankingHistoryParams,
} from "./types";

/**
 * 경로마다 요청 주소를 만들고, 응답에서 측정 주를 읽는 규칙. 순수 함수라 네트워크 없이 시험해요.
 *
 * 경로, 매개변수 이름과 범위는 GenRank.com API 문서 2.11.2판에서 읽은 것이에요. 서비스가 부르는
 * `/runs`와 카테고리 순위는 실제로 받아 쓰고 있어요. 질문의 답은 2.13.1판을 읽고 더했고, 나머지 경로는 부르지 않아요.
 */

export const GENRANK_BASE_URL = "https://www.genrank.com/api/v2";

/** 요청 하나. 수집기는 `path`와 `params`를 저장본의 열쇠로 써요. */
export interface GenRankRequest {
  /** 기준 주소 뒤에 붙는 경로. 예: `/categories/example/rankings`. */
  path: string;
  /**
   * 질의 매개변수. 이름 순으로 정렬해요. 같은 요청이면 늘 같은 순서라 저장본 열쇠로
   * 쓸 수 있어요. 여러 번 보내는 매개변수(pin)는 쉼표로 이어 적고, 보낼 때 나눠요.
   */
  params: Readonly<Record<string, string | number>>;
}

export type BuildResult = { ok: true; request: GenRankRequest } | { ok: false; reason: string };

/** 응답에서 측정 주를 읽은 결과. 읽을 수 없거나 맞지 않으면 그 까닭의 실패 종류. */
export type WeekReading = { ok: true; week: WeekStart } | { ok: false; kind: "week_not_measured" | "unavailable" };

export interface EndpointSpec<Params, Body> {
  build(params: Params): BuildResult;
  /** 응답이 속한 측정 주. 읽을 수 없으면 실패 종류를 돌려주고, 결과도 그 실패로 돌려요. */
  weekOf(body: Body, params: Params): WeekReading;
}

/** 읽은 측정 주가 있으면 그 주, 없으면 정해 둔 실패 종류. */
function reading(week: WeekStart | null, missing: "week_not_measured" | "unavailable"): WeekReading {
  return week !== null ? { ok: true, week } : { ok: false, kind: missing };
}

/**
 * 날짜 문자열을 측정 주로 읽어요. `YYYY-MM-DD` 뒤에 시각이 붙어 와도 날짜 부분만 써요.
 * 일요일이 아니면 null.
 */
export function readWeek(value: unknown): WeekStart | null {
  if (typeof value !== "string") return null;
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (value.length > 10 && value[10] !== "T" && value[10] !== " ") return null;
  return isWeekStart(date) ? date : null;
}

/** 여러 날짜 가운데 가장 늦은 측정 주. 날짜 문자열은 사전 순이 곧 시간 순이에요. */
function latestWeek(values: readonly unknown[]): WeekStart | null {
  let latest: WeekStart | null = null;
  for (const value of values) {
    const week = readWeek(value);
    if (week !== null && (latest === null || week > latest)) latest = week;
  }
  return latest;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

// ---------------------------------------------------------------------------
// 매개변수 검사
// ---------------------------------------------------------------------------

class InvalidParam extends Error {}

function language(params: CommonParams): string {
  const value = params.language ?? DEFAULT_LANGUAGE;
  if (value !== "ko" && value !== "en") throw new InvalidParam(`language는 ko나 en이어야 해요: ${String(value)}`);
  return value;
}

/**
 * 경로 한 칸이나 질의 값에 넣는 키, 슬러그, ID를 검사해요. 비었거나, 경로를 바꾸는
 * 글자(`/`, `?`, `#`, `\`)가 있거나, 점만으로 된 값(`.`, `..`)은 거절해요. 점만으로 된
 * 값은 주소에서 앞 경로로 올라가는 뜻이 되어 다른 경로를 부르게 돼요.
 */
function checkedId(name: string, value: string): string {
  if (typeof value !== "string" || value.trim() === "" || /[/?#\\]/.test(value) || /^\.+$/.test(value.trim())) {
    throw new InvalidParam(`${name}이(가) 비었거나 주소에 쓸 수 없는 값이에요`);
  }
  return value;
}

/** 경로 한 칸에 넣을 값. 검사한 뒤 주소에 맞게 바꿔요. */
function slugPart(name: string, value: string): string {
  return encodeURIComponent(checkedId(name, value));
}

function intInRange(name: string, value: number | undefined, min: number, max: number): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new InvalidParam(`${name}은(는) ${min}~${max} 사이 정수여야 해요: ${value}`);
  }
  return value;
}

function weekParam(name: string, value: WeekStart | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (!isWeekStart(value)) throw new InvalidParam(`${name}은(는) 일요일 YYYY-MM-DD여야 해요: ${value}`);
  return value;
}

/** 값이 있는 것만 남기고 이름 순으로 정렬해요. */
function query(entries: Record<string, string | number | undefined>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const name of Object.keys(entries).sort()) {
    const value = entries[name];
    if (value !== undefined) out[name] = value;
  }
  return out;
}

function build(make: () => GenRankRequest): BuildResult {
  try {
    return { ok: true, request: make() };
  } catch (error) {
    if (error instanceof InvalidParam) return { ok: false, reason: error.message };
    throw error;
  }
}

// ---------------------------------------------------------------------------
// 경로 일곱 개
// ---------------------------------------------------------------------------

/**
 * 측정 상태: GET /runs. 응답의 측정 주는 목록에서 가장 늦은 주예요(끝났는지와 상관없이).
 * 끝난 주는 `latestCompletedWeek()`로 따로 골라요. 목록이 비면 week_not_measured.
 */
export const measurementStatus: EndpointSpec<MeasurementStatusParams, MeasurementStatusBody> = {
  build: (params) =>
    build(() => {
      const scope = params.scope ?? "national";
      if (scope !== "national" && scope !== "regional") {
        throw new InvalidParam(`scope는 national이나 regional이어야 해요: ${String(scope)}`);
      }
      return {
        path: "/runs",
        params: query({ language: language(params), scope, weeks: intInRange("weeks", params.weeks, 1, 26) }),
      };
    }),
  weekOf: (body) =>
    reading(latestWeek(asArray(asRecord(body)?.runs).map((run) => asRecord(run)?.week_start)), "week_not_measured"),
};

/** 카테고리 순위: GET /categories/{key}/rankings. 측정 주는 week_start. */
export const categoryRanking: EndpointSpec<CategoryRankingParams, CategoryRankingBody> = {
  build: (params) =>
    build(() => ({
      path: `/categories/${slugPart("categoryKey", params.categoryKey)}/rankings`,
      params: query({
        language: language(params),
        week: weekParam("week", params.week),
        limit: intInRange("limit", params.limit, 1, 100),
        offset: intInRange("offset", params.offset, 0, 10000),
      }),
    })),
  weekOf: (body) => reading(readWeek(asRecord(body)?.week_start), "unavailable"),
};

/** 순위 이력: GET /categories/{key}/history. 측정 주는 weeks 목록의 가장 늦은 주. */
export const rankingHistory: EndpointSpec<RankingHistoryParams, RankingHistoryBody> = {
  build: (params) =>
    build(() => ({
      path: `/categories/${slugPart("categoryKey", params.categoryKey)}/history`,
      params: query({
        language: language(params),
        weeks: intInRange("weeks", params.weeks, 1, 104),
        top: intInRange("top", params.top, 1, 50),
        entity: params.entity === undefined ? undefined : checkedId("entity", params.entity),
      }),
    })),
  weekOf: (body) =>
    reading(latestWeek(asArray(asRecord(body)?.weeks).map((row) => asRecord(row)?.week_start)), "week_not_measured"),
};

/** AI 서비스별 표: GET /categories/{key}/matrix. 측정 주는 window.to_week. */
export const aiBreakdown: EndpointSpec<AiBreakdownParams, AiBreakdownBody> = {
  build: (params) =>
    build(() => {
      const pins = params.pin ?? [];
      if (pins.length > 5) throw new InvalidParam(`pin은 5개까지예요: ${pins.length}개`);
      // 여러 pin은 저장본 열쇠에서 쉼표로 이어 적고 보낼 때 나눠요. 값 안의 쉼표는 값을 둘로
      // 쪼개 다른 개체를 부르게 하므로 거절해요.
      for (const pin of pins) {
        if (checkedId("pin", pin).includes(",")) throw new InvalidParam("pin 값에는 쉼표를 쓸 수 없어요");
      }
      return {
        path: `/categories/${slugPart("categoryKey", params.categoryKey)}/matrix`,
        params: query({
          language: language(params),
          limit: intInRange("limit", params.limit, 1, 50),
          pin: pins.length === 0 ? undefined : pins.join(","),
        }),
      };
    }),
  weekOf: (body) => reading(readWeek(asRecord(asRecord(body)?.window)?.to_week), "unavailable"),
};

/**
 * 인용 출처: GET /categories/{key}/citations. 측정 주는 week_start.
 * 그 카테고리에 아직 인용이 없으면 week_start가 null이라 week_not_measured로 돌려요.
 */
export const citationSources: EndpointSpec<CitationSourcesParams, CitationSourcesBody> = {
  build: (params) =>
    build(() => ({
      path: `/categories/${slugPart("categoryKey", params.categoryKey)}/citations`,
      params: query({
        language: language(params),
        week: weekParam("week", params.week),
        limit: intInRange("limit", params.limit, 1, 50),
        urls: intInRange("urls", params.urls, 0, 10),
      }),
    })),
  weekOf: (body) => reading(readWeek(asRecord(body)?.week_start), "week_not_measured"),
};

/**
 * 개체 상세: GET /entities/{id}. 응답에 측정 주 필드가 없어서, 부른 쪽이 넘긴 asOfWeek를
 * 이 응답의 측정 주로 써요. asOfWeek는 요청에 실어 보내지 않아요.
 *
 * 본문의 질문별 `to_week` 가운데 가장 늦은 주와 asOfWeek를 맞춰 봐요. 질문이 없으면
 * 맞춰 볼 것이 없어 asOfWeek를 그대로 써요.
 * - 본문이 asOfWeek보다 이르면 그 주 값이 아직 없다는 뜻이라 week_not_measured예요.
 * - 본문이 asOfWeek보다 늦으면 부른 쪽이 넘긴 주가 낡았다는 뜻이라 unavailable이에요.
 *   측정 상태를 다시 읽고 부르면 돼요.
 */
export const entityDetail: EndpointSpec<EntityDetailParams, EntityDetailBody> = {
  build: (params) =>
    build(() => {
      weekParam("asOfWeek", params.asOfWeek);
      if (params.asOfWeek === undefined) throw new InvalidParam("asOfWeek가 필요해요");
      return {
        path: `/entities/${slugPart("entityId", params.entityId)}`,
        params: query({ language: language(params) }),
      };
    }),
  weekOf: (body, params) => {
    if (!isWeekStart(params.asOfWeek)) return { ok: false, kind: "unavailable" };
    const questions = asArray(asRecord(body)?.questions);
    if (questions.length === 0) return { ok: true, week: params.asOfWeek };
    const bodyWeek = latestWeek(questions.map((q) => asRecord(q)?.to_week));
    if (bodyWeek === null) return { ok: false, kind: "unavailable" };
    if (bodyWeek < params.asOfWeek) return { ok: false, kind: "week_not_measured" };
    if (bodyWeek > params.asOfWeek) return { ok: false, kind: "unavailable" };
    return { ok: true, week: params.asOfWeek };
  },
};

/**
 * 질문 하나의 답: GET /questions/{slug}/results. 측정 주는 week_start. null이면 그 주에 답이 없는 것이고, 칸이 없거나 주로 읽을 수
 * 없으면 문서와 모양이 다른 것이에요.
 */
export const questionResults: EndpointSpec<QuestionResultsParams, QuestionResultsBody> = {
  build: (params) =>
    build(() => ({
      path: `/questions/${slugPart("slug", params.slug)}/results`,
      params: query({ language: language(params), week: weekParam("week", params.week) }),
    })),
  weekOf: (body) => {
    const week = asRecord(body)?.week_start;
    return reading(readWeek(week), week === null ? "week_not_measured" : "unavailable");
  },
};

/** 약속의 경로 이름과 규칙을 잇는 표. */
export const ENDPOINT_SPECS = {
  measurementStatus,
  categoryRanking,
  rankingHistory,
  aiBreakdown,
  citationSources,
  entityDetail,
  questionResults,
} satisfies Record<GenRankEndpoint, EndpointSpec<never, never>>;

/** 기준 주소와 요청으로 실제 부를 주소를 만들어요. pin처럼 쉼표로 이은 값은 나눠 보내요. */
export function requestUrl(request: GenRankRequest, baseUrl: string = GENRANK_BASE_URL): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(request.params)) {
    if (name === "pin") {
      for (const pin of String(value).split(",")) search.append(name, pin);
    } else {
      search.append(name, String(value));
    }
  }
  const qs = search.toString();
  return `${baseUrl}${request.path}${qs ? `?${qs}` : ""}`;
}
