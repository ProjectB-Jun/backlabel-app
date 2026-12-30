import { describe, expect, it } from "vitest";
import { asWeekStart } from "@/lib/contracts";
import runsFixture from "@/fixtures/genrank/runs.json";
import rankingsFixture from "@/fixtures/genrank/category-rankings.json";
import historyFixture from "@/fixtures/genrank/category-history.json";
import matrixFixture from "@/fixtures/genrank/category-matrix.json";
import citationsFixture from "@/fixtures/genrank/category-citations.json";
import citationsEmptyFixture from "@/fixtures/genrank/category-citations-empty.json";
import entityFixture from "@/fixtures/genrank/entity-detail.json";
import errorsFixture from "@/fixtures/genrank/errors.json";
import {
  ENDPOINT_SPECS,
  GENRANK_BASE_URL,
  readWeek,
  requestUrl,
  type GenRankRequest,
} from "../endpoints";
import {
  classifyStatus,
  mergeBodyRemaining,
  readErrorCode,
  readMethodologyVersion,
  readMovedToId,
  readRemaining,
  retryAfterFrom429,
} from "../response";
import { isWeekCompleted, latestCompletedWeek } from "../runs";
import { GENRANK_SITE_ORIGIN, sourceUrl } from "../source-url";
import type { MeasurementStatusBody } from "../types";

const week = asWeekStart("2026-12-20");

function built(result: ReturnType<(typeof ENDPOINT_SPECS)["categoryRanking"]["build"]>): GenRankRequest {
  if (!result.ok) throw new Error(result.reason);
  return result.request;
}

describe("실패 종류 가르기", () => {
  it("가짜 오류 응답마다 약속한 실패 종류가 나와요", () => {
    for (const c of errorsFixture.cases) {
      expect(classifyStatus(c.status, readErrorCode(c.body)), c.name).toBe(c.expect);
    }
  });

  it("200과 304는 실패가 아니에요", () => {
    expect(classifyStatus(200, null)).toBeNull();
    expect(classifyStatus(304, null)).toBeNull();
  });

  it("코드가 없는 429는 분당 초과로, 코드가 없는 404는 없는 것으로 봐요", () => {
    expect(classifyStatus(429, null)).toBe("rate_limited");
    expect(classifyStatus(404, null)).toBe("not_found");
    expect(classifyStatus(502, null)).toBe("unavailable");
  });
});

describe("머리말과 본문 읽기", () => {
  it("남은 호출 수를 머리말에서 읽어요", () => {
    const headers = new Headers({
      "X-RateLimit-Remaining": "7",
      "X-Quota-Remaining": "93",
      "X-Quota-Month-Remaining": "980",
    });
    expect(readRemaining(headers)).toEqual({ perMinute: 7, perDay: 93, perMonth: 980 });
    expect(readRemaining(new Headers())).toBeNull();
    expect(readRemaining(new Headers({ "X-Quota-Remaining": "abc" }))).toBeNull();
  });

  it("머리말에 없는 하루·한 달 값은 429 본문으로 채워요", () => {
    expect(mergeBodyRemaining(null, { remaining: { day: 0, month: 900 } })).toEqual({
      perMinute: null,
      perDay: 0,
      perMonth: 900,
    });
    expect(mergeBodyRemaining({ perMinute: 0, perDay: 5, perMonth: null }, { remaining: { day: 1, month: 2 } })).toEqual({
      perMinute: 0,
      perDay: 5,
      perMonth: 2,
    });
    expect(mergeBodyRemaining(null, null)).toBeNull();
  });

  it("기다릴 초는 Retry-After, retry_after_seconds, retry_at 순서로 봐요", () => {
    const now = Date.parse("2026-12-21T01:00:00.000Z");
    expect(retryAfterFrom429(new Headers({ "Retry-After": "17" }), { retry_after_seconds: 30 }, now)).toBe(17);
    expect(retryAfterFrom429(new Headers(), { retry_after_seconds: 29.2 }, now)).toBe(30);
    expect(retryAfterFrom429(new Headers(), { retry_at: "2026-12-21T01:01:00.000Z" }, now)).toBe(60);
    expect(retryAfterFrom429(new Headers({ "Retry-After": "Sun, 20 Dec 2026 00:00:00 GMT" }), null, now)).toBeNull();
  });

  it("301의 새 ID는 본문을 먼저, 없으면 Location을 읽어요", () => {
    expect(readMovedToId({ redirected_to: { id: "new-1", slug: "s" } }, "/api/v2/entities/other")).toBe("new-1");
    expect(readMovedToId(null, "https://www.genrank.com/api/v2/entities/new-2?language=ko")).toBe("new-2");
    expect(readMovedToId(null, "/api/v2/entities/%EA%B0%80")).toBe("가");
    expect(readMovedToId({}, null)).toBeNull();
  });

  it("측정 방법의 판은 본문 위쪽, 없으면 meta에서 읽어요", () => {
    expect(readMethodologyVersion(rankingsFixture)).toBe("5.1");
    expect(readMethodologyVersion({ meta: { methodology_version: "5.0" } })).toBe("5.0");
    expect(readMethodologyVersion({})).toBeNull();
  });
});

describe("요청 만들기", () => {
  it("경로와 매개변수를 문서대로 만들고, 매개변수는 이름 순이에요", () => {
    const request = built(
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "example-supplements", week, limit: 20, offset: 0 }),
    );
    expect(request).toEqual({
      path: "/categories/example-supplements/rankings",
      params: { language: "ko", limit: 20, offset: 0, week: "2026-12-20" },
    });
    expect(requestUrl(request)).toBe(
      `${GENRANK_BASE_URL}/categories/example-supplements/rankings?language=ko&limit=20&offset=0&week=2026-12-20`,
    );
  });

  it("여섯 경로의 주소", () => {
    const paths = [
      ENDPOINT_SPECS.measurementStatus.build({}),
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "k" }),
      ENDPOINT_SPECS.rankingHistory.build({ categoryKey: "k", weeks: 8, entity: "가나다-바이탈" }),
      ENDPOINT_SPECS.aiBreakdown.build({ categoryKey: "k", pin: ["a", "b"] }),
      ENDPOINT_SPECS.citationSources.build({ categoryKey: "k", urls: 0 }),
      ENDPOINT_SPECS.entityDetail.build({ entityId: "가나다-바이탈", asOfWeek: week }),
    ].map((r) => requestUrl(built(r), ""));
    expect(paths).toEqual([
      "/runs?language=ko&scope=national",
      "/categories/k/rankings?language=ko",
      `/categories/k/history?entity=${encodeURIComponent("가나다-바이탈")}&language=ko&weeks=8`,
      "/categories/k/matrix?language=ko&pin=a&pin=b",
      "/categories/k/citations?language=ko&urls=0",
      `/entities/${encodeURIComponent("가나다-바이탈")}?language=ko`,
    ]);
  });

  it("asOfWeek는 요청에 실어 보내지 않아요", () => {
    const request = built(ENDPOINT_SPECS.entityDetail.build({ entityId: "x", asOfWeek: week }));
    expect(request.params).toEqual({ language: "ko" });
  });

  it("문서의 범위를 벗어난 매개변수는 만들지 않아요", () => {
    const bad = [
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "" }),
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "a/b" }),
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "k", limit: 101 }),
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "k", week: "2026-12-21" as never }),
      ENDPOINT_SPECS.measurementStatus.build({ weeks: 27 }),
      ENDPOINT_SPECS.rankingHistory.build({ categoryKey: "k", top: 0 }),
      ENDPOINT_SPECS.aiBreakdown.build({ categoryKey: "k", pin: ["1", "2", "3", "4", "5", "6"] }),
      ENDPOINT_SPECS.citationSources.build({ categoryKey: "k", urls: 11 }),
      ENDPOINT_SPECS.entityDetail.build({ entityId: "x", asOfWeek: "2026-12-21" as never }),
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "k", language: "ja" as never }),
    ];
    for (const result of bad) expect(result.ok).toBe(false);
  });

  it("점만으로 된 값은 다른 경로가 되므로 어느 자리에도 넣지 않아요", () => {
    const bad = [
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: "." }),
      ENDPOINT_SPECS.categoryRanking.build({ categoryKey: ".." }),
      ENDPOINT_SPECS.rankingHistory.build({ categoryKey: " .. " }),
      ENDPOINT_SPECS.aiBreakdown.build({ categoryKey: "..." }),
      ENDPOINT_SPECS.citationSources.build({ categoryKey: ".." }),
      ENDPOINT_SPECS.entityDetail.build({ entityId: "..", asOfWeek: week }),
      ENDPOINT_SPECS.entityDetail.build({ entityId: ".", asOfWeek: week }),
      ENDPOINT_SPECS.rankingHistory.build({ categoryKey: "k", entity: ".." }),
      ENDPOINT_SPECS.aiBreakdown.build({ categoryKey: "k", pin: [".."] }),
    ];
    for (const result of bad) expect(result.ok).toBe(false);
    // 점이 섞인 보통 슬러그는 괜찮아요.
    expect(ENDPOINT_SPECS.entityDetail.build({ entityId: "brand.co", asOfWeek: week }).ok).toBe(true);
  });

  it("pin 값의 쉼표는 값을 둘로 쪼개므로 거절해요", () => {
    expect(ENDPOINT_SPECS.aiBreakdown.build({ categoryKey: "k", pin: ["a,b"] }).ok).toBe(false);
    expect(ENDPOINT_SPECS.aiBreakdown.build({ categoryKey: "k", pin: ["a", "b,c"] }).ok).toBe(false);
    const request = built(ENDPOINT_SPECS.aiBreakdown.build({ categoryKey: "k", pin: ["가나다-바이탈", "b"] }));
    expect(requestUrl(request, "")).toBe(
      `/categories/k/matrix?language=ko&pin=${encodeURIComponent("가나다-바이탈")}&pin=b`,
    );
  });
});

describe("응답에서 측정 주 읽기", () => {
  it("측정 주는 일요일 날짜만, 시각이 붙어 와도 날짜 부분을 읽어요", () => {
    expect(readWeek("2026-12-20")).toBe("2026-12-20");
    expect(readWeek("2026-12-20T00:00:00+09:00")).toBe("2026-12-20");
    expect(readWeek("2026-12-21")).toBeNull();
    expect(readWeek("2026-12-20x")).toBeNull();
    expect(readWeek(null)).toBeNull();
  });

  it("가짜 응답마다 측정 주가 나와요", () => {
    const s = ENDPOINT_SPECS;
    expect(s.measurementStatus.weekOf(runsFixture as MeasurementStatusBody, {})).toEqual({ ok: true, week: "2026-12-27" });
    expect(s.categoryRanking.weekOf(rankingsFixture as never, { categoryKey: "k" })).toEqual({ ok: true, week: "2026-12-20" });
    expect(s.rankingHistory.weekOf(historyFixture as never, { categoryKey: "k" })).toEqual({ ok: true, week: "2026-12-20" });
    expect(s.aiBreakdown.weekOf(matrixFixture as never, { categoryKey: "k" })).toEqual({ ok: true, week: "2026-12-20" });
    expect(s.citationSources.weekOf(citationsFixture as never, { categoryKey: "k" })).toEqual({ ok: true, week: "2026-12-20" });
    expect(s.citationSources.weekOf(citationsEmptyFixture as never, { categoryKey: "k" })).toEqual({
      ok: false,
      kind: "week_not_measured",
    });
    expect(s.entityDetail.weekOf(entityFixture as never, { entityId: "x", asOfWeek: week })).toEqual({
      ok: true,
      week: "2026-12-20",
    });
  });

  it("개체 상세는 넘긴 asOfWeek를 본문의 질문별 to_week와 맞춰 봐요", () => {
    const spec = ENDPOINT_SPECS.entityDetail;
    // 본문이 넘긴 주보다 이르면 그 주 값이 아직 없어요.
    expect(spec.weekOf(entityFixture as never, { entityId: "x", asOfWeek: asWeekStart("2026-12-27") })).toEqual({
      ok: false,
      kind: "week_not_measured",
    });
    // 본문이 넘긴 주보다 늦으면 넘긴 주가 낡았어요.
    expect(spec.weekOf(entityFixture as never, { entityId: "x", asOfWeek: asWeekStart("2026-12-13") })).toEqual({
      ok: false,
      kind: "unavailable",
    });
    // 질문 가운데 가장 늦은 to_week와 맞춰요(그만둔 질문은 to_week가 이를 수 있어요).
    const mixed = {
      ...entityFixture,
      questions: [
        { ...entityFixture.questions[0], status: "retired", to_week: "2026-11-29" },
        entityFixture.questions[0],
      ],
    };
    expect(spec.weekOf(mixed as never, { entityId: "x", asOfWeek: week })).toEqual({ ok: true, week: "2026-12-20" });
    // 질문이 없으면 맞춰 볼 것이 없어 넘긴 주를 써요.
    expect(spec.weekOf({ ...entityFixture, questions: [] } as never, { entityId: "x", asOfWeek: week })).toEqual({
      ok: true,
      week: "2026-12-20",
    });
    // 질문의 to_week를 읽을 수 없으면 unavailable이에요.
    const broken = { ...entityFixture, questions: [{ ...entityFixture.questions[0], to_week: "2026-12-21" }] };
    expect(spec.weekOf(broken as never, { entityId: "x", asOfWeek: week })).toEqual({ ok: false, kind: "unavailable" });
  });
});

describe("측정 상태 읽기", () => {
  const body = runsFixture as MeasurementStatusBody;

  it("끝난 측정 가운데 가장 늦은 주를 언어와 범위로 골라요", () => {
    expect(latestCompletedWeek(body)).toBe("2026-12-20");
    expect(latestCompletedWeek(body, { language: "en" })).toBe("2026-11-29");
    expect(latestCompletedWeek({ runs: [] })).toBeNull();
  });

  it("측정 중이거나 실패한 주는 끝나지 않은 주예요", () => {
    expect(isWeekCompleted(body, asWeekStart("2026-12-20"))).toBe(true);
    expect(isWeekCompleted(body, asWeekStart("2026-12-27"))).toBe(false);
    expect(isWeekCompleted(body, asWeekStart("2026-12-06"))).toBe(false);
  });
});

describe("진입점", () => {
  it("서버 전용 진입점은 sourceUrl을 내보내지 않아요", async () => {
    const entry = await import("../index");
    expect("createGenRankClient" in entry).toBe(true);
    expect("sourceUrl" in entry).toBe(false);
  });
});

describe("원본 페이지 주소", () => {
  it("카테고리, 개체, 질문 페이지 주소를 만들어요", () => {
    expect(sourceUrl("category", "example-supplements")).toBe(`${GENRANK_SITE_ORIGIN}/ko-kr/c/example-supplements`);
    expect(sourceUrl("entity", "가나다-바이탈")).toBe(
      `${GENRANK_SITE_ORIGIN}/ko-kr/e/${encodeURIComponent("가나다-바이탈")}`,
    );
    expect(sourceUrl("question", "example-question-1")).toBe(`${GENRANK_SITE_ORIGIN}/ko-kr/q/example-question-1`);
  });

  it("빈 값이나 경로를 바꾸는 글자로는 만들지 않아요(첫 화면 주소가 되지 않게)", () => {
    for (const bad of ["", "  ", "a/b", "..", "a?b", "a#b"]) {
      expect(() => sourceUrl("category", bad)).toThrow();
    }
    expect(() => sourceUrl("brand" as never, "x")).toThrow();
  });
});
