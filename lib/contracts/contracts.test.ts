import { describe, expect, expectTypeOf, it } from "vitest";
import {
  BROWSER_STORAGE_PREFIX,
  GENRANK_FAILURE_KINDS,
  GENRANK_RESULT_STATUSES,
  SCREEN_STATUSES,
  SERVER_ENV,
  SOURCE_PAGE_KINDS,
  asWeekStart,
  browserStorageKey,
  isWeekStart,
  previousWeekStart,
  type Fact,
  type GenRankEvidence,
  type CollectorStatus,
  type ExternalRecord,
  type FoodSafetyCollectorFailure,
  type FoodSafetyCollectorResult,
  type FoodSafetyCollectorStatus,
  type FoodSafetyFailureKind,
  type FoodSafetyFetchResult,
  type FoodSafetyFieldCheck,
  type FoodSafetyServiceId,
  type FoodSafetyServiceStatus,
  type ExternalUrlKind,
  type GenRankCall,
  type GenRankCallOptions,
  type GenRankConditionalRequest,
  type GenRankFailure,
  type GenRankFailureKind,
  type GenRankResponseMeta,
  type GenRankResult,
  type SnapshotRecord,
  type SourceAttributionProps,
  type SourceUrl,
  type WeekStart,
} from "./index";
import type * as FoodSafetyAccess from "@/lib/external/foodsafety";

describe("측정 주", () => {
  it("일요일 날짜만 측정 주로 받아요", () => {
    expect(isWeekStart("2026-12-20")).toBe(true); // 일요일
    expect(isWeekStart("2026-12-21")).toBe(false); // 월요일
    expect(isWeekStart("2026-02-30")).toBe(false); // 없는 날짜
    expect(isWeekStart("2026-12-20T00:00:00+09:00")).toBe(false);
    expect(() => asWeekStart("2026-12-21")).toThrow();
  });

  it("직전 주는 정확히 7일 앞 일요일이에요", () => {
    expect(previousWeekStart(asWeekStart("2026-12-20"))).toBe("2026-12-13");
    expect(previousWeekStart(asWeekStart("2027-01-03"))).toBe("2026-12-27");
    expect(isWeekStart(previousWeekStart(asWeekStart("2028-03-05")))).toBe(true);
  });
});

describe("약속 목록", () => {
  it("실패 종류는 여덟 가지예요", () => {
    expect([...GENRANK_FAILURE_KINDS].sort()).toEqual(
      [
        "bad_request",
        "moved",
        "not_found",
        "quota",
        "rate_limited",
        "unauthorized",
        "unavailable",
        "week_not_measured",
      ].sort(),
    );
  });

  it("화면 상태는 다섯 가지, 원본 페이지 종류는 세 가지예요", () => {
    expect(SCREEN_STATUSES).toEqual(["ok", "empty", "stale", "error", "loading"]);
    expect(SOURCE_PAGE_KINDS).toEqual(["category", "entity", "question"]);
  });
});

describe("브라우저 저장 열쇠", () => {
  it("머리글자를 붙이고 이상한 이름은 거절해요", () => {
    expect(browserStorageKey("saved-items")).toBe(`${BROWSER_STORAGE_PREFIX}saved-items`);
    expect(() => browserStorageKey("Saved Items")).toThrow();
    expect(() => browserStorageKey("")).toThrow();
  });
});

// 아래는 타입 검사(npm run typecheck)에서 걸러지는 약속이에요.
describe("타입으로 지키는 약속", () => {
  const week = asWeekStart("2026-12-20");
  const url = "https://www.genrank.com/ko-kr/c/example" as SourceUrl;

  it("출처 표시 부품은 측정 주와 원본 주소를 둘 다 받아야 해요", () => {
    const props: SourceAttributionProps = { weekStart: week, sourceUrl: url };
    expect(props.weekStart).toBe("2026-12-20");

    // @ts-expect-error 원본 주소 없이 만들 수 없어요.
    const noUrl: SourceAttributionProps = { weekStart: week };
    // @ts-expect-error 아무 문자열은 원본 주소가 아니에요(사이트 첫 화면 주소를 막으려는 것).
    const plainUrl: SourceAttributionProps = { weekStart: week, sourceUrl: "https://www.genrank.com/" };
    // @ts-expect-error 측정 주도 아무 문자열은 안 돼요.
    const plainWeek: SourceAttributionProps = { weekStart: "2026-12-20", sourceUrl: url };
    expect([noUrl, plainUrl, plainWeek]).toHaveLength(3);
  });

  it("사실은 GenRank 근거가 한 건 이상 있어야 해요", () => {
    const evidence: GenRankEvidence = {
      weekStart: week,
      path: "/example",
      params: { category: "example" },
      fetchedAt: "2026-12-21T00:00:00.000Z",
      sourceUrl: url,
    };
    const fact: Fact<number> = {
      value: 3,
      evidence: { genrank: [evidence], external: [] },
      asOf: "2026-12-20",
      derived: false,
    };
    expect(fact.evidence.genrank).toHaveLength(1);

    const noEvidence: Fact<number> = {
      value: 3,
      // @ts-expect-error GenRank 근거가 비어 있으면 안 돼요.
      evidence: { genrank: [], external: [] },
      asOf: "2026-12-20",
      derived: false,
    };
    expect(noEvidence.value).toBe(3);
  });

  it("접근 함수의 결과는 status로 세 갈래를 갈라 읽어요", () => {
    type R = GenRankResult<string>;
    expectTypeOf<Extract<R, { status: "fresh" }>["data"]>().toEqualTypeOf<string>();
    expectTypeOf<Extract<R, { status: "fresh" }>["weekStart"]>().toEqualTypeOf<WeekStart>();
    expectTypeOf<Extract<R, { status: "not_modified" }>["weekStart"]>().toEqualTypeOf<WeekStart>();
    expectTypeOf<Extract<R, { status: "failed" }>["kind"]>().toEqualTypeOf<GenRankFailureKind>();
    // ok는 failed가 아닌 두 갈래에서만 true예요.
    expectTypeOf<Extract<R, { ok: true }>["status"]>().toEqualTypeOf<"fresh" | "not_modified">();
    expectTypeOf<Extract<R, { ok: false }>["status"]>().toEqualTypeOf<"failed">();
  });

  it("304 갈래에는 본문이 없고, 측정 주는 있어요", () => {
    const meta: GenRankResponseMeta = {
      httpStatus: 304,
      remaining: { perMinute: 29, perDay: 990, perMonth: 9900 },
      receivedAt: "2026-12-21T00:00:00.000Z",
    };
    const notModified: GenRankResult<string> = { ok: true, status: "not_modified", weekStart: week, meta };
    if (notModified.status === "not_modified") {
      // @ts-expect-error 304 갈래에는 data가 없어요.
      expect(notModified.data).toBeUndefined();
      expect(notModified.weekStart).toBe("2026-12-20");
    }

    // @ts-expect-error 304 갈래도 측정 주를 빼면 안 돼요.
    const noWeek: GenRankResult<string> = { ok: true, status: "not_modified", meta };
    // @ts-expect-error 304 갈래에 data를 실으면 안 돼요.
    const withData: GenRankResult<string> = { ok: true, status: "not_modified", weekStart: week, data: "x", meta };
    expect([noWeek, withData]).toHaveLength(2);
  });
});

describe("결과 세 갈래를 읽는 쪽", () => {
  const week = asWeekStart("2026-12-20");
  const meta = (httpStatus: number | null): GenRankResponseMeta => ({
    httpStatus,
    remaining: null,
    receivedAt: "2026-12-21T00:00:00.000Z",
  });

  // 수집기가 하게 될 처리의 모양: 세 갈래를 빠짐없이 다뤄야 타입 검사를 통과해요.
  function describeResult(result: GenRankResult<{ items: number }>): string {
    switch (result.status) {
      case "fresh":
        return `새 저장본 ${result.weekStart}, 항목 ${result.data.items}개`;
      case "not_modified":
        return `저장본 ${result.weekStart} 그대로`;
      case "failed":
        return result.kind === "moved" ? `새 ID ${result.movedToId}` : `실패 ${result.kind}`;
      default: {
        const never: never = result;
        return never;
      }
    }
  }

  it("갈래마다 다르게 읽혀요", () => {
    expect(GENRANK_RESULT_STATUSES).toEqual(["fresh", "not_modified", "failed"]);
    expect(
      describeResult({
        ok: true,
        status: "fresh",
        data: { items: 3 },
        weekStart: week,
        validators: { etag: "\"v1\"", lastModified: null },
        meta: meta(200),
      }),
    ).toBe("새 저장본 2026-12-20, 항목 3개");
    expect(describeResult({ ok: true, status: "not_modified", weekStart: week, meta: meta(304) })).toBe(
      "저장본 2026-12-20 그대로",
    );
    expect(
      describeResult({
        ok: false,
        status: "failed",
        kind: "moved",
        retryAfterSeconds: null,
        movedToId: "new-id",
        meta: meta(301),
      }),
    ).toBe("새 ID new-id");
    expect(
      describeResult({
        ok: false,
        status: "failed",
        kind: "unavailable",
        retryAfterSeconds: null,
        meta: meta(null),
      }),
    ).toBe("실패 unavailable");
  });
});

describe("조건부 요청과 301", () => {
  const week = asWeekStart("2026-12-20");
  const meta: GenRankResponseMeta = { httpStatus: 301, remaining: null, receivedAt: "2026-12-21T00:00:00.000Z" };

  it("movedToId는 moved 갈래에만 있어요", () => {
    expectTypeOf<Extract<GenRankFailure, { kind: "moved" }>["movedToId"]>().toEqualTypeOf<string>();

    const moved: GenRankFailure = { ok: false, status: "failed", kind: "moved", retryAfterSeconds: null, movedToId: "n", meta };
    expect(moved.kind).toBe("moved");

    // @ts-expect-error moved인데 새 ID가 없으면 안 돼요.
    const movedNoId: GenRankFailure = { ok: false, status: "failed", kind: "moved", retryAfterSeconds: null, meta };
    // @ts-expect-error moved가 아닌 실패에는 새 ID를 실을 수 없어요.
    const quotaWithId: GenRankFailure = { ok: false, status: "failed", kind: "quota", retryAfterSeconds: 60, movedToId: "n", meta };
    expect([movedNoId, quotaWithId]).toHaveLength(2);
  });

  it("접근 함수는 조건부 요청 값을 선택 매개변수로 받아요", async () => {
    const calls: Array<string | null> = [];
    const call: GenRankCall<{ category: string }, string[]> = async (params, options) => {
      calls.push(options?.conditional?.etag ?? null);
      if (options?.conditional?.etag === "\"v1\"") {
        return { ok: true, status: "not_modified", weekStart: week, meta: { ...meta, httpStatus: 304 } };
      }
      return {
        ok: true,
        status: "fresh",
        data: [params.category],
        weekStart: week,
        validators: { etag: "\"v1\"", lastModified: "Sun, 20 Dec 2026 00:00:00 GMT" },
        meta: { ...meta, httpStatus: 200 },
      };
    };

    const first = await call({ category: "c" });
    expect(first.status).toBe("fresh");
    // 수집기처럼, 받은 응답의 조건부 요청 값에 그 응답의 측정 주를 붙여 다음 요청에 넘겨요.
    const conditional = first.status === "fresh" ? { ...first.validators, weekStart: first.weekStart } : undefined;
    const second = await call({ category: "c" }, { conditional });
    expect(second.status).toBe("not_modified");
    expect(calls).toEqual([null, "\"v1\""]);
  });

  it("저장본은 조건부 요청 값을 선택으로 담아요", () => {
    const base = {
      source: "genrank",
      path: "/example",
      params: {},
      weekStart: week,
      fetchedAt: "2026-12-21T00:00:00.000Z",
      methodologyVersion: null,
      body: {},
    };
    const without: SnapshotRecord = base;
    const withValidators: SnapshotRecord = { ...base, validators: { etag: null, lastModified: "x" } };
    expect(without.validators).toBeUndefined();
    expect(withValidators.validators?.lastModified).toBe("x");
  });
});

describe("상태 경로 값과 저장본의 원본 주소", () => {
  const week = asWeekStart("2026-12-20");

  it("상태 경로는 다섯 값과 식품안전나라 수집 상태, 쟁반의 요약을 내보내요", () => {
    expectTypeOf<keyof CollectorStatus>().toEqualTypeOf<
      "weekStart" | "lastFetchedAt" | "lastSuccessfulFetchAt" | "lastHttpStatus" | "remaining" | "foodsafety" | "tray"
    >();
    const status: CollectorStatus = {
      weekStart: week,
      lastFetchedAt: "2026-12-21T01:00:00.000Z",
      lastSuccessfulFetchAt: "2026-12-20T01:00:00.000Z",
      lastHttpStatus: 503,
      remaining: null,
      foodsafety: null,
      tray: null,
    };
    expect(status.lastSuccessfulFetchAt).toBe("2026-12-20T01:00:00.000Z");
  });

  it("저장본은 원본 주소를 선택으로 담고, 아무 문자열은 받지 않아요", () => {
    const base = {
      source: "genrank",
      path: "/example",
      params: {},
      weekStart: week,
      fetchedAt: "2026-12-21T00:00:00.000Z",
      methodologyVersion: null,
      body: {},
    };
    const withUrl: SnapshotRecord = { ...base, sourceUrl: "https://www.genrank.com/ko-kr/c/example" as SourceUrl };
    expect(withUrl.sourceUrl).toContain("/ko-kr/c/");
    // @ts-expect-error 원본 주소는 아무 문자열이 아니라 원본 주소 타입이어야 해요.
    const plain: SnapshotRecord = { ...base, sourceUrl: "https://www.genrank.com/" };
    expect(plain.source).toBe("genrank");
  });

  it("조건부 요청은 저장본의 측정 주를 꼭 함께 넘겨요", () => {
    expectTypeOf<GenRankConditionalRequest["weekStart"]>().toEqualTypeOf<WeekStart>();
    const options: GenRankCallOptions = {
      conditional: { etag: "\"v1\"", lastModified: null, weekStart: week },
    };
    expect(options.conditional?.weekStart).toBe("2026-12-20");
    // @ts-expect-error 측정 주 없이는 조건부 요청 값을 넘길 수 없어요.
    const withoutWeek: GenRankCallOptions = { conditional: { etag: "\"v1\"", lastModified: null } };
    // 조건부 요청 값을 아예 넘기지 않으면 늘 새로 받아요.
    const plain: GenRankCallOptions = {};
    expect([withoutWeek, plain]).toHaveLength(2);
  });
});

describe("서버 환경 변수 이름과 외부 기록", () => {
  it("서버 환경 변수는 이름만 있고, 브라우저로 나가는 이름은 없어요", () => {
    expect(SERVER_ENV).toEqual({
      genrankApiKey: "GENRANK_API_KEY",
      cronSecret: "CRON_SECRET",
      foodsafetyApiKey: "FOODSAFETY_API_KEY",
      sampleDir: "SAMPLE_DATA_DIR",
    });
    for (const name of Object.values(SERVER_ENV)) expect(name.startsWith("NEXT_PUBLIC_")).toBe(false);
  });

  it("외부 기록은 원본 주소가 무엇을 여는지(urlKind)를 꼭 적어요", () => {
    expectTypeOf<ExternalUrlKind>().toEqualTypeOf<"record" | "dataset">();
    expectTypeOf<ExternalRecord["urlKind"]>().toEqualTypeOf<ExternalUrlKind>();
    const base = { source: "식품 자료", recordId: "r1", name: "가상 제품", maker: null, asOf: "2026-12-20", url: "https://example.org/a" };
    const record: ExternalRecord = { ...base, urlKind: "dataset" };
    expect(record.urlKind).toBe("dataset");
    // @ts-expect-error urlKind 없이는 만들 수 없어요.
    const missing: ExternalRecord = base;
    // @ts-expect-error 두 값 말고는 받지 않아요.
    const wrong: ExternalRecord = { ...base, urlKind: "page" };
    expect([missing, wrong]).toHaveLength(2);
  });
});

describe("식품안전나라 수집 상태", () => {
  const service = (over: Partial<FoodSafetyServiceStatus> = {}): FoodSafetyServiceStatus => ({
    phase: "full",
    nextStart: 1001,
    totalCount: 2500,
    recordCount: 1000,
    lastFetchedAt: "2026-12-22T12:00:00.000Z",
    lastSuccessfulFetchAt: "2026-12-22T12:00:00.000Z",
    lastResult: "partial",
    lastFailure: "budget_exhausted",
    lastCode: "INFO-000",
    fieldCheck: { rows: 1000, neverSeen: [], absent: {} },
    ...over,
  });

  it("서비스 번호, 실패 종류, 받기 결과, 칸 이름 검사가 외부 자료 접근 코드의 타입과 같아요", () => {
    expectTypeOf<FoodSafetyServiceId>().toEqualTypeOf<FoodSafetyAccess.FoodSafetyServiceId>();
    expectTypeOf<FoodSafetyFailureKind>().toEqualTypeOf<FoodSafetyAccess.FoodSafetyFailureKind>();
    expectTypeOf<FoodSafetyFetchResult>().toEqualTypeOf<FoodSafetyAccess.FoodSafetyBatch["status"]>();
    expectTypeOf<FoodSafetyFieldCheck>().toEqualTypeOf<FoodSafetyAccess.FieldCheck>();
  });

  it("상태 칸의 결과와 실패 종류는 외부 자료 접근의 값에 수집기 값 하나씩을 더해요", () => {
    expectTypeOf<FoodSafetyCollectorResult>().toEqualTypeOf<FoodSafetyFetchResult | "end_unconfirmed">();
    expectTypeOf<FoodSafetyCollectorFailure>().toEqualTypeOf<FoodSafetyFailureKind | "storage_cap">();
    expectTypeOf<FoodSafetyServiceStatus["lastResult"]>().toEqualTypeOf<FoodSafetyCollectorResult | null>();
    expectTypeOf<FoodSafetyServiceStatus["lastFailure"]>().toEqualTypeOf<FoodSafetyCollectorFailure | null>();
    const ended = service({ lastResult: "end_unconfirmed", nextStart: null, totalCount: null, lastFailure: null });
    const capped = service({ lastResult: "partial", lastFailure: "storage_cap" });
    expect([ended.lastResult, capped.lastFailure]).toEqual(["end_unconfirmed", "storage_cap"]);
    // @ts-expect-error 외부 자료 접근의 받기 결과에는 수집기 값이 없어요.
    const accessResult: FoodSafetyFetchResult = "end_unconfirmed";
    // @ts-expect-error 외부 자료 접근의 실패 종류에는 수집기 값이 없어요.
    const accessFailure: FoodSafetyFailureKind = "storage_cap";
    expect([accessResult, accessFailure]).toHaveLength(2);
  });

  it("세 서비스의 상태를 모두 담아요", () => {
    const status: FoodSafetyCollectorStatus = {
      lastRunAt: "2026-12-22T12:00:00.000Z",
      skippedReason: null,
      services: { I0030: service(), I0490: service({ phase: "changes", nextStart: null }), I0470: service() },
    };
    expect(Object.keys(status.services).sort()).toEqual(["I0030", "I0470", "I0490"]);
    // @ts-expect-error 서비스 하나라도 빠지면 안 돼요.
    const missing: FoodSafetyCollectorStatus["services"] = { I0030: service(), I0490: service() };
    expect(missing).toBeDefined();
  });

  it("응답 메시지와 키는 실을 칸이 없어요", () => {
    expectTypeOf<keyof FoodSafetyServiceStatus>().toEqualTypeOf<
      | "phase"
      | "nextStart"
      | "totalCount"
      | "recordCount"
      | "lastFetchedAt"
      | "lastSuccessfulFetchAt"
      | "lastResult"
      | "lastFailure"
      | "lastCode"
      | "fieldCheck"
    >();
    expectTypeOf<keyof FoodSafetyCollectorStatus>().toEqualTypeOf<"lastRunAt" | "skippedReason" | "services">();
    // @ts-expect-error 응답 메시지는 싣지 않아요.
    const withMessage: FoodSafetyServiceStatus = { ...service(), message: "키가 틀려요" };
    expect(withMessage).toBeDefined();
  });

  it("상태 경로의 식품안전나라 칸은 꼭 있어야 하고, 보여 줄 상태가 없으면 null이에요", () => {
    const base = {
      weekStart: null,
      lastFetchedAt: null,
      lastSuccessfulFetchAt: null,
      lastHttpStatus: null,
      remaining: null,
      tray: null,
    };
    // @ts-expect-error 식품안전나라 칸을 빠뜨리면 안 돼요.
    const missing: CollectorStatus = base;
    expect(missing).toBeDefined();
    const never: CollectorStatus = { ...base, foodsafety: null };
    const skipped: CollectorStatus = {
      ...base,
      foodsafety: {
        lastRunAt: "2026-12-22T03:00:00.000Z",
        skippedReason: "daytime_window",
        services: { I0030: service(), I0490: service(), I0470: service() },
      },
    };
    expect([never, skipped].map((s) => s.foodsafety?.skippedReason ?? null)).toEqual([null, "daytime_window"]);
  });
});
