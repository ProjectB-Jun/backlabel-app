import "server-only";

import {
  SERVER_ENV,
  isWeekStart,
  type GenRankCall,
  type GenRankCallOptions,
  type GenRankEndpoint,
  type GenRankFailure,
  type GenRankFailureKind,
  type GenRankResponseMeta,
  type GenRankResult,
  type GenRankValidators,
  type RateRemaining,
  type WeekStart,
} from "@/lib/contracts";
import { ENDPOINT_SPECS, GENRANK_BASE_URL, requestUrl, type EndpointSpec, type GenRankRequest } from "./endpoints";
import {
  FALLBACK_QUOTA_PAUSE_SECONDS,
  FALLBACK_RATE_LIMIT_PAUSE_SECONDS,
  RateLimiter,
  type LimiterOptions,
  type Pause,
} from "./limiter";
import {
  classifyStatus,
  mergeBodyRemaining,
  readErrorCode,
  readMethodologyVersion,
  readMovedToId,
  readRateLimitResetMs,
  readRemaining,
  readRetryAfterSeconds,
  retryAfterFrom429,
} from "./response";
import type {
  AiBreakdownBody,
  AiBreakdownParams,
  CategoryRankingBody,
  CategoryRankingParams,
  CitationSourcesBody,
  CitationSourcesParams,
  CommonParams,
  EntityDetailBody,
  EntityDetailParams,
  GenRankPayload,
  MeasurementStatusBody,
  MeasurementStatusParams,
  QuestionResultsBody,
  QuestionResultsParams,
  RankingHistoryBody,
  RankingHistoryParams,
} from "./types";

/**
 * GenRank.com API를 키를 실어 부르는 함수들. 서버에서만 돌아요(`server-only`).
 *
 * - 경로마다 함수 하나이고, 성공이든 실패든 값으로 돌려줘요. 예외를 던지지 않아요.
 * - 키는 서버 환경 변수에서만 읽고, 결과나 기록에 싣지 않아요.
 * - 한도는 `RateLimiter`가 지켜요(호출 간격, 429·503 뒤 멈춤).
 * - 301은 따라가지 않고(redirect: "manual") 합쳐진 개체의 새 ID를 돌려줘요.
 * - 두 번째 매개변수의 `conditional`이 있으면 If-None-Match(ETag)와
 *   If-Modified-Since(Last-Modified)를 실어 보내요. 문서는 ETag와 If-None-Match로 304를
 *   돌려준다고 적었고, Last-Modified는 문서에 없어서 응답에 있을 때만 이어 보내요.
 *   304에는 본문이 없어서, 결과의 측정 주는 `conditional.weekStart`(그 값을 담고 있던
 *   저장본의 측정 주)로 적어요. 이 값이 없으면 조건부 요청을 보내지 않고 새로 받아요.
 *
 * 머리말 이름, 오류 코드, 응답 필드는 API 문서 2.11.2판에서 읽은 것이에요. 측정 상태(200, 304)와
 * 카테고리 순위(200)는 실제 응답으로 확인했고, 오류 응답은 확인 전이에요.
 */

export interface GenRankClientOptions extends LimiterOptions {
  /** 넣지 않으면 서버 환경 변수에서 읽어요. 빈 값이면 부르지 않고 unauthorized로 돌려줘요. */
  apiKey?: string | null;
  /** 시험에서 가짜 응답을 넣을 때 써요. */
  fetch?: typeof fetch;
  baseUrl?: string;
  /** 응답을 기다리는 최대 시간. 넘으면 unavailable. */
  timeoutMs?: number;
}

export const DEFAULT_TIMEOUT_MS = 15_000;

export interface GenRankClient {
  measurementStatus: GenRankCall<MeasurementStatusParams, GenRankPayload<MeasurementStatusBody>>;
  categoryRanking: GenRankCall<CategoryRankingParams, GenRankPayload<CategoryRankingBody>>;
  rankingHistory: GenRankCall<RankingHistoryParams, GenRankPayload<RankingHistoryBody>>;
  aiBreakdown: GenRankCall<AiBreakdownParams, GenRankPayload<AiBreakdownBody>>;
  citationSources: GenRankCall<CitationSourcesParams, GenRankPayload<CitationSourcesBody>>;
  entityDetail: GenRankCall<EntityDetailParams, GenRankPayload<EntityDetailBody>>;
  questionResults: GenRankCall<QuestionResultsParams, GenRankPayload<QuestionResultsBody>>;
  /** 지금의 멈춤. 수집기가 다음 예약 실행에 넘기려고 저장할 수 있어요. */
  currentPause(): Pause | null;
  /** 지난 실행에서 저장해 둔 멈춤을 이어받아요. */
  restorePause(pause: Pause | null): void;
}

function readApiKeyFromEnv(): string | null {
  const value = process.env[SERVER_ENV.genrankApiKey];
  return value && value.trim() !== "" ? value.trim() : null;
}

export function createGenRankClient(options: GenRankClientOptions = {}): GenRankClient {
  const apiKey = options.apiKey === undefined ? readApiKeyFromEnv() : options.apiKey;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const baseUrl = options.baseUrl ?? GENRANK_BASE_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const limiter = new RateLimiter(options);
  const clock = limiter.clock;

  const isoNow = () => new Date(clock.now()).toISOString();

  type FailureExtra = { retryAfterSeconds?: number | null; movedToId?: string | null };

  function failure(
    kind: GenRankFailureKind,
    httpStatus: number | null,
    remaining: RateRemaining | null,
    extra: FailureExtra = {},
  ): GenRankFailure {
    const base = {
      ok: false as const,
      status: "failed" as const,
      retryAfterSeconds: extra.retryAfterSeconds ?? null,
      meta: { httpStatus, remaining, receivedAt: isoNow() },
    };
    if (kind === "moved") {
      // 301인데 새 ID를 읽을 수 없으면 다시 불러도 같아서 not_found로 돌려줘요.
      // meta.httpStatus에 301이 남아 까닭을 알 수 있어요.
      return extra.movedToId ? { ...base, kind, movedToId: extra.movedToId } : { ...base, kind: "not_found" };
    }
    return { ...base, kind };
  }

  /**
   * 304 결과에 적을 측정 주: 조건부 요청 값을 담고 있던 저장본의 측정 주(`conditional.weekStart`).
   * 없거나 측정 주가 아니면 null이고, 그때는 304가 와도 어느 주인지 알 수 없어서 조건부 요청을
   * 보내지 않고 새로 받아요.
   */
  function conditionalWeek(options: GenRankCallOptions | undefined): WeekStart | null {
    const week = options?.conditional?.weekStart;
    return typeof week === "string" && isWeekStart(week) ? week : null;
  }

  function validatorsFrom(headers: Headers): GenRankValidators {
    return { etag: headers.get("ETag"), lastModified: headers.get("Last-Modified") };
  }

  async function send<Params extends CommonParams, Body>(
    spec: EndpointSpec<Params, Body>,
    params: Params,
    request: GenRankRequest,
    key: string,
    options: GenRankCallOptions | undefined,
  ): Promise<GenRankResult<GenRankPayload<Body>>> {
    const headers: Record<string, string> = { Authorization: `Bearer ${key}`, Accept: "application/json" };
    const storedWeek = conditionalWeek(options);
    const conditional = storedWeek !== null ? options?.conditional : undefined;
    if (conditional?.etag) headers["If-None-Match"] = conditional.etag;
    if (conditional?.lastModified) headers["If-Modified-Since"] = conditional.lastModified;
    const sentConditional = Boolean(headers["If-None-Match"] || headers["If-Modified-Since"]);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    let text: string;
    try {
      response = await fetchImpl(requestUrl(request, baseUrl), {
        method: "GET",
        headers,
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
      });
      text = await response.text();
    } catch {
      // 연결 실패, 시간 초과. 오류 내용에 주소나 머리말이 섞일 수 있어 싣지 않아요.
      return failure("unavailable", null, null);
    } finally {
      clearTimeout(timer);
    }

    const httpStatus = response.status;
    let remaining = readRemaining(response.headers);
    const meta = (): GenRankResponseMeta => ({ httpStatus, remaining, receivedAt: isoNow() });

    // 분당 남은 수가 0이면 다음 창까지 멈춰요.
    if (remaining?.perMinute === 0) {
      const resetMs = readRateLimitResetMs(response.headers);
      if (resetMs !== null && resetMs > clock.now()) limiter.pauseUntil("rate_limited", resetMs);
    }

    if (httpStatus === 304) {
      // 조건부 요청을 보내지 않았는데 온 304는 어느 저장본과 같은지 알 수 없어요.
      if (!sentConditional || storedWeek === null) return failure("unavailable", httpStatus, remaining);
      return { ok: true, status: "not_modified", weekStart: storedWeek, meta: meta() };
    }

    let body: unknown = null;
    if (text.trim() !== "") {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }

    if (httpStatus === 200) {
      if (!body || typeof body !== "object") return failure("unavailable", httpStatus, remaining);
      const week = spec.weekOf(body as Body, params);
      if (!week.ok) return failure(week.kind, httpStatus, remaining);
      const weekStart = week.week;
      return {
        ok: true,
        status: "fresh",
        weekStart,
        validators: validatorsFrom(response.headers),
        data: {
          body: body as Body,
          staleSince: response.headers.get("X-GenRank-Stale"),
          methodologyVersion: readMethodologyVersion(body),
        },
        meta: meta(),
      };
    }

    const kind = classifyStatus(httpStatus, readErrorCode(body)) ?? "unavailable";
    if (kind === "rate_limited" || kind === "quota") {
      const errorBody = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
      remaining = mergeBodyRemaining(remaining, errorBody as { remaining?: { day?: number | null; month?: number | null } });
      const told = retryAfterFrom429(response.headers, errorBody, clock.now());
      const seconds =
        told ?? (kind === "quota" ? FALLBACK_QUOTA_PAUSE_SECONDS : FALLBACK_RATE_LIMIT_PAUSE_SECONDS);
      limiter.pauseFor(kind, seconds);
      return failure(kind, httpStatus, remaining, { retryAfterSeconds: told });
    }
    if (kind === "unavailable") {
      const told = readRetryAfterSeconds(response.headers);
      if (told !== null) limiter.pauseFor("unavailable", told);
      return failure(kind, httpStatus, remaining, { retryAfterSeconds: told });
    }
    if (kind === "moved") {
      return failure(kind, httpStatus, remaining, {
        movedToId: readMovedToId(body, response.headers.get("Location")),
      });
    }
    return failure(kind, httpStatus, remaining);
  }

  function endpoint<Params extends CommonParams, Body>(
    spec: EndpointSpec<Params, Body>,
  ): GenRankCall<Params, GenRankPayload<Body>> {
    return async (params, options) => {
      try {
        const built = spec.build(params);
        // 매개변수가 틀리면 API도 400으로 거절해요. 부르지 않고 같은 실패(bad_request)로 돌려줘요.
        if (!built.ok) return failure("bad_request", null, null);
        if (!apiKey) return failure("unauthorized", null, null);
        return await limiter.run(
          () => send(spec, params, built.request, apiKey, options),
          (kind, retryAfterSeconds) => failure(kind, null, null, { retryAfterSeconds }),
        );
      } catch {
        // 예상하지 못한 오류도 예외로 내보내지 않아요.
        return failure("unavailable", null, null);
      }
    };
  }

  const calls: { [E in GenRankEndpoint]: GenRankClient[E] } = {
    measurementStatus: endpoint(ENDPOINT_SPECS.measurementStatus),
    categoryRanking: endpoint(ENDPOINT_SPECS.categoryRanking),
    rankingHistory: endpoint(ENDPOINT_SPECS.rankingHistory),
    aiBreakdown: endpoint(ENDPOINT_SPECS.aiBreakdown),
    citationSources: endpoint(ENDPOINT_SPECS.citationSources),
    entityDetail: endpoint(ENDPOINT_SPECS.entityDetail),
    questionResults: endpoint(ENDPOINT_SPECS.questionResults),
  };

  return {
    ...calls,
    currentPause: () => limiter.currentPause(),
    restorePause: (pause) => limiter.restorePause(pause),
  };
}

let defaultClient: GenRankClient | null = null;

/**
 * 서버 환경 변수의 키로 만든 클라이언트 하나를 같이 써요. 같은 서버 인스턴스 안의 호출이
 * 한 줄로 서서 간격과 멈춤을 함께 지켜요.
 */
export function getGenRankClient(): GenRankClient {
  defaultClient ??= createGenRankClient();
  return defaultClient;
}
