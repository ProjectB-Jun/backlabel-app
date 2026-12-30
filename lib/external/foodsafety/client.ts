import "server-only";

import { SERVER_ENV, type FoodSafetyFailureKind } from "@/lib/contracts";
import { toChangedSinceParam } from "./dates";
import { FOODSAFETY_LIMITS, systemClock, type Clock, type FoodSafetyLimits } from "./limits";
import {
  checkOkShape,
  classifyResultCode,
  parseBody,
  redactSecret,
  type BadResponseDetail,
  type FoodSafetyRow,
} from "./response";
import { FILTER_PARAM_NAMES, type FoodSafetyFilters, type FoodSafetyServiceId } from "./services";

export type { FoodSafetyFailureKind } from "@/lib/contracts";

/**
 * 식품안전나라 Open API 받기. 서버에서만 돌아요(`server-only`).
 *
 * 주소 꼴: `{base}/api/{키}/{서비스ID}/json/{시작}/{끝}`, 검색 인자가 있으면 뒤에 `/변수=값&변수=값`.
 *
 * 키가 주소 경로에 들어가요. 그래서:
 * - 주소는 이 파일 안에서만 만들고, 결과·오류·기록 어디에도 싣지 않아요.
 * - 기본 주소는 https예요. https가 아닌 주소가 들어오면 키를 보내지 않고 insecure_base로 돌려줘요.
 * - 리디렉트를 따라가지 않아요(redirect: "manual"). 따라가면 키가 든 주소가 다른 곳, 또는 암호화되지
 *   않은 주소로 다시 나갈 수 있어서예요. 3xx는 http_error로 돌려줘요.
 * - 연결 오류의 내용에는 주소가 섞일 수 있어 싣지 않아요. 응답의 메시지는 키를 가린 뒤에만 실어요.
 * - console에 아무것도 찍지 않아요.
 *
 * 성공이든 실패든 값으로 돌려주고 예외를 던지지 않아요.
 *
 * 서비스 설명 페이지의 표본 주소는 http였지만, https로 불러 받고 있어요.
 *
 * 검색 인자의 한글 값은 UTF-8로 인코딩해요. 표본 주소에서 품목제조 신고(I0030)의 제품명으로 찾아지는 것을
 * 봤어요. 서비스가 지원하지 않는 인자(I0030의 LCNS_NO)를 넣으면 결과 코드는 정상(INFO-000)이고 메시지로만
 * 알려 주며 전체를 돌려줘요. 그래서 새 인자를 쓰기 전에 걸러지는지 먼저 봐야 해요.
 */

export const FOODSAFETY_BASE_URL = "https://openapi.foodsafetykorea.go.kr";

export interface FoodSafetyFailure {
  ok: false;
  kind: FoodSafetyFailureKind;
  service: FoodSafetyServiceId;
  /** 응답의 결과 코드. 응답을 받지 못했으면 null. */
  code: string | null;
  httpStatus: number | null;
  /** 응답의 메시지에서 키를 가리고 200자로 자른 글. 없으면 null. */
  message: string | null;
  /** bad_response의 까닭. 다른 실패는 null. */
  detail: BadResponseDetail | null;
  /**
   * 줄 수가 전체 건수와 맞지 않을 때(row_count_mismatch) 받은 그대로의 쪽. 빠진 줄이 있을 수 있어서 성공으로
   * 돌려주지 않고, 마지막 쪽이라 써도 되는지는 부른 쪽이 정해요.
   */
  received?: FoodSafetyPage;
}

export interface FoodSafetyPage {
  ok: true;
  service: FoodSafetyServiceId;
  /** INFO-000 또는 INFO-200. */
  code: string;
  start: number;
  end: number;
  /** 응답이 알려 준 전체 건수. 없으면 null. INFO-200이면 0. */
  totalCount: number | null;
  rows: FoodSafetyRow[];
}

export interface FetchPageOptions<S extends FoodSafetyServiceId> {
  /** 1부터 세는 시작 번호. */
  start: number;
  /** 끝 번호. 넣지 않으면 시작 번호부터 한 쪽(`pageSize`)만큼. */
  end?: number;
  filters?: FoodSafetyFilters[S];
}

export interface FetchPagesOptions<S extends FoodSafetyServiceId> {
  filters?: FoodSafetyFilters[S];
  /** 이어받을 시작 번호. 지난 실행의 `nextStart`를 넣어요. 기본 1. */
  startAt?: number;
  /** 이번에 받을 쪽 수 상한. 넣지 않으면 호출 수 상한까지. */
  maxPages?: number;
}

/**
 * 여러 쪽을 이어 받은 결과.
 * - complete: 끝까지 받았어요.
 * - partial: 쪽 수 상한이나 호출 수 상한에 닿아 멈췄어요. `nextStart`부터 이어받아요.
 * - failed: 어느 쪽에서 실패했어요. 앞 쪽들의 줄은 `rows`에 있고 `nextStart`가 실패한 쪽이에요.
 */
export interface FoodSafetyBatch {
  service: FoodSafetyServiceId;
  status: "complete" | "partial" | "failed";
  rows: FoodSafetyRow[];
  /** 마지막으로 받은 응답의 전체 건수. */
  totalCount: number | null;
  /** 이어받을 시작 번호. complete이면 null. */
  nextStart: number | null;
  /** 이번에 실제로 보낸 호출 수. */
  calls: number;
  /** partial이 호출 수 상한 때문이거나 failed이면 그 까닭. */
  failure: FoodSafetyFailure | null;
}

export interface FoodSafetyClientOptions {
  /** 넣지 않으면 서버 환경 변수에서 읽어요. 빈 값이면 부르지 않고 no_key로 돌려줘요. */
  apiKey?: string | null;
  /** 시험에서 가짜 응답을 넣을 때 써요. */
  fetch?: typeof fetch;
  baseUrl?: string;
  clock?: Clock;
  limits?: Partial<FoodSafetyLimits>;
}

export interface FoodSafetyClient {
  fetchPage<S extends FoodSafetyServiceId>(
    service: S,
    options: FetchPageOptions<S>,
  ): Promise<FoodSafetyPage | FoodSafetyFailure>;
  fetchPages<S extends FoodSafetyServiceId>(service: S, options?: FetchPagesOptions<S>): Promise<FoodSafetyBatch>;
  /** 이 클라이언트가 지금까지 보낸 호출 수. */
  callsUsed(): number;
}

/** 이 실패를 받으면 같은 클라이언트에서 그 서비스를 더 부르지 않아요. 다시 불러도 같은 답이라서예요. */
const STOPPING_KINDS: ReadonlySet<FoodSafetyFailureKind> = new Set(["not_applied", "application_invalid", "limited"]);

function readApiKeyFromEnv(): string | null {
  const value = process.env[SERVER_ENV.foodsafetyApiKey];
  return value && value.trim() !== "" ? value.trim() : null;
}

function isHttpsBase(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).protocol === "https:";
  } catch {
    return false;
  }
}

type BuiltQuery = { ok: true; suffix: string } | { ok: false };

function buildQuery<S extends FoodSafetyServiceId>(service: S, filters: FoodSafetyFilters[S] | undefined): BuiltQuery {
  if (!filters) return { ok: true, suffix: "" };
  const names = FILTER_PARAM_NAMES[service] as Record<string, string>;
  const pairs: string[] = [];
  for (const [field, raw] of Object.entries(filters) as Array<[string, unknown]>) {
    if (raw === undefined) continue;
    const name = names[field];
    if (!name || typeof raw !== "string" || raw.trim() === "") return { ok: false };
    const value = field === "changedSince" ? toChangedSinceParam(raw) : raw.trim();
    if (value === null) return { ok: false };
    pairs.push(`${name}=${encodeURIComponent(value)}`);
  }
  return { ok: true, suffix: pairs.length > 0 ? `/${pairs.join("&")}` : "" };
}

/**
 * 클라이언트 하나를 만들어요. 예약 실행 한 번에 이 함수를 한 번만 부르고, 세 서비스를 모두 그
 * 클라이언트 하나로 불러 주세요.
 *
 * 호출 간격, 실행당 호출 수 상한(`maxCallsPerRun`), 한도·미신청을 받은 서비스 멈춤은 클라이언트
 * 하나 안에서만 셈해요. 한 실행에서 클라이언트를 여럿 만들면 상한과 간격이 클라이언트마다 따로
 * 셈해져 한도를 넘을 수 있어요. 반대로 모듈 전역에 하나를 두어 여러 실행이 같이 쓰게 하지도 않았어요.
 * 서버 인스턴스가 다음 예약 실행에 다시 쓰이면 앞 실행의 셈과 멈춤이 남아, 다음 실행이 한 번도
 * 부르지 못할 수 있어서예요.
 */
export function createFoodSafetyClient(options: FoodSafetyClientOptions = {}): FoodSafetyClient {
  const apiKey = options.apiKey === undefined ? readApiKeyFromEnv() : options.apiKey?.trim() || null;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const baseUrl = (options.baseUrl ?? FOODSAFETY_BASE_URL).replace(/\/+$/, "");
  const clock = options.clock ?? systemClock;
  const limits: FoodSafetyLimits = { ...FOODSAFETY_LIMITS, ...options.limits };

  let calls = 0;
  let lastSentAtMs: number | null = null;
  /** 한 번에 하나씩 보내요. */
  let queue: Promise<unknown> = Promise.resolve();
  const stopped = new Map<FoodSafetyServiceId, FoodSafetyFailure>();

  function failure(
    service: FoodSafetyServiceId,
    kind: FoodSafetyFailureKind,
    extra: {
      code?: string | null;
      httpStatus?: number | null;
      message?: string | null;
      detail?: BadResponseDetail | null;
    } = {},
  ): FoodSafetyFailure {
    return {
      ok: false,
      kind,
      service,
      code: extra.code ?? null,
      httpStatus: extra.httpStatus ?? null,
      message: extra.message ?? null,
      detail: extra.detail ?? null,
    };
  }

  async function waitTurn(): Promise<void> {
    if (lastSentAtMs === null) return;
    const waitMs = lastSentAtMs + limits.minIntervalMs - clock.now();
    if (waitMs > 0) await clock.sleep(waitMs);
  }

  async function send(
    service: FoodSafetyServiceId,
    key: string,
    start: number,
    end: number,
    suffix: string,
  ): Promise<FoodSafetyPage | FoodSafetyFailure> {
    await waitTurn();
    lastSentAtMs = clock.now();
    calls += 1;

    // 키가 든 주소. 이 함수 밖으로 내보내지 않아요.
    const url = `${baseUrl}/api/${encodeURIComponent(key)}/${service}/json/${start}/${end}${suffix}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), limits.timeoutMs);
    let response: Response;
    let text: string;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
      });
      text = await response.text();
    } catch {
      return failure(service, "network");
    } finally {
      clearTimeout(timer);
    }

    if (response.status !== 200) return failure(service, "http_error", { httpStatus: response.status });

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return failure(service, "bad_response", { httpStatus: 200, detail: "not_json" });
    }
    const parsed = parseBody(service, body);
    if (!parsed.ok) return failure(service, "bad_response", { httpStatus: 200, detail: parsed.detail });

    const kind = classifyResultCode(parsed.code);
    if (kind === "empty") {
      return { ok: true, service, code: parsed.code, start, end, totalCount: 0, rows: [] };
    }
    if (kind === "ok") {
      // 정상 코드여도 row 목록이 없거나 줄 수가 맞지 않으면 끝까지 받았다고 할 수 없어요.
      const problem = checkOkShape(parsed, start, end);
      const page: FoodSafetyPage = {
        ok: true,
        service,
        code: parsed.code,
        start,
        end,
        totalCount: parsed.totalCount,
        rows: parsed.rows,
      };
      if (problem === null) return page;
      const failed = failure(service, "bad_response", { code: parsed.code, httpStatus: 200, detail: problem });
      return problem === "row_count_mismatch" ? { ...failed, received: page } : failed;
    }
    return failure(service, kind, {
      code: parsed.code,
      httpStatus: 200,
      message: parsed.message === null ? null : redactSecret(parsed.message, key),
    });
  }

  async function fetchPageNow<S extends FoodSafetyServiceId>(
    service: S,
    request: FetchPageOptions<S>,
  ): Promise<FoodSafetyPage | FoodSafetyFailure> {
    const start = request.start;
    const end = request.end ?? start + limits.pageSize - 1;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) {
      return failure(service, "bad_request");
    }
    if (end - start + 1 > limits.pageSize) return failure(service, "bad_request");
    const query = buildQuery(service, request.filters);
    if (!query.ok) return failure(service, "bad_request");
    if (!isHttpsBase(baseUrl)) return failure(service, "insecure_base");
    if (!apiKey) return failure(service, "no_key");
    const stop = stopped.get(service);
    if (stop) return stop;
    if (calls >= limits.maxCallsPerRun) return failure(service, "budget_exhausted");

    const result = await send(service, apiKey, start, end, query.suffix);
    if (!result.ok && STOPPING_KINDS.has(result.kind)) stopped.set(service, result);
    return result;
  }

  function fetchPage<S extends FoodSafetyServiceId>(
    service: S,
    request: FetchPageOptions<S>,
  ): Promise<FoodSafetyPage | FoodSafetyFailure> {
    const next = queue.then(async () => {
      try {
        return await fetchPageNow(service, request);
      } catch {
        // 예상하지 못한 오류도 예외로 내보내지 않아요. 내용에 주소가 섞일 수 있어 싣지 않아요.
        return failure(service, "network");
      }
    });
    queue = next.catch(() => undefined);
    return next;
  }

  async function fetchPages<S extends FoodSafetyServiceId>(
    service: S,
    request: FetchPagesOptions<S> = {},
  ): Promise<FoodSafetyBatch> {
    let start = request.startAt ?? 1;
    const maxPages = request.maxPages ?? Number.POSITIVE_INFINITY;
    const rows: FoodSafetyRow[] = [];
    let totalCount: number | null = null;
    let pages = 0;
    const callsBefore = calls;
    const batch = (status: FoodSafetyBatch["status"], nextStart: number | null, fail: FoodSafetyFailure | null) => ({
      service,
      status,
      rows,
      totalCount,
      nextStart,
      calls: calls - callsBefore,
      failure: fail,
    });

    if (!Number.isInteger(start) || start < 1) return batch("failed", null, failure(service, "bad_request"));

    for (;;) {
      if (pages >= maxPages) return batch("partial", start, null);
      const page = await fetchPage(service, { start, filters: request.filters });
      if (!page.ok) {
        return batch(page.kind === "budget_exhausted" ? "partial" : "failed", start, page);
      }
      pages += 1;
      rows.push(...page.rows);
      totalCount = page.totalCount;
      // 쪽마다 받은 줄 수가 전체 건수와 맞는지는 fetchPage가 이미 봤어요(row_count_mismatch).
      if (page.totalCount !== null) {
        if (page.totalCount <= page.end) return batch("complete", null, null);
      } else if (page.rows.length < page.end - page.start + 1) {
        // 전체 건수를 알려 주지 않으면 한 쪽이 덜 찼을 때 끝으로 봐요. 0줄인 쪽은 fetchPage가
        // 이미 empty_without_total로 돌려줘서 여기까지 오지 않아요.
        return batch("complete", null, null);
      }
      start = page.end + 1;
    }
  }

  return { fetchPage, fetchPages, callsUsed: () => calls };
}
