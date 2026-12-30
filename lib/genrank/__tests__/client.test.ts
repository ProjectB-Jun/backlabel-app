import { describe, expect, it } from "vitest";
import { asWeekStart, type GenRankConditionalRequest, type GenRankResult } from "@/lib/contracts";
import runsFixture from "@/fixtures/genrank/runs.json";
import rankingsFixture from "@/fixtures/genrank/category-rankings.json";
import historyFixture from "@/fixtures/genrank/category-history.json";
import matrixFixture from "@/fixtures/genrank/category-matrix.json";
import citationsFixture from "@/fixtures/genrank/category-citations.json";
import citationsEmptyFixture from "@/fixtures/genrank/category-citations-empty.json";
import entityFixture from "@/fixtures/genrank/entity-detail.json";
import errorsFixture from "@/fixtures/genrank/errors.json";
import { createGenRankClient, type GenRankClientOptions } from "../client";
import { fakeClock, fakeFetch, type FakeResponseSpec } from "./helpers";

// 시험용 가짜 키. 실제 키의 머리글자를 쓰지 않아요.
const TEST_KEY = "test-key-not-real";

interface ErrorCase {
  name: string;
  status: number;
  headers: Record<string, string>;
  body: unknown;
  expect: string;
  retryAfterSeconds?: number;
  movedToId?: string;
}
const errorCases = errorsFixture.cases as ErrorCase[];
const week = asWeekStart("2026-12-20");

function setup(responses: Array<FakeResponseSpec | Error>, options: GenRankClientOptions = {}) {
  const clock = fakeClock();
  const fetch = fakeFetch(clock, responses);
  const client = createGenRankClient({ apiKey: TEST_KEY, fetch: fetch.impl, clock, ...options });
  return { clock, fetch, client };
}

function expectFailed<T>(result: GenRankResult<T>) {
  if (result.status !== "failed") throw new Error(`실패를 기대했는데 ${result.status}예요`);
  return result;
}

function expectFresh<T>(result: GenRankResult<T>) {
  if (result.status !== "fresh") throw new Error(`새 응답을 기대했는데 ${result.status}예요`);
  return result;
}

describe("성공 응답", () => {
  it("여섯 경로 모두 가짜 응답을 fresh로 돌려주고 측정 주를 붙여요", async () => {
    const headers = {
      ETag: '"etag-1"',
      "X-RateLimit-Remaining": "9",
      "X-Quota-Remaining": "99",
      "X-Quota-Month-Remaining": "999",
    };
    const { client } = setup(
      [runsFixture, rankingsFixture, historyFixture, matrixFixture, citationsFixture, entityFixture].map((body) => ({
        status: 200,
        headers,
        body,
      })),
    );
    const results: GenRankResult<unknown>[] = [
      await client.measurementStatus({}),
      await client.categoryRanking({ categoryKey: "example-supplements" }),
      await client.rankingHistory({ categoryKey: "example-supplements" }),
      await client.aiBreakdown({ categoryKey: "example-supplements" }),
      await client.citationSources({ categoryKey: "example-supplements" }),
      await client.entityDetail({ entityId: "ex-brand-1", asOfWeek: week }),
    ];
    expect(results.map((r) => expectFresh(r).weekStart)).toEqual([
      "2026-12-27",
      "2026-12-20",
      "2026-12-20",
      "2026-12-20",
      "2026-12-20",
      "2026-12-20",
    ]);
    const ranking = expectFresh(results[1] as GenRankResult<{ body: unknown; methodologyVersion: string | null; staleSince: string | null }>);
    expect(ranking.data.body).toEqual(rankingsFixture);
    expect(ranking.data.methodologyVersion).toBe("5.1");
    expect(ranking.data.staleSince).toBeNull();
    expect(ranking.validators).toEqual({ etag: '"etag-1"', lastModified: null });
    expect(ranking.meta.httpStatus).toBe(200);
    expect(ranking.meta.remaining).toEqual({ perMinute: 9, perDay: 99, perMonth: 999 });
  });

  it("키를 Authorization 머리말에 싣고, 301은 따라가지 않게 보내요", async () => {
    const { client, fetch } = setup([{ status: 200, body: runsFixture }]);
    const result = await client.measurementStatus({});
    expect(fetch.sent[0].headers.authorization).toBe(`Bearer ${TEST_KEY}`);
    expect(fetch.sent[0].redirect).toBe("manual");
    expect(fetch.sent[0].url).toBe("https://www.genrank.com/api/v2/runs?language=ko&scope=national");
    // 결과에는 키가 실리지 않아요.
    expect(JSON.stringify(result)).not.toContain(TEST_KEY);
  });

  it("예전에 계산한 답(X-GenRank-Stale)이면 그 시각을 알려 줘요", async () => {
    const { client } = setup([
      { status: 200, headers: { "X-GenRank-Stale": "2026-12-20T22:00:00.000Z" }, body: runsFixture },
    ]);
    expect(expectFresh(await client.measurementStatus({})).data.staleSince).toBe("2026-12-20T22:00:00.000Z");
  });

  it("인용이 아직 없는 카테고리는 week_not_measured예요", async () => {
    const { client } = setup([{ status: 200, body: citationsEmptyFixture }]);
    const result = expectFailed(await client.citationSources({ categoryKey: "k" }));
    expect(result.kind).toBe("week_not_measured");
    expect(result.meta.httpStatus).toBe(200);
  });

  it("개체 상세의 본문 주가 넘긴 asOfWeek와 어긋나면 실패로 돌려요", async () => {
    const { client } = setup([{ status: 200, body: entityFixture }, { status: 200, body: entityFixture }]);
    const ahead = expectFailed(await client.entityDetail({ entityId: "x", asOfWeek: asWeekStart("2026-12-27") }));
    expect(ahead.kind).toBe("week_not_measured");
    expect(ahead.meta.httpStatus).toBe(200);
    const behind = expectFailed(await client.entityDetail({ entityId: "x", asOfWeek: asWeekStart("2026-12-13") }));
    expect(behind.kind).toBe("unavailable");
  });

  it("측정 주를 읽을 수 없거나 JSON이 아닌 200은 unavailable이에요", async () => {
    const { client } = setup([
      { status: 200, body: { ...rankingsFixture, week_start: "2026-12-21" } },
      { status: 200, rawBody: "<html>not json</html>" },
    ]);
    expect(expectFailed(await client.categoryRanking({ categoryKey: "k" })).kind).toBe("unavailable");
    expect(expectFailed(await client.categoryRanking({ categoryKey: "k" })).kind).toBe("unavailable");
  });
});

describe("실패 응답", () => {
  for (const c of errorCases) {
    it(`${c.name} → ${c.expect}`, async () => {
      const { client } = setup([{ status: c.status, headers: c.headers, body: c.body }]);
      const result = expectFailed(await client.entityDetail({ entityId: "ex-brand-1", asOfWeek: week }));
      expect(result.ok).toBe(false);
      expect(result.kind).toBe(c.expect);
      expect(result.meta.httpStatus).toBe(c.status);
      expect(result.retryAfterSeconds).toBe("retryAfterSeconds" in c ? c.retryAfterSeconds : null);
      if (result.kind === "moved") {
        expect(result.movedToId).toBe("movedToId" in c ? c.movedToId : undefined);
      } else {
        expect(result.movedToId).toBeUndefined();
      }
    });
  }

  it("429는 본문의 남은 수로 하루·한 달 값을 채워요", async () => {
    const quota = errorCases.find((c) => c.name === "429 한 달 한도 소진, 머리말 없음")!;
    const { client } = setup([{ status: quota.status, headers: quota.headers, body: quota.body }]);
    const result = expectFailed(await client.categoryRanking({ categoryKey: "k" }));
    expect(result.meta.remaining).toEqual({ perMinute: null, perDay: 40, perMonth: 0 });
  });

  it("새 ID를 읽을 수 없는 301은 not_found로 돌려주고 응답 코드는 남겨요", async () => {
    const { client } = setup([{ status: 301, body: {} }]);
    const result = expectFailed(await client.entityDetail({ entityId: "x", asOfWeek: week }));
    expect(result.kind).toBe("not_found");
    expect(result.meta.httpStatus).toBe(301);
  });

  it("연결 실패와 시간 초과는 예외 없이 unavailable이에요", async () => {
    const { client } = setup([new TypeError("fetch failed")]);
    const result = expectFailed(await client.measurementStatus({}));
    expect(result.kind).toBe("unavailable");
    expect(result.meta.httpStatus).toBeNull();

    const hanging = (async (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      })) as typeof fetch;
    const slow = createGenRankClient({ apiKey: TEST_KEY, fetch: hanging, clock: fakeClock(), timeoutMs: 10 });
    expect(expectFailed(await slow.measurementStatus({})).kind).toBe("unavailable");
  });

  it("키가 없으면 부르지 않고 unauthorized예요", async () => {
    const { fetch } = setup([]);
    const client = createGenRankClient({ apiKey: "", fetch: fetch.impl, clock: fakeClock() });
    const result = expectFailed(await client.measurementStatus({}));
    expect(result.kind).toBe("unauthorized");
    expect(result.meta.httpStatus).toBeNull();
    expect(fetch.sent).toHaveLength(0);
  });

  it("매개변수가 틀리면 부르지 않고 bad_request예요", async () => {
    const { client, fetch } = setup([]);
    const result = expectFailed(await client.categoryRanking({ categoryKey: "k", limit: 500 }));
    expect(result.kind).toBe("bad_request");
    expect(expectFailed(await client.entityDetail({ entityId: "..", asOfWeek: week })).kind).toBe("bad_request");
    expect(expectFailed(await client.aiBreakdown({ categoryKey: "k", pin: ["a,b"] })).kind).toBe("bad_request");
    expect(fetch.sent).toHaveLength(0);
  });
});

describe("조건부 요청과 304", () => {
  it("조건부 요청 값을 머리말에 싣고, 304면 not_modified와 저장본의 측정 주를 돌려줘요", async () => {
    const { client, fetch } = setup([{ status: 304, headers: { "X-RateLimit-Remaining": "8" } }]);
    const result = await client.categoryRanking(
      { categoryKey: "k" },
      { conditional: { etag: '"etag-1"', lastModified: "Sun, 20 Dec 2026 09:30:00 GMT", weekStart: week } },
    );
    expect(result).toEqual({
      ok: true,
      status: "not_modified",
      weekStart: "2026-12-20",
      meta: { httpStatus: 304, remaining: { perMinute: 8, perDay: null, perMonth: null }, receivedAt: expect.any(String) },
    });
    expect(fetch.sent[0].headers["if-none-match"]).toBe('"etag-1"');
    expect(fetch.sent[0].headers["if-modified-since"]).toBe("Sun, 20 Dec 2026 09:30:00 GMT");
  });

  it("304의 측정 주는 요청의 week가 아니라 conditional.weekStart예요", async () => {
    const { client } = setup([{ status: 304 }, { status: 304 }]);
    const earlier = asWeekStart("2026-12-13");
    const conditional = { etag: '"e"', lastModified: null, weekStart: earlier };
    const a = await client.citationSources({ categoryKey: "k", week }, { conditional });
    const b = await client.entityDetail({ entityId: "x", asOfWeek: week }, { conditional });
    expect([a.status, b.status]).toEqual(["not_modified", "not_modified"]);
    expect(a.status === "not_modified" && a.weekStart).toBe("2026-12-13");
    expect(b.status === "not_modified" && b.weekStart).toBe("2026-12-13");
  });

  it("conditional.weekStart가 없으면 요청에 week가 있어도 조건부 요청 값을 보내지 않고 새로 받아요", async () => {
    const { client, fetch } = setup([
      { status: 200, body: runsFixture },
      { status: 200, body: citationsFixture },
    ]);
    // 측정 주 없이 온 요청을 일부러 만들어요. weekStart가 필수인 타입에서도 컴파일되게 바꿔 적어요.
    const conditional = {
      etag: '"e"',
      lastModified: "Sun, 20 Dec 2026 09:30:00 GMT",
    } as unknown as GenRankConditionalRequest;
    expect((await client.measurementStatus({}, { conditional })).status).toBe("fresh");
    expect((await client.citationSources({ categoryKey: "k", week }, { conditional })).status).toBe("fresh");
    for (const sent of fetch.sent) {
      expect(sent.headers["if-none-match"]).toBeUndefined();
      expect(sent.headers["if-modified-since"]).toBeUndefined();
    }
  });

  it("conditional.weekStart가 측정 주(일요일)가 아니면 보내지 않아요", async () => {
    const { client, fetch } = setup([{ status: 200, body: runsFixture }]);
    const conditional = { etag: '"e"', lastModified: null, weekStart: "2026-12-21" as never };
    expect((await client.measurementStatus({}, { conditional })).status).toBe("fresh");
    expect(fetch.sent[0].headers["if-none-match"]).toBeUndefined();
  });

  it("매개변수에 storedWeek를 실어도 더는 읽지 않아요", async () => {
    const { client, fetch } = setup([{ status: 200, body: runsFixture }]);
    const params = { storedWeek: week } as unknown as Parameters<typeof client.measurementStatus>[0];
    const conditional = { etag: '"e"', lastModified: null } as unknown as GenRankConditionalRequest;
    expect((await client.measurementStatus(params, { conditional })).status).toBe("fresh");
    expect(fetch.sent[0].headers["if-none-match"]).toBeUndefined();
  });

  it("조건부 요청 없이 온 304는 unavailable이에요", async () => {
    const { client } = setup([{ status: 304 }]);
    expect(expectFailed(await client.categoryRanking({ categoryKey: "k" })).kind).toBe("unavailable");
  });
});

describe("한도 지키기", () => {
  const ok = (): FakeResponseSpec => ({ status: 200, body: runsFixture });

  it("호출 사이 간격을 지켜요(기본 6.5초, 분당 10건 아래)", async () => {
    const { client, fetch } = setup([ok(), ok(), ok()]);
    await Promise.all([client.measurementStatus({}), client.measurementStatus({}), client.measurementStatus({})]);
    const gaps = fetch.sent.slice(1).map((s, i) => s.atMs - fetch.sent[i].atMs);
    expect(gaps).toEqual([6_500, 6_500]);
  });

  it("간격은 바꿀 수 있어요", async () => {
    const { client, fetch } = setup([ok(), ok()], { minIntervalMs: 2_100 });
    await client.measurementStatus({});
    await client.measurementStatus({});
    expect(fetch.sent[1].atMs - fetch.sent[0].atMs).toBe(2_100);
  });

  it("분당 초과 429 뒤에는 알려 준 시간만큼 멈춘 뒤 불러요", async () => {
    const rate = errorCases.find((c) => c.expect === "rate_limited")!;
    const { client, fetch } = setup([{ status: 429, headers: rate.headers, body: rate.body }, ok()]);
    expect(expectFailed(await client.measurementStatus({})).kind).toBe("rate_limited");
    await client.measurementStatus({});
    expect(fetch.sent[1].atMs - fetch.sent[0].atMs).toBe(17_000);
  });

  it("멈출 시간이 길면 기다리지 않고 부르지도 않고 바로 돌려줘요", async () => {
    const { client, fetch } = setup([{ status: 429, headers: { "Retry-After": "45" }, body: { code: "RATE_LIMITED" } }]);
    await client.measurementStatus({});
    const second = expectFailed(await client.measurementStatus({}));
    expect(second.kind).toBe("rate_limited");
    expect(second.retryAfterSeconds).toBe(45);
    expect(second.meta.httpStatus).toBeNull();
    expect(fetch.sent).toHaveLength(1);
  });

  it("하루·한 달 한도 소진 뒤에는 시간이 짧아도 부르지 않아요", async () => {
    const { client, fetch, clock } = setup([
      { status: 429, headers: { "Retry-After": "5" }, body: { code: "QUOTA_EXCEEDED" } },
      ok(),
    ]);
    await client.measurementStatus({});
    expect(expectFailed(await client.measurementStatus({})).kind).toBe("quota");
    expect(fetch.sent).toHaveLength(1);
    clock.advance(5_000);
    expect((await client.measurementStatus({})).status).toBe("fresh");
    expect(fetch.sent).toHaveLength(2);
  });

  it("503이 알려 준 시간도 지켜요", async () => {
    const { client, fetch } = setup([{ status: 503, headers: { "Retry-After": "5" }, body: { code: "UNAVAILABLE" } }, ok()]);
    await client.measurementStatus({});
    await client.measurementStatus({});
    expect(fetch.sent[1].atMs - fetch.sent[0].atMs).toBe(6_500);
    const slow = setup([{ status: 503, headers: { "Retry-After": "9" }, body: {} }, ok()]);
    await slow.client.measurementStatus({});
    await slow.client.measurementStatus({});
    expect(slow.fetch.sent[1].atMs - slow.fetch.sent[0].atMs).toBe(9_000);
  });

  it("분당 남은 수가 0이면 다음 창이 열릴 때까지 기다려요", async () => {
    const clock = fakeClock();
    const resetAt = Math.floor(clock.now() / 1000) + 12;
    const fetch = fakeFetch(clock, [
      { status: 200, headers: { "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": String(resetAt) }, body: runsFixture },
      ok(),
    ]);
    const client = createGenRankClient({ apiKey: TEST_KEY, fetch: fetch.impl, clock });
    await client.measurementStatus({});
    await client.measurementStatus({});
    expect(fetch.sent[1].atMs).toBe(resetAt * 1000);
  });

  it("멈춤을 저장했다가 다음 실행에서 이어받아요", async () => {
    const first = setup([{ status: 429, headers: { "Retry-After": "600" }, body: { code: "RATE_LIMITED" } }]);
    await first.client.measurementStatus({});
    const saved = first.client.currentPause();
    expect(saved?.kind).toBe("rate_limited");

    const next = setup([ok()]);
    next.client.restorePause(saved);
    expect(expectFailed(await next.client.measurementStatus({})).kind).toBe("rate_limited");
    expect(next.fetch.sent).toHaveLength(0);
  });
});
