import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createFoodSafetyClient,
  type FoodSafetyClientOptions,
  type FoodSafetyFailure,
  type FoodSafetyPage,
} from "../client";
import { FOODSAFETY_LIMITS } from "../limits";
import {
  TEST_KEY,
  codeBody,
  fakeClock,
  fakeFetch,
  okBody,
  productRow,
  topLevelCodeBody,
  type FakeResponseSpec,
} from "./fake-responses";

const ENCODED_KEY = encodeURIComponent(TEST_KEY);

function setup(responses: Array<FakeResponseSpec | Error>, options: FoodSafetyClientOptions = {}) {
  const clock = fakeClock();
  const fetch = fakeFetch(clock, responses);
  const client = createFoodSafetyClient({ apiKey: TEST_KEY, fetch: fetch.impl, clock, ...options });
  return { clock, fetch, client };
}

function rows(from: number, count: number) {
  return Array.from({ length: count }, (_, i) => productRow(from + i));
}

function expectPage(result: FoodSafetyPage | FoodSafetyFailure): FoodSafetyPage {
  if (!result.ok) throw new Error(`성공을 기대했는데 ${result.kind}예요`);
  return result;
}

function expectFailure(result: FoodSafetyPage | FoodSafetyFailure): FoodSafetyFailure {
  if (result.ok) throw new Error("실패를 기대했는데 성공이에요");
  return result;
}

/** 결과 어디에도 키가 없는지. */
function expectNoKey(value: unknown) {
  const text = JSON.stringify(value);
  expect(text.includes(TEST_KEY)).toBe(false);
  expect(text.includes(ENCODED_KEY)).toBe(false);
}

// 모듈이 console에 무엇이든 찍으면 모아 두었다가, 키가 섞였는지와 찍었는지를 봐요.
const consoleNames = ["log", "info", "warn", "error", "debug"] as const;
type ConsoleName = (typeof consoleNames)[number];
let printed: string[] = [];
const originals: Partial<Record<ConsoleName, (...args: unknown[]) => void>> = {};

beforeEach(() => {
  printed = [];
  for (const name of consoleNames) {
    originals[name] = console[name];
    console[name] = (...args: unknown[]) => {
      printed.push(args.map(String).join(" "));
    };
  }
});

afterEach(() => {
  for (const name of consoleNames) {
    const original = originals[name];
    if (original) console[name] = original;
  }
  // 이 모듈은 console에 아무것도 찍지 않아요.
  expect(printed).toEqual([]);
});

describe("요청 주소", () => {
  it("https 주소에 키, 서비스 ID, json, 시작과 끝 번호를 넣어요", async () => {
    const { client, fetch } = setup([{ body: okBody("I0030", rows(1, 2), 2) }]);
    expectPage(await client.fetchPage("I0030", { start: 1 }));
    expect(fetch.sent.length).toBe(1);
    expect(fetch.sent[0].url).toBe(`https://openapi.foodsafetykorea.go.kr/api/${ENCODED_KEY}/I0030/json/1/1000`);
    expect(fetch.sent[0].redirect).toBe("manual");
  });

  it("증분 인자는 YYYYMMDD로, 검색 인자는 인코딩해 /변수=값&변수=값 꼴로 붙여요", async () => {
    const { client, fetch } = setup([{ body: okBody("I0030", [], 0) }]);
    await client.fetchPage("I0030", {
      start: 1,
      end: 10,
      filters: { changedSince: "2026-12-20", businessName: "가상 건강" },
    });
    expect(fetch.sent[0].url).toBe(
      `https://openapi.foodsafetykorea.go.kr/api/${ENCODED_KEY}/I0030/json/1/10/CHNG_DT=20261220&BSSH_NM=${encodeURIComponent("가상 건강")}`,
    );
  });

  it("서비스마다 정한 검색 인자 이름을 써요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0490", [], 0) },
      { body: okBody("I0470", [], 0) },
    ]);
    await client.fetchPage("I0490", { start: 1, filters: { reportNo: "20200010000001" } });
    await client.fetchPage("I0470", { start: 1, filters: { licenseNo: "19900000001" } });
    expect(fetch.sent[0].url.endsWith("/I0490/json/1/1000/PRDLST_REPORT_NO=20200010000001")).toBe(true);
    expect(fetch.sent[1].url.endsWith("/I0470/json/1/1000/LCNS_NO=19900000001")).toBe(true);
  });

  it("틀린 날짜, 1,000건 넘는 쪽, 0 이하 시작 번호는 부르지 않고 bad_request예요", async () => {
    const { client, fetch } = setup([]);
    const results = [
      await client.fetchPage("I0030", { start: 1, filters: { changedSince: "2026-02-30" } }),
      await client.fetchPage("I0030", { start: 1, filters: { changedSince: "20261220" } }),
      await client.fetchPage("I0030", { start: 1, end: 1001 }),
      await client.fetchPage("I0030", { start: 0 }),
      await client.fetchPage("I0030", { start: 5, end: 4 }),
    ];
    for (const result of results) expect(expectFailure(result).kind).toBe("bad_request");
    expect(fetch.sent.length).toBe(0);
  });
});

describe("키와 주소 지키기", () => {
  it("키가 없으면 부르지 않고 no_key예요", async () => {
    const { client, fetch } = setup([], { apiKey: null });
    expect(expectFailure(await client.fetchPage("I0030", { start: 1 })).kind).toBe("no_key");
    expect(fetch.sent.length).toBe(0);
  });

  it("공백뿐인 키도 없는 키로 봐요", async () => {
    const { client, fetch } = setup([], { apiKey: "   " });
    expect(expectFailure(await client.fetchPage("I0030", { start: 1 })).kind).toBe("no_key");
    expect(fetch.sent.length).toBe(0);
  });

  it("https가 아닌 주소에는 키를 보내지 않아요", async () => {
    const { client, fetch } = setup([], { baseUrl: "http://openapi.foodsafetykorea.go.kr" });
    expect(expectFailure(await client.fetchPage("I0030", { start: 1 })).kind).toBe("insecure_base");
    expect(fetch.sent.length).toBe(0);
  });

  it("리디렉트를 따라가지 않고 http_error로 돌려줘요", async () => {
    const { client, fetch } = setup([
      { status: 302, rawBody: "", headers: { Location: "http://openapi.foodsafetykorea.go.kr/elsewhere" } },
    ]);
    const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
    expect(failure.kind).toBe("http_error");
    expect(failure.httpStatus).toBe(302);
    expect(fetch.sent.length).toBe(1);
  });

  it("연결 오류의 내용에 주소가 있어도 결과에 키가 나오지 않아요", async () => {
    const { client } = setup([
      new Error(`fetch failed: https://openapi.foodsafetykorea.go.kr/api/${ENCODED_KEY}/I0030/json/1/1000 ${TEST_KEY}`),
    ]);
    const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
    expect(failure.kind).toBe("network");
    expect(failure.message).toBeNull();
    expectNoKey(failure);
  });

  it("응답 메시지가 키나 요청 주소를 되풀이해도 가려서 실어요", async () => {
    const { client } = setup([
      {
        body: codeBody(
          "I0030",
          "ERROR-500",
          `서버 오류 ${TEST_KEY} http://openapi.foodsafetykorea.go.kr/api/${ENCODED_KEY}/I0030/json/1/1000`,
        ),
      },
    ]);
    const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
    expect(failure.kind).toBe("server_error");
    expect(failure.message?.includes("[가림]")).toBe(true);
    expectNoKey(failure);
  });

  it("모든 결과와 오류에 키가 나오지 않아요", async () => {
    const cases: Array<FakeResponseSpec | Error> = [
      { body: okBody("I0030", rows(1, 3), 3) },
      { body: codeBody("I0030", "INFO-200") },
      { body: codeBody("I0490", "INFO-110", `미신청 ${TEST_KEY}`) },
      { body: topLevelCodeBody("INFO-120", `상태 ${ENCODED_KEY}`) },
      { status: 500, rawBody: `오류 ${TEST_KEY}` },
      { rawBody: `<xml>${TEST_KEY}</xml>` },
      new Error(`connect ECONNREFUSED /api/${ENCODED_KEY}/`),
    ];
    const { client } = setup(cases, { limits: { maxCallsPerRun: 100 } });
    const services = ["I0030", "I0030", "I0490", "I0470", "I0030", "I0030", "I0030"] as const;
    for (const service of services) {
      expectNoKey(await client.fetchPage(service, { start: 1 }));
    }
    expectNoKey(await client.fetchPages("I0030"));
  });
});

describe("결과 코드", () => {
  const cases: Array<{ code: string; kind: FoodSafetyFailure["kind"] }> = [
    { code: "INFO-110", kind: "not_applied" },
    { code: "INFO-120", kind: "application_invalid" },
    { code: "INFO-300", kind: "limited" },
    { code: "INFO-320", kind: "limited" },
    { code: "ERROR-503", kind: "limited" },
    { code: "ERROR-336", kind: "request_error" },
    { code: "ERROR-310", kind: "request_error" },
    { code: "ERROR-500", kind: "server_error" },
    { code: "ERROR-601", kind: "server_error" },
    { code: "INFO-999", kind: "unknown_code" },
  ];

  for (const { code, kind } of cases) {
    it(`${code}는 ${kind}예요`, async () => {
      const { client } = setup([{ body: codeBody("I0030", code) }]);
      const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
      expect(failure.kind).toBe(kind);
      expect(failure.code).toBe(code);
      expect(failure.httpStatus).toBe(200);
    });

    it(`최상위 RESULT로 온 ${code}도 ${kind}예요`, async () => {
      const { client } = setup([{ body: topLevelCodeBody(code) }]);
      expect(expectFailure(await client.fetchPage("I0030", { start: 1 })).kind).toBe(kind);
    });
  }

  it("INFO-000은 줄과 전체 건수를 돌려줘요", async () => {
    const { client } = setup([{ body: okBody("I0490", [{ RTRVLDSUSE_SEQ: "1" }, { RTRVLDSUSE_SEQ: "2" }], "2") }]);
    const page = expectPage(await client.fetchPage("I0490", { start: 1 }));
    expect(page.code).toBe("INFO-000");
    expect(page.totalCount).toBe(2);
    expect(page.rows).toEqual([{ RTRVLDSUSE_SEQ: "1" }, { RTRVLDSUSE_SEQ: "2" }]);
  });

  it("INFO-200은 빈 결과로 돌려줘요", async () => {
    const { client } = setup([{ body: codeBody("I0470", "INFO-200") }]);
    const page = expectPage(await client.fetchPage("I0470", { start: 1 }));
    expect(page.totalCount).toBe(0);
    expect(page.rows).toEqual([]);
  });

  it("HTTP 오류, JSON이 아닌 본문, 결과 코드 없는 본문을 나눠 돌려줘요", async () => {
    const { client } = setup([
      { status: 500, rawBody: "오류" },
      { rawBody: "<RESULT>INFO-000</RESULT>" },
      { body: { I0030: { total_count: "1", row: [] } } },
      { body: { 다른서비스: { RESULT: { CODE: "INFO-000" } } } },
    ]);
    const got: Array<[string, string | null]> = [];
    for (let i = 0; i < 4; i += 1) {
      const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
      got.push([failure.kind, failure.detail]);
    }
    expect(got).toEqual([
      ["http_error", null],
      ["bad_response", "not_json"],
      ["bad_response", "no_result_code"],
      ["bad_response", "no_result_code"],
    ]);
  });

  it("INFO-000인데 row 목록이 없으면 빈 결과가 아니라 bad_response예요", async () => {
    const { client } = setup([
      { body: { I0030: { total_count: "0", RESULT: { MSG: "정상", CODE: "INFO-000" } } } },
      { body: { I0030: { total_count: "3", row: null, RESULT: { MSG: "정상", CODE: "INFO-000" } } } },
    ]);
    for (let i = 0; i < 2; i += 1) {
      const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
      expect(failure.kind).toBe("bad_response");
      expect(failure.detail).toBe("no_row_array");
      expect(failure.code).toBe("INFO-000");
    }
  });

  it("INFO-000이 최상위 RESULT로만 오면 bad_response예요", async () => {
    const { client } = setup([{ body: topLevelCodeBody("INFO-000", "정상") }]);
    const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
    expect(failure.kind).toBe("bad_response");
    expect(failure.detail).toBe("not_in_service_block");
  });

  it("row 목록에 줄이 아닌 값이 섞이면 bad_response예요", async () => {
    const { client } = setup([{ body: okBody("I0490", [{ RTRVLDSUSE_SEQ: "1" }, "줄이 아닌 값"], "2") }]);
    const failure = expectFailure(await client.fetchPage("I0490", { start: 1 }));
    expect(failure.kind).toBe("bad_response");
    expect(failure.detail).toBe("row_not_object");
  });

  it("INFO-000에 row가 없는 응답을 받으면 fetchPages도 0줄 complete가 아니라 failed예요", async () => {
    const { client } = setup([{ body: topLevelCodeBody("INFO-000", "정상") }]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("failed");
    expect(batch.rows).toEqual([]);
    expect(batch.nextStart).toBe(1);
    expect(batch.failure?.detail).toBe("not_in_service_block");
  });

  it("한도, 미신청, 신청 상태 무효를 받은 서비스는 같은 클라이언트에서 다시 부르지 않아요", async () => {
    const { client, fetch } = setup([
      { body: codeBody("I0030", "INFO-320") },
      { body: codeBody("I0490", "INFO-110") },
      { body: okBody("I0470", [], 0) },
    ]);
    expect(expectFailure(await client.fetchPage("I0030", { start: 1 })).kind).toBe("limited");
    expect(expectFailure(await client.fetchPage("I0030", { start: 1001 })).kind).toBe("limited");
    expect(expectFailure(await client.fetchPage("I0490", { start: 1 })).kind).toBe("not_applied");
    expect(expectFailure(await client.fetchPage("I0490", { start: 1 })).kind).toBe("not_applied");
    // 다른 서비스는 그대로 불러요.
    expectPage(await client.fetchPage("I0470", { start: 1 }));
    expect(fetch.sent.length).toBe(3);
  });

  it("서버 오류는 다음 호출을 막지 않아요", async () => {
    const { client, fetch } = setup([{ body: codeBody("I0030", "ERROR-500") }, { body: okBody("I0030", [], 0) }]);
    expectFailure(await client.fetchPage("I0030", { start: 1 }));
    expectPage(await client.fetchPage("I0030", { start: 1 }));
    expect(fetch.sent.length).toBe(2);
  });
});

describe("쪽 나누기와 이어받기", () => {
  it("전체 2,345건을 1,000건씩 세 번에 받아요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0030", rows(1, 1000), 2345) },
      { body: okBody("I0030", rows(1001, 1000), 2345) },
      { body: okBody("I0030", rows(2001, 345), 2345) },
    ]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("complete");
    expect(batch.rows.length).toBe(2345);
    expect(batch.totalCount).toBe(2345);
    expect(batch.nextStart).toBeNull();
    expect(batch.calls).toBe(3);
    expect(batch.failure).toBeNull();
    expect(fetch.sent.map((r) => r.url.split("/I0030/json/")[1])).toEqual(["1/1000", "1001/2000", "2001/3000"]);
  });

  it("전체가 1,000건 딱 맞으면 한 번만 불러요", async () => {
    const { client, fetch } = setup([{ body: okBody("I0030", rows(1, 1000), 1000) }]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("complete");
    expect(fetch.sent.length).toBe(1);
  });

  it("INFO-200이면 한 번 부르고 빈 결과로 끝나요", async () => {
    const { client } = setup([{ body: codeBody("I0490", "INFO-200") }]);
    const batch = await client.fetchPages("I0490", { filters: { changedSince: "2026-12-20" } });
    expect(batch.status).toBe("complete");
    expect(batch.rows).toEqual([]);
    expect(batch.calls).toBe(1);
  });

  it("쪽 수 상한에 닿으면 partial과 다음 시작 번호를 돌려주고, 그 번호로 이어받아요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0030", rows(1, 1000), 2500) },
      { body: okBody("I0030", rows(1001, 1000), 2500) },
      { body: okBody("I0030", rows(2001, 500), 2500) },
    ]);
    const first = await client.fetchPages("I0030", { maxPages: 2 });
    expect(first.status).toBe("partial");
    expect(first.nextStart).toBe(2001);
    expect(first.rows.length).toBe(2000);
    expect(first.failure).toBeNull();

    const rest = await client.fetchPages("I0030", { startAt: first.nextStart ?? 1 });
    expect(rest.status).toBe("complete");
    expect(rest.rows.length).toBe(500);
    expect(fetch.sent[2].url.endsWith("/I0030/json/2001/3000")).toBe(true);
  });

  it("호출 수 상한에 닿으면 더 부르지 않고 partial과 budget_exhausted를 돌려줘요", async () => {
    const { client, fetch } = setup(
      [
        { body: okBody("I0030", rows(1, 1000), 3500) },
        { body: okBody("I0030", rows(1001, 1000), 3500) },
      ],
      { limits: { maxCallsPerRun: 2 } },
    );
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("partial");
    expect(batch.nextStart).toBe(2001);
    expect(batch.failure?.kind).toBe("budget_exhausted");
    expect(fetch.sent.length).toBe(2);
    expect(client.callsUsed()).toBe(2);
    // 다른 서비스도 같은 상한을 나눠 써요.
    expect(expectFailure(await client.fetchPage("I0490", { start: 1 })).kind).toBe("budget_exhausted");
  });

  it("중간 쪽에서 실패하면 앞 쪽의 줄을 남기고 실패한 쪽 번호를 돌려줘요", async () => {
    const { client } = setup([
      { body: okBody("I0030", rows(1, 1000), 2500) },
      { body: codeBody("I0030", "ERROR-503") },
    ]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("failed");
    expect(batch.rows.length).toBe(1000);
    expect(batch.nextStart).toBe(1001);
    expect(batch.failure?.kind).toBe("limited");
  });

  it("남은 건수가 있다는데 빈 쪽이 오면 끝까지 받았다고 하지 않아요", async () => {
    const { client } = setup([
      { body: okBody("I0030", rows(1, 1000), 2500) },
      { body: okBody("I0030", [], 2500) },
    ]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("failed");
    expect(batch.failure?.kind).toBe("bad_response");
    expect(batch.failure?.detail).toBe("row_count_mismatch");
    expect(batch.nextStart).toBe(1001);
  });

  it("남은 건수가 있는데 한 쪽이 덜 차서 오면 다음 쪽으로 넘어가지 않고 failed예요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0030", rows(1, 1000), 2500) },
      { body: okBody("I0030", rows(1001, 999), 2500) },
      { body: okBody("I0030", rows(2001, 500), 2500) },
    ]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("failed");
    expect(batch.failure?.detail).toBe("row_count_mismatch");
    expect(batch.rows.length).toBe(1000);
    expect(batch.nextStart).toBe(1001);
    // 덜 찬 쪽 다음 쪽은 부르지 않았어요.
    expect(fetch.sent.length).toBe(2);
    expect(fetch.remaining()).toBe(1);
  });

  it("마지막 쪽이 전체 건수보다 덜 오거나 더 와도 failed예요", async () => {
    const short = setup([
      { body: okBody("I0030", rows(1, 1000), 1345) },
      { body: okBody("I0030", rows(1001, 300), 1345) },
    ]);
    const shortBatch = await short.client.fetchPages("I0030");
    expect(shortBatch.status).toBe("failed");
    expect(shortBatch.failure?.detail).toBe("row_count_mismatch");
    // 부른 쪽이 판단할 수 있게 받은 쪽을 함께 줘요. 이어 받은 줄에는 넣지 않아요.
    expect(shortBatch.failure?.received).toMatchObject({ start: 1001, end: 2000, totalCount: 1345 });
    expect(shortBatch.failure?.received?.rows).toHaveLength(300);
    expect(shortBatch.rows).toHaveLength(1000);
    expect(shortBatch.nextStart).toBe(1001);

    const long = setup([{ body: okBody("I0030", rows(1, 12), 10) }]);
    const longBatch = await long.client.fetchPages("I0030");
    expect(longBatch.status).toBe("failed");
    expect(longBatch.failure?.detail).toBe("row_count_mismatch");
  });

  it("전체 건수를 모르는데 요청한 범위보다 많이 오면 failed예요", async () => {
    const { client } = setup([{ body: okBody("I0030", rows(1, 11), "") }]);
    const failure = expectFailure(await client.fetchPage("I0030", { start: 1, end: 10 }));
    expect(failure.detail).toBe("row_count_mismatch");
  });

  it("전체 건수도 줄도 없는 INFO-000은 0줄로 끝났다고 하지 않아요", async () => {
    const single = setup([{ body: okBody("I0030", [], "") }]);
    const failure = expectFailure(await single.client.fetchPage("I0030", { start: 1 }));
    expect(failure.received).toBeUndefined();
    expect(failure.kind).toBe("bad_response");
    expect(failure.detail).toBe("empty_without_total");
    expect(failure.code).toBe("INFO-000");

    const batched = setup([{ body: okBody("I0490", [], "") }]);
    const batch = await batched.client.fetchPages("I0490");
    expect(batch.status).toBe("failed");
    expect(batch.rows).toEqual([]);
    expect(batch.nextStart).toBe(1);
    expect(batch.failure?.detail).toBe("empty_without_total");
  });

  it("전체 건수 칸 자체가 없어도 같아요", async () => {
    const { client } = setup([{ body: { I0470: { row: [], RESULT: { MSG: "정상", CODE: "INFO-000" } } } }]);
    const batch = await client.fetchPages("I0470");
    expect(batch.status).toBe("failed");
    expect(batch.failure?.detail).toBe("empty_without_total");
  });

  it("전체 건수 없이 받다가 다음 쪽이 비어 오면 앞 쪽 줄을 남기고 그 쪽에서 failed예요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0030", rows(1, 1000), "") },
      { body: okBody("I0030", [], "") },
    ]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("failed");
    expect(batch.rows.length).toBe(1000);
    expect(batch.nextStart).toBe(1001);
    expect(batch.failure?.detail).toBe("empty_without_total");
    expect(fetch.sent.length).toBe(2);
  });

  it("전체 건수가 0이고 줄이 없는 INFO-000은 빈 결과로 끝나요", async () => {
    const { client } = setup([{ body: okBody("I0030", [], 0) }]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("complete");
    expect(batch.rows).toEqual([]);
    expect(batch.totalCount).toBe(0);
  });

  it("이어받은 시작 번호가 전체 건수보다 크면 0줄로 끝나요", async () => {
    const { client } = setup([{ body: okBody("I0030", [], 1500) }]);
    const batch = await client.fetchPages("I0030", { startAt: 2001 });
    expect(batch.status).toBe("complete");
    expect(batch.rows).toEqual([]);
  });

  it("전체 건수가 없으면 덜 찬 쪽에서 끝으로 봐요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0030", rows(1, 1000), "") },
      { body: okBody("I0030", rows(1001, 10), "") },
    ]);
    const batch = await client.fetchPages("I0030");
    expect(batch.status).toBe("complete");
    expect(batch.rows.length).toBe(1010);
    expect(batch.totalCount).toBeNull();
    expect(fetch.sent.length).toBe(2);
  });

  it("틀린 시작 번호는 부르지 않고 failed예요", async () => {
    const { client, fetch } = setup([]);
    const batch = await client.fetchPages("I0030", { startAt: 0 });
    expect(batch.status).toBe("failed");
    expect(batch.failure?.kind).toBe("bad_request");
    expect(fetch.sent.length).toBe(0);
  });
});

describe("호출 간격", () => {
  it("앞 호출에서 minIntervalMs가 지나야 다음 호출을 보내요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0030", rows(1, 1000), 3000) },
      { body: okBody("I0030", rows(1001, 1000), 3000) },
      { body: okBody("I0030", rows(2001, 1000), 3000) },
    ]);
    await client.fetchPages("I0030");
    const gaps = fetch.sent.slice(1).map((r, i) => r.atMs - fetch.sent[i].atMs);
    expect(gaps).toEqual([FOODSAFETY_LIMITS.minIntervalMs, FOODSAFETY_LIMITS.minIntervalMs]);
  });

  it("한꺼번에 불러도 한 줄로 서서 간격을 지켜요", async () => {
    const { client, fetch } = setup([
      { body: okBody("I0030", [], 0) },
      { body: okBody("I0490", [], 0) },
      { body: okBody("I0470", [], 0) },
    ]);
    await Promise.all([
      client.fetchPage("I0030", { start: 1 }),
      client.fetchPage("I0490", { start: 1 }),
      client.fetchPage("I0470", { start: 1 }),
    ]);
    const gaps = fetch.sent.slice(1).map((r, i) => r.atMs - fetch.sent[i].atMs);
    expect(gaps).toEqual([FOODSAFETY_LIMITS.minIntervalMs, FOODSAFETY_LIMITS.minIntervalMs]);
  });

  it("응답을 기다리다 시간이 지나면 network 실패예요", async () => {
    const hanging = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error(`aborted ${TEST_KEY}`)));
      })) as typeof fetch;
    const client = createFoodSafetyClient({
      apiKey: TEST_KEY,
      fetch: hanging,
      clock: fakeClock(),
      limits: { timeoutMs: 10 },
    });
    const failure = expectFailure(await client.fetchPage("I0030", { start: 1 }));
    expect(failure.kind).toBe("network");
    expectNoKey(failure);
  });
});

describe("실행 한 번에 클라이언트 하나", () => {
  it("세 서비스가 한 클라이언트의 호출 수 상한과 간격을 함께 써요", async () => {
    const { client, fetch } = setup(
      [
        { body: okBody("I0030", [], 0) },
        { body: okBody("I0490", [], 0) },
        { body: okBody("I0470", [], 0) },
      ],
      { limits: { maxCallsPerRun: 2 } },
    );
    expect((await client.fetchPages("I0030")).status).toBe("complete");
    expect((await client.fetchPages("I0490")).status).toBe("complete");
    const third = await client.fetchPages("I0470");
    expect(third.status).toBe("partial");
    expect(third.failure?.kind).toBe("budget_exhausted");
    expect(fetch.sent.length).toBe(2);
    expect(fetch.sent[1].atMs - fetch.sent[0].atMs).toBe(FOODSAFETY_LIMITS.minIntervalMs);
  });

  it("새 클라이언트는 셈을 처음부터 해요(다음 예약 실행용)", async () => {
    const clock = fakeClock();
    const fetch = fakeFetch(clock, [{ body: codeBody("I0030", "INFO-320") }, { body: okBody("I0030", [], 0) }]);
    const first = createFoodSafetyClient({ apiKey: TEST_KEY, fetch: fetch.impl, clock });
    expect(expectFailure(await first.fetchPage("I0030", { start: 1 })).kind).toBe("limited");
    const next = createFoodSafetyClient({ apiKey: TEST_KEY, fetch: fetch.impl, clock });
    expectPage(await next.fetchPage("I0030", { start: 1 }));
    expect(next.callsUsed()).toBe(1);
  });
});

describe("한도 값", () => {
  it("한 번에 받는 건수는 API 최대값 1,000이고, 한 실행의 호출 수는 시간당 한도 100보다 적어요", () => {
    expect(FOODSAFETY_LIMITS.pageSize).toBe(1000);
    expect(FOODSAFETY_LIMITS.maxCallsPerRun).toBeLessThan(100);
  });
});
