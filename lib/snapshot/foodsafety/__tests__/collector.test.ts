import { describe, expect, it } from "vitest";
import { dispositionRow, productRow, recallRow } from "@/lib/external/foodsafety/__tests__/fake-responses";
import { PreconditionFailed } from "../../blob-store";
import { memoryBlobStore, type MemoryBlobStore } from "../../memory-store";
import {
  FOODSAFETY_COLLECT_LIMITS,
  runFoodSafetyCollector,
  type FoodSafetyCollectorDeps,
} from "../collector";
import { FIELDS_VERSION } from "@/lib/external/foodsafety/services";
import { readFoodSafetyRecords } from "../read";
import { FOODSAFETY_STATE_PATH, readFoodSafetyState, toFoodSafetyStatus, type FoodSafetyState } from "../state";
import { fakeFoodSafetyClient, type FakeClientOptions } from "./fake-client";

// 한국 21:30 = UTC 12:30, 한국 3:30 = UTC 18:30(전날).
const EVENING = "2026-12-22T12:30:00.000Z";
const NIGHT = "2026-12-22T18:30:00.000Z";

function rows(make: (n: number) => Record<string, unknown>, count: number) {
  return Array.from({ length: count }, (_, i) => make(i + 1));
}

function clock(iso: string, stepMs = 0) {
  let t = Date.parse(iso);
  return {
    now: () => new Date(t),
    tick: () => {
      t += stepMs;
    },
  };
}

async function run(
  blob: MemoryBlobStore,
  at: string,
  client: FakeClientOptions | null,
  extra: Partial<FoodSafetyCollectorDeps> = {},
) {
  const c = clock(at, 1_000);
  const fake = client ? fakeFoodSafetyClient({ ...client, onCall: c.tick }) : null;
  const summary = await runFoodSafetyCollector({ blob, client: fake, now: c.now, runId: `run-${at}`, ...extra });
  return { summary, fake };
}

async function state(blob: MemoryBlobStore): Promise<FoodSafetyState> {
  const stored = await readFoodSafetyState(blob, { fresh: true });
  if (!stored) throw new Error("상태 파일이 없어요");
  return stored.value;
}

describe("부르는 시간", () => {
  it("한국 21:00~21:59, 3:00~3:59에는 불러요", async () => {
    for (const at of [
      "2026-12-22T12:00:00.000Z",
      "2026-12-22T12:59:59.000Z",
      "2026-12-22T18:00:00.000Z",
      "2026-12-22T18:59:59.000Z",
    ]) {
      const blob = memoryBlobStore();
      const { summary, fake } = await run(blob, at, { data: { I0490: { rows: rows(recallRow, 1) } } });
      expect(summary.skippedReason, at).toBeNull();
      expect(fake!.sent.length, at).toBeGreaterThan(0);
    }
  });

  const all = (products: number) => ({
    I0490: { rows: rows(recallRow, 1) },
    I0470: { rows: rows(dispositionRow, 1) },
    I0030: { rows: rows(productRow, products) },
  });

  it("한국 9시, 15시(낮 시간 한도)에도 첫 자료를 다 받을 때까지는 이어받아요", async () => {
    const blob = memoryBlobStore();
    const options = { data: all(10), pageSize: 2, maxCalls: 4 };
    const before: number[] = [];
    for (const at of [EVENING, "2026-12-23T00:30:00.000Z", "2026-12-23T06:30:00.000Z"]) {
      const { summary, fake } = await run(blob, at, options);
      expect(summary.skippedReason, at).toBeNull();
      expect(fake!.sent.length, at).toBeLessThanOrEqual(4);
      const { building } = (await state(blob)).services.I0030;
      before.push(building ? building.cursor.nextStart : Infinity);
    }
    expect(before[1]).toBeGreaterThan(before[0]);
    expect(before[2]).toBe(Infinity);
    expect((await readFoodSafetyRecords(blob, "I0030", { today: "2026-12-23" }))?.records).toHaveLength(10);
  });

  it("첫 자료를 다 받은 뒤에는 한국 9시, 15시(낮 시간 한도)에 부르지 않고 까닭을 남겨요", async () => {
    for (const at of ["2026-12-23T00:30:00.000Z", "2026-12-23T06:30:00.000Z"]) {
      const blob = memoryBlobStore();
      await run(blob, EVENING, { data: all(1) });
      const writes = blob.writeCount();
      const { summary, fake } = await run(blob, at, { data: all(1) });
      expect(summary).toMatchObject({ outcome: "skipped", skippedReason: "daytime_window", calls: 0 });
      expect(fake!.sent).toEqual([]);
      expect((await state(blob)).skippedReason).toBe("daytime_window");
      expect(blob.writeCount()).toBe(writes + 1);
    }
  });
});

describe("줄 수가 전체 건수와 맞지 않는 쪽", () => {
  const products = rows(productRow, 300);
  const full = (miscountAt: FakeClientOptions["miscountAt"]) => ({ data: { I0030: { rows: products } }, pageSize: 100, miscountAt });

  it("마지막 쪽이 몇 줄 다르면 받기를 끝내고, 모자랄 때만 끝을 확인하지 못했다고 적어요", async () => {
    for (const [count, result] of [[97, "end_unconfirmed"], [99, "complete"]] as const) {
      const blob = memoryBlobStore();
      const last = { service: "I0030" as const, start: 201, totalCount: 298, rows: products.slice(200, 200 + count) };
      const { summary } = await run(blob, EVENING, full([last]));
      expect(summary.services.I0030, String(count)).toMatchObject({ result, failure: null });
      const { published, building } = (await state(blob)).services.I0030;
      expect(building).toBeNull();
      expect(published).toMatchObject({ recordCount: 200 + count, endConfirmed: result === "complete" });
    }
  });

  it("많이 모자라거나 마지막 쪽이 아니면 저장하지 않고 멈추고, 몇 줄이 왔는지 남겨요", async () => {
    for (const [odd, received] of [
      [{ start: 201, totalCount: 300, rows: products.slice(200, 260) }, 60],
      // 98%까지 왔어도 아직 모자라요.
      [{ start: 201, totalCount: 300, rows: products.slice(200, 295) }, 95],
      [{ start: 201, totalCount: 300, rows: products.slice(0, 0) }, 0],
      // 전체 건수보다 많이 넘친 쪽은 건수를 믿을 수 없어요.
      [{ start: 201, totalCount: 210, rows: products.slice(200, 299) }, 99],
      [{ start: 101, totalCount: 300, rows: products.slice(100, 199) }, 99],
    ] as const) {
      const blob = memoryBlobStore();
      const { summary } = await run(blob, EVENING, full([{ service: "I0030", ...odd }]));
      expect(summary.services.I0030).toMatchObject({ result: "failed", failure: "bad_response" });
      const { published, building, fieldCheck } = (await state(blob)).services.I0030;
      expect(fieldCheck?.rows).toBe(received);
      expect(published).toBeNull();
      expect(building).toMatchObject({ recordCount: odd.start - 1, cursor: { nextStart: odd.start } });
    }
  });

  it("마지막 쪽이 꽉 찼으면 건수가 맞아도 끝을 확인하지 못했다고 적고, 다음 실행이 뒤에 온 줄까지 채워요", async () => {
    const real = rows(productRow, 301);
    // 원본은 301줄인데 300건이나 299건이라고 알려 줘요.
    for (const totalCount of [300, 299]) {
      const blob = memoryBlobStore();
      const at = (start: number, end: number) => ({ service: "I0030" as const, start, totalCount, rows: real.slice(start - 1, end) });
      const options = { data: { I0030: { rows: real } }, pageSize: 100, miscountAt: [at(201, 300), at(251, 301)] };
      if (totalCount === 300) await run(blob, EVENING, { ...options, replaceAt: [{ ...at(201, 300), code: "INFO-000" }] }, { limits: { pageSize: 100 } });
      else await run(blob, EVENING, options, { limits: { pageSize: 100 } });
      expect((await state(blob)).services.I0030, String(totalCount)).toMatchObject({
        lastResult: "end_unconfirmed",
        published: { endConfirmed: false, fullRows: 300 },
      });
      const { fake } = await run(blob, NIGHT, options, { limits: { pageSize: 100 } });
      expect(fake!.sent.filter((call) => call.service === "I0030" && call.changedSince === null).map((call) => call.start)).toEqual([201, 251]);
      expect((await state(blob)).services.I0030.published).toMatchObject({ endConfirmed: true, fullRows: 301, recordCount: 301 });
      expect((await readFoodSafetyRecords(blob, "I0030", { today: "2026-12-23" }))?.records).toHaveLength(301);
    }
  });

  it("줄 목록을 읽을 수 없는 응답이면 앞의 칸 이름 검사를 남기지 않아요", async () => {
    const blob = memoryBlobStore();
    const failAt = [{ service: "I0030" as const, start: 201, kind: "bad_response" as const, code: "INFO-000" }];
    await run(blob, EVENING, { ...full([]), failAt });
    expect((await state(blob)).services.I0030).toMatchObject({ lastFailure: "bad_response", fieldCheck: null, building: { recordCount: 200 } });
  });

  it("바뀐 것만 받을 때는 한 줄만 모자라도 끝내지 않아요", async () => {
    const blob = memoryBlobStore();
    const data = { I0030: { rows: products } };
    await run(blob, EVENING, { data, pageSize: 400 });
    const miscountAt = [{ service: "I0030" as const, start: 1, totalCount: 200, rows: products.slice(0, 199) }];
    await run(blob, "2026-12-23T12:30:00.000Z", { data, pageSize: 400, miscountAt });
    expect((await state(blob)).services.I0030).toMatchObject({
      lastResult: "failed",
      fieldCheck: { rows: 199 },
      published: { recordCount: 300, changesSince: "2026-12-22", changesCursor: { nextStart: 1, totalCount: 200 } },
    });
  });

  it("바뀐 것만 받을 때 안내한 건수보다 더 왔고 쪽이 차지 않았으면, 온 줄을 모두 저장하고 끝내요", async () => {
    const changed = products.slice(0, 40).map((row) => ({ ...row, PRDLST_NM: "바뀐 이름" }));
    for (const [name, pageSize, count, stored] of [
      ["몇 줄 더 옴", 400, 40, true],
      // 꽉 찬 쪽은 뒤에 더 있을 수 있어요.
      ["쪽이 꽉 참", 40, 40, false],
    ] as const) {
      const blob = memoryBlobStore();
      const data = { I0030: { rows: products } };
      await run(blob, EVENING, { data, pageSize: 400 });
      const miscountAt = [{ service: "I0030" as const, start: 1, totalCount: 38, rows: changed.slice(0, count) }];
      await run(blob, "2026-12-23T12:30:00.000Z", { data, pageSize, miscountAt });
      expect((await state(blob)).services.I0030, name).toMatchObject({
        lastResult: stored ? "complete" : "failed",
        published: { changesSince: stored ? "2026-12-23" : "2026-12-22", endConfirmed: true },
      });
      const { records } = (await readFoodSafetyRecords(blob, "I0030", { today: "2026-12-23" }))!;
      expect(records.filter((record) => record.details.productName === "바뀐 이름"), name).toHaveLength(stored ? 40 : 0);
      expect(records, name).toHaveLength(300);
    }
  });
});

describe("끝을 확인하지 못한 세대", () => {
  const products = rows(productRow, 320);
  const data = (count: number) => ({
    I0490: { rows: rows(recallRow, 1) },
    I0470: { rows: rows(dispositionRow, 1) },
    I0030: { rows: products.slice(0, count) },
  });
  /** 신고를 `count`줄 받고 끝을 확인하지 못한 채 끝낸 상태. */
  async function unconfirmed(count: number) {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: data(count), pageSize: 100 });
    const stored = await readFoodSafetyState(blob, { fresh: true });
    const next = structuredClone(stored!.value);
    next.services.I0030.published!.endConfirmed = false;
    await blob.write(FOODSAFETY_STATE_PATH, next, { ifMatch: stored!.etag });
    return blob;
  }
  const NOON = "2026-12-23T04:30:00.000Z";
  const limits = { pageSize: 100 };
  const probe = { service: "I0030" as const, start: 201 };
  /** 201번부터 `last`번까지 온 쪽. */
  const until = (last: number, totalCount: number) => ({ ...probe, totalCount, rows: products.slice(200, last) });
  const ids = async (blob: MemoryBlobStore) =>
    (await readFoodSafetyRecords(blob, "I0030", { today: "2026-12-23" }))!.records.length;

  it("낮에도 마지막 쪽부터 다시 받아, 늘어난 줄까지 저장하고 끝을 확인해요", async () => {
    const cases: Array<[string, number, Partial<FakeClientOptions>, number[]]> = [
      ["뒤에 줄이 없음", 298, {}, [201]],
      ["안내한 건수가 받은 줄보다 적음", 298, { miscountAt: [until(298, 296)] }, [201]],
      ["새 줄이 생김", 299, {}, [201]],
      ["새 줄이 다음 쪽까지 생김", 320, {}, [201, 251]],
    ];
    for (const [name, count, options, starts] of cases) {
      const blob = await unconfirmed(298);
      const { summary, fake } = await run(blob, NOON, { data: data(count), pageSize: 100, ...options }, { limits });
      expect(summary.skippedReason, name).toBeNull();
      expect(fake!.sent.filter((call) => call.changedSince === null).map((call) => call.start), name).toEqual(starts);
      const { I0030 } = (await state(blob)).services;
      expect(I0030.published, name).toMatchObject({ endConfirmed: true, recordCount: count, fullRows: count });
      expect(I0030, name).toMatchObject({ lastResult: "complete", lastFailure: null, lastCode: "INFO-000" });
      expect(await ids(blob), name).toBe(count);
      // 확인한 뒤에는 다시 낮에 쉬어요.
      expect((await run(blob, "2026-12-23T06:30:00.000Z", { data: data(count) })).summary.skippedReason, name).toBe("daytime_window");
    }
  });

  it("마지막 쪽이 덜 온 채 끝난 세대는, 빠진 줄을 채운 다음에만 확인해요", async () => {
    const blob = memoryBlobStore();
    // 마지막 쪽에서 가운데 한 줄이 빠졌어요.
    const short = [...products.slice(200, 250), ...products.slice(251, 298)];
    await run(blob, EVENING, { data: data(298), pageSize: 100, miscountAt: [{ ...probe, totalCount: 298, rows: short }] }, { limits });
    expect((await state(blob)).services.I0030.published).toMatchObject({ endConfirmed: false, fullRows: 297 });
    expect(await ids(blob)).toBe(297);
    await run(blob, NOON, { data: data(298), pageSize: 100 }, { limits });
    expect((await state(blob)).services.I0030.published).toMatchObject({ endConfirmed: true, fullRows: 298 });
    expect(await ids(blob)).toBe(298);
  });

  it("끝까지 온 것을 알 수 없으면 저장하지 않고, 받은 응답을 상태에 남겨요", async () => {
    const next = { service: "I0030" as const, start: 251 };
    const cases: Array<[string, number, Partial<FakeClientOptions>, object]> = [
      ["안내한 건수가 온 줄보다 많음", 298, { miscountAt: [until(298, 299)] }, { lastCode: "INFO-000", lastFailure: null }],
      ["받은 줄까지 오지 않음", 298, { miscountAt: [until(290, 280)] }, { lastCode: "INFO-000", lastFailure: null }],
      ["빈 쪽", 298, { miscountAt: [{ ...probe, totalCount: 280, rows: [] }] }, { lastCode: "INFO-000", lastFailure: null }],
      ["자료 없음", 298, { replaceAt: [{ ...probe, code: "INFO-200", totalCount: 0, rows: [] }] }, { lastCode: "INFO-200", lastFailure: null }],
      ["안내한 건수보다 많이 넘침", 298, { miscountAt: [until(298, 100)] }, { lastCode: "INFO-000", lastFailure: null }],
      ["꽉 찬 쪽 다음이 자료 없음", 300, { miscountAt: [until(300, 299)], replaceAt: [{ ...next, code: "INFO-200", totalCount: 0, rows: [] }] }, { lastCode: "INFO-200", lastFailure: null }],
      ["부르지 못함", 298, { failAt: [{ ...probe, kind: "network" }] }, { lastFailure: "network" }],
    ];
    for (const [name, count, options, left] of cases) {
      const blob = await unconfirmed(count);
      await run(blob, NOON, { data: data(count), pageSize: 100, ...options }, { limits });
      const { I0030 } = (await state(blob)).services;
      expect(I0030.published, name).toMatchObject({ endConfirmed: false, fullRows: count, recordCount: count });
      // 바뀐 것만 받기가 잘 끝났어도 "complete"로 가려지지 않아요.
      expect(I0030, name).toMatchObject({ lastResult: "end_unconfirmed", ...left });
    }
  });

  it("저장하지 못했거나, 중간에 부르는 수가 다 됐거나, 칸이 맞지 않으면 확인한 것으로 하지 않아요", async () => {
    const odd = Array.from({ length: 98 }, () => ({ OTHER: "1" }));
    const cases: Array<[string, number, Partial<FakeClientOptions>, object, object]> = [
      ["저장 상한", 299, {}, { maxStoredBytes: 1 }, { lastResult: "failed", lastFailure: "storage_cap" }],
      // 바뀐 것 세 번 다음에 한 쪽만 부를 수 있어요.
      ["부르는 수", 320, { maxCalls: 4 }, {}, { lastResult: "end_unconfirmed" }],
      ["칸 이름", 298, { replaceAt: [{ ...probe, code: "INFO-000", totalCount: 298, rows: odd }] }, {}, { lastResult: "failed", lastFailure: "bad_response" }],
    ];
    for (const [name, count, options, extra, left] of cases) {
      const blob = await unconfirmed(298);
      const { fake } = await run(blob, NOON, { data: data(count), pageSize: 100, ...options }, { limits: { ...limits, ...extra } });
      expect(fake!.sent.filter((call) => call.changedSince === null), name).toHaveLength(1);
      const { I0030 } = (await state(blob)).services;
      expect(I0030.published, name).toMatchObject({ endConfirmed: false, fullRows: 298, recordCount: 298 });
      expect(I0030, name).toMatchObject(left);
      expect(await ids(blob), name).toBe(298);
    }
  });
});

describe("끝을 확인할 때 키가 없으면", () => {
  it("다 된 것으로 하지 않고 no_key를 남겨요", async () => {
    const blob = memoryBlobStore();
    const full = { I0490: { rows: rows(recallRow, 2), withTotal: false }, I0470: { rows: rows(dispositionRow, 1) }, I0030: { rows: rows(productRow, 1) } };
    await run(blob, EVENING, { data: full });
    expect((await state(blob)).services.I0490.published?.endConfirmed).toBe(false);
    const { summary } = await run(blob, "2026-12-22T21:30:00.000Z", { data: {}, noKey: true });
    expect(summary).toMatchObject({ outcome: "skipped", skippedReason: "no_key" });
  });
});

describe("오늘 바뀐 자료", () => {
  it("다 받은 날에는 19시(한국)가 지나야 바뀐 것을 불러요", async () => {
    const blob = memoryBlobStore();
    // 회수만 다 받고 신고는 남아 있어 낮에도 도는 날이에요.
    const options = { data: { I0490: { rows: rows(recallRow, 1) }, I0030: { rows: rows(productRow, 40) } }, maxCalls: 6 };
    const sentFor = async (at: string) =>
      (await run(blob, at, options)).fake!.sent.filter((call) => call.service === "I0490").map((call) => call.changedSince);
    expect(await sentFor("2026-12-23T00:30:00.000Z")).toEqual([null]);
    expect(await sentFor("2026-12-23T03:30:00.000Z")).toEqual([]);
    expect((await state(blob)).services.I0490).toMatchObject({ lastResult: "complete", lastFailure: null });
    expect(await sentFor("2026-12-23T12:30:00.000Z")).toEqual(["2026-12-23"]);
  });
});

describe("키가 없을 때", () => {
  it("클라이언트가 없으면 부르지 않고 no_key를 남겨요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(blob, EVENING, null);
    expect(summary).toMatchObject({ outcome: "skipped", skippedReason: "no_key" });
    const s = await state(blob);
    expect(s.skippedReason).toBe("no_key");
    expect(s.lastRunAt).toBe(EVENING);
  });

  it("클라이언트가 no_key를 돌려주면 서비스 결과는 그대로 두고 까닭만 남겨요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(blob, EVENING, { data: {}, noKey: true });
    expect(summary).toMatchObject({ outcome: "skipped", skippedReason: "no_key", services: {} });
    const s = await state(blob);
    expect(s.skippedReason).toBe("no_key");
    expect(s.lease).toBeNull();
    expect(s.services.I0490.lastResult).toBeNull();
  });
});

describe("처음부터 다 받기와 이어받기", () => {
  it("한 클라이언트로 세 서비스를 받고, 호출 수 상한 안에서 첫 바퀴는 서비스마다 고르게 나눠요", async () => {
    const blob = memoryBlobStore();
    const data = {
      I0490: { rows: rows(recallRow, 40) },
      I0470: { rows: rows(dispositionRow, 40) },
      I0030: { rows: rows(productRow, 40) },
    };
    const { summary, fake } = await run(blob, EVENING, { data, pageSize: 2, maxCalls: 20 });
    expect(fake!.sent.length).toBe(20);
    expect(summary.calls).toBe(20);
    const per = (id: string) => fake!.sent.filter((c) => c.service === id).length;
    // 첫 바퀴 6번씩, 남은 2번은 앞 서비스(회수 정보)가 써요.
    expect([per("I0490"), per("I0470"), per("I0030")]).toEqual([8, 6, 6]);
    expect(summary.outcome).toBe("partial");
    const s = await state(blob);
    expect(s.services.I0490.building?.cursor.nextStart).toBe(17);
    expect(s.services.I0470.building?.cursor.nextStart).toBe(13);
    expect(s.lease).toBeNull();
    // 쓰기: 실행 표시 1 + 조각 3(서비스마다 하나) + 마지막 상태 1
    expect(blob.writeCount()).toBe(5);
  });

  it("다음 실행이 멈춘 자리부터 이어받고, 다 받으면 화면이 읽는 세대가 돼요", async () => {
    const blob = memoryBlobStore();
    const data = { I0490: { rows: rows(recallRow, 30) } };
    // 다른 두 서비스가 빈 자료(INFO-200)로 한 번씩 써서 회수 정보는 8번(16줄)을 받아요.
    await run(blob, EVENING, { data, pageSize: 2, maxCalls: 10 });
    expect((await state(blob)).services.I0490.building?.cursor.nextStart).toBe(17);
    expect(await readFoodSafetyRecords(blob, "I0490", { today: "2026-12-22" })).toBeNull();

    const { fake } = await run(blob, NIGHT, { data, pageSize: 2, maxCalls: 10 });
    expect(fake!.sent[0]).toEqual({ service: "I0490", start: 17, changedSince: null });
    const s = await state(blob);
    expect(s.services.I0490.building).toBeNull();
    expect(s.services.I0490.published).toMatchObject({ recordCount: 30, endConfirmed: true, changesSince: "2026-12-22" });
    expect(s.services.I0490.lastResult).toBe("complete");

    const set = await readFoodSafetyRecords(blob, "I0490", { today: "2026-12-23" });
    expect(set?.records).toHaveLength(30);
    expect(set?.endConfirmed).toBe(true);
  });

  it("처음부터 다 받기에서 빈 자료(INFO-200)가 오면 실패로 남기고 다음 실행이 다시 받아요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(blob, EVENING, { data: { I0490: { rows: [] } } });
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "bad_response", code: "INFO-200" });
    expect((await state(blob)).services.I0490).toMatchObject({ published: null, building: null });
    const { fake } = await run(blob, NIGHT, { data: { I0490: { rows: rows(recallRow, 2) } } });
    expect(fake!.sent[0]).toEqual({ service: "I0490", start: 1, changedSince: null });
    expect((await state(blob)).services.I0490.published?.recordCount).toBe(2);
  });
});

describe("전체 건수 없이 빈 정상 응답(empty_without_total)", () => {
  it("건수가 쪽 크기의 배수면 끝 다음 쪽에서 멈추지 않고 세대를 끝내되, 끝을 확인하지 못했다고 적어요", async () => {
    const blob = memoryBlobStore();
    const data = { I0490: { rows: rows(recallRow, 4), withTotal: false } };
    const { summary } = await run(blob, EVENING, { data, pageSize: 2 });
    expect(summary.services.I0490).toMatchObject({ result: "end_unconfirmed", failure: "bad_response", written: 4 });
    const s = await state(blob);
    expect(s.services.I0490.published).toMatchObject({ recordCount: 4, endConfirmed: false });
    expect(s.services.I0490.building).toBeNull();
    expect(s.services.I0490.lastResult).not.toBe("complete");

    // 다음 실행은 바뀐 것만 받기로 넘어가고, 끝인지는 한 번만 다시 불러 봐요.
    const next = await run(blob, NIGHT, { data, pageSize: 2 });
    const recalls = next.fake!.sent.filter((call) => call.service === "I0490");
    expect(recalls[0].changedSince).toBe("2026-12-22");
    expect(recalls.filter((call) => call.changedSince === null)).toEqual([{ service: "I0490", start: 1, changedSince: null }]);
    expect((await state(blob)).services.I0490.published?.endConfirmed).toBe(false);
  });

  it("바뀐 것만 받기에서 나오면 그 받기를 끝내고 다음 날짜로 넘어가요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: rows(recallRow, 2) } }, pageSize: 2 });
    await run(blob, "2026-12-23T12:30:00.000Z", {
      data: { I0490: { rows: rows(recallRow, 2), changes: [], withTotal: false } },
      pageSize: 2,
    });
    const s = await state(blob);
    expect(s.services.I0490.published?.changesSince).toBe("2026-12-23");
    expect(s.services.I0490.published?.changesCursor).toBeNull();
    expect(s.services.I0490.lastResult).toBe("end_unconfirmed");
  });

  it("상태 경로에는 complete로 보이지 않아요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: rows(recallRow, 2), withTotal: false } }, pageSize: 2 });
    const status = toFoodSafetyStatus(await state(blob));
    expect(status?.services.I0490).toMatchObject({ lastResult: "end_unconfirmed", lastFailure: "bad_response" });
  });
});

describe("바뀐 것만 받기", () => {
  it("다 받은 세대가 있으면 그 시작일부터 바뀐 것을 먼저 받고, 뒤 조각이 같은 ID를 덮어요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: rows(recallRow, 2) } } });
    const changed = [recallRow(1, { PRDTNM: "이름이 바뀐 유산균" }), recallRow(3)];
    const { fake } = await run(blob, NIGHT, { data: { I0490: { rows: rows(recallRow, 2), changes: changed } } });
    expect(fake!.sent[0]).toEqual({ service: "I0490", start: 1, changedSince: "2026-12-22" });
    const set = await readFoodSafetyRecords(blob, "I0490", { today: "2026-12-23" });
    expect(set?.records.map((r) => r.name).sort()).toEqual(["시험용 유산균 2", "시험용 유산균 3", "이름이 바뀐 유산균"]);
    expect((await state(blob)).services.I0490.published?.changesSince).toBe("2026-12-23");
  });

  it("바뀐 것만 받기가 상한에 닿으면 그 자리를 남겨 다음 실행이 이어받아요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: rows(recallRow, 2) } } });
    const data = { I0490: { rows: rows(recallRow, 2), changes: rows(recallRow, 10) } };
    await run(blob, NIGHT, { data, pageSize: 2, maxCalls: 3 });
    const s = await state(blob);
    expect(s.services.I0490.published?.changesCursor).toEqual({ nextStart: 7, totalCount: 10 });
    expect(s.services.I0490.published?.changesSince).toBe("2026-12-22");
    const next = await run(blob, "2026-12-23T12:30:00.000Z", { data, pageSize: 2 });
    expect(next.fake!.sent[0]).toEqual({ service: "I0490", start: 7, changedSince: "2026-12-22" });
  });

  it("다 받은 지 14일이 지나면 처음부터 다시 받고, 다 받으면 앞 세대 조각을 다음 실행에서 지워요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: rows(recallRow, 2) } } });
    const old = (await state(blob)).services.I0490.published!;
    const later = "2027-01-06T12:30:00.000Z";
    await run(blob, later, { data: { I0490: { rows: rows(recallRow, 1), changes: [] } } });
    const s = await state(blob);
    expect(s.services.I0490.published?.id).not.toBe(old.id);
    expect(s.services.I0490.retired).toHaveLength(old.shards.length);
    const oldPaths = blob.pathnames().filter((p) => p.includes(old.id));
    expect(oldPaths.length).toBeGreaterThan(0);
    await run(blob, "2027-01-06T18:30:00.000Z", { data: { I0490: { rows: rows(recallRow, 1), changes: [] } } });
    expect(blob.pathnames().filter((p) => p.includes(old.id))).toEqual([]);
    expect((await state(blob)).services.I0490.retired).toEqual([]);
  });
});

describe("옮기는 칸이 늘었을 때", () => {
  const data = {
    I0490: { rows: rows(recallRow, 2), changes: [] },
    I0470: { rows: rows(dispositionRow, 2), changes: [] },
    I0030: { rows: rows(productRow, 10), changes: [] },
  };
  const MORNING = "2026-12-23T00:30:00.000Z";
  const AFTERNOON = "2026-12-23T06:30:00.000Z";

  /** 칸의 판을 적지 않던 때의 상태 파일로 되돌려요. */
  async function forgetVersions(blob: MemoryBlobStore) {
    const old = JSON.parse(JSON.stringify(await state(blob))) as FoodSafetyState;
    for (const service of Object.values(old.services)) {
      for (const generation of [service.published, service.building]) {
        if (generation) delete (generation as { fieldsVersion?: number }).fieldsVersion;
      }
    }
    await blob.write(FOODSAFETY_STATE_PATH, old);
  }

  it("14일이 되지 않아도 그 서비스만 처음부터 다시 받고, 다 받을 때까지는 앞 자료를 그대로 읽어요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data });
    await forgetVersions(blob);
    const before = (await state(blob)).services;
    expect(before.I0030.published).toMatchObject({ fieldsVersion: 1, recordCount: 10 });

    // 밤: 회수와 행정처분의 바뀐 것을 먼저 부르고, 남은 수로 품목제조 신고를 받아요.
    const night = await run(blob, NIGHT, { data, pageSize: 4, maxCalls: 5 });
    expect(night.fake!.sent.map(({ service, start }) => `${service} ${start}`)).toEqual([
      "I0490 1",
      "I0470 1",
      "I0030 1",
      "I0030 1",
      "I0030 5",
    ]);
    const middle = (await state(blob)).services;
    expect(middle.I0030.published?.id).toBe(before.I0030.published!.id);
    expect(middle.I0030.building).toMatchObject({ fieldsVersion: FIELDS_VERSION.I0030, recordCount: 8 });
    expect([middle.I0490.building, middle.I0470.building]).toEqual([null, null]);
    expect((await readFoodSafetyRecords(blob, "I0030", { today: "2026-12-23" }))?.records).toHaveLength(10);

    // 낮에도 이어받아요. 실패해도 화면이 읽는 자료는 그대로예요.
    const failAt = [{ service: "I0030" as const, start: 9, kind: "bad_response" as const, code: "INFO-000" }];
    await run(blob, MORNING, { data, pageSize: 4, failAt });
    expect((await state(blob)).services.I0030.published?.id).toBe(before.I0030.published!.id);
    expect((await readFoodSafetyRecords(blob, "I0030", { today: "2026-12-23" }))?.records).toHaveLength(10);

    const day = await run(blob, AFTERNOON, { data, pageSize: 4 });
    expect(day.fake!.sent).toEqual([{ service: "I0030", start: 9, changedSince: null }]);
    const after = (await state(blob)).services.I0030;
    expect(after.published?.id).toBe(middle.I0030.building!.id);
    expect(after.published).toMatchObject({ fieldsVersion: FIELDS_VERSION.I0030, recordCount: 10 });

    // 다 받은 뒤에는 다시 낮에 부르지 않아요.
    expect((await run(blob, "2026-12-24T00:30:00.000Z", { data })).summary.skippedReason).toBe("daytime_window");
  });

  it("옛 칸으로 받던 세대는 버리고 처음부터 다시 받아요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data, pageSize: 4, maxCalls: 3 });
    const old = (await state(blob)).services.I0030.building!;
    expect(old.recordCount).toBe(4);
    await forgetVersions(blob);
    const { fake } = await run(blob, NIGHT, { data, pageSize: 4 });
    expect(fake!.sent.filter((call) => call.service === "I0030").map((call) => call.start)).toEqual([1, 5, 9]);
    const { published, retired } = (await state(blob)).services.I0030;
    expect(published).toMatchObject({ fieldsVersion: FIELDS_VERSION.I0030, recordCount: 10 });
    expect(retired.every((path) => path.includes(old.id))).toBe(true);
    expect(retired).toHaveLength(old.shards.length);
  });
});

describe("실패", () => {
  it("한 서비스가 실패해도 다른 서비스는 받고, 실패한 쪽부터 다시 받아요", async () => {
    const blob = memoryBlobStore();
    const data = {
      I0490: { rows: rows(recallRow, 6) },
      I0470: { rows: rows(dispositionRow, 2) },
    };
    const { summary } = await run(blob, EVENING, {
      data,
      pageSize: 2,
      failAt: [{ service: "I0490", start: 3, kind: "limited", code: "INFO-300" }],
    });
    expect(summary.outcome).toBe("failed");
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "limited", code: "INFO-300", written: 2 });
    expect(summary.services.I0470).toMatchObject({ result: "complete", written: 2 });
    const s = await state(blob);
    expect(s.services.I0490.building?.cursor.nextStart).toBe(3);
    expect(s.services.I0490.lastFailure).toBe("limited");
    expect(s.services.I0470.published?.recordCount).toBe(2);
  });

  it("저장 한도를 넘을 조각은 쓰지 않고 이어받을 자리도 그대로 둬요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(
      blob,
      EVENING,
      { data: { I0490: { rows: rows(recallRow, 4) } }, pageSize: 2 },
      { limits: { maxStoredBytes: 100 } },
    );
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "storage_cap", written: 0 });
    const s = await state(blob);
    expect(s.services.I0490.building?.cursor.nextStart).toBe(1);
    expect(s.services.I0490.lastFailure).toBe("storage_cap");
    expect(blob.pathnames()).toEqual([FOODSAFETY_STATE_PATH]);
    expect(toFoodSafetyStatus(s)?.services.I0490).toMatchObject({ lastResult: "failed", lastFailure: "storage_cap" });
  });

  it("정해진 꼴이 아닌 결과 코드는 상태와 실행 요약에 싣지 않아요", async () => {
    for (const code of ["뜻밖의 글 key-1234", "WEIRD-001", "INFO-0000", "info-000"]) {
      const blob = memoryBlobStore();
      const { summary } = await run(blob, EVENING, {
        data: {},
        failAt: [{ service: "I0490", start: 1, kind: "unknown_code", code }],
      });
      expect(summary.services.I0490).toMatchObject({ failure: "unknown_code", code: null });
      expect((await state(blob)).services.I0490.lastCode).toBeNull();
    }
  });

  it("시간 예산이 다하면 새 쪽을 부르지 않고 받은 데까지 적어요", async () => {
    const blob = memoryBlobStore();
    const c = clock(EVENING, 60_000);
    const fake = fakeFoodSafetyClient({ data: { I0490: { rows: rows(recallRow, 20) } }, pageSize: 2, onCall: c.tick });
    await runFoodSafetyCollector({ blob, client: fake, now: c.now, runId: "time" });
    // 200초 예산에 한 번에 60초씩이면 네 번째 호출 뒤 멈춰요.
    expect(fake.sent).toHaveLength(4);
    expect((await state(blob)).services.I0490.building?.cursor.nextStart).toBe(9);
  });

  it("다른 실행이 돌고 있으면 부르지 않아요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: [] } } });
    const s = await state(blob);
    s.lease = { runId: "other", until: "2026-12-22T12:40:00.000Z" };
    const stored = await readFoodSafetyState(blob, { fresh: true });
    await blob.write(FOODSAFETY_STATE_PATH, s, { ifMatch: stored!.etag });
    const { summary, fake } = await run(blob, "2026-12-22T12:35:00.000Z", { data: { I0490: { rows: [] } } });
    expect(summary.outcome).toBe("busy");
    expect(fake!.sent).toEqual([]);
  });

  it("오류가 나면 실행 중 표시를 지우고 오류를 다시 던져요", async () => {
    const blob = memoryBlobStore();
    const broken: typeof blob = {
      ...blob,
      write: async (pathname, value, options) => {
        if (pathname !== FOODSAFETY_STATE_PATH) throw new Error("쓰기 실패");
        return blob.write(pathname, value, options);
      },
    };
    await expect(
      run(broken as MemoryBlobStore, EVENING, { data: { I0490: { rows: rows(recallRow, 2) } } }),
    ).rejects.toThrow("쓰기 실패");
    expect((await state(blob)).lease).toBeNull();
  });
});

describe("칸이 맞지 않을 때", () => {
  /** 칸 이름을 모두 바꾼 줄. */
  const renamed = (row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(row).map(([name, value]) => [`X_${name}`, value]));

  it("칸 이름이 하나도 맞지 않으면 한 번만 부르고 저장하지 않으며, 다른 서비스는 받아요", async () => {
    const blob = memoryBlobStore();
    const { summary, fake } = await run(blob, EVENING, {
      data: { I0490: { rows: rows(recallRow, 10).map(renamed) }, I0470: { rows: rows(dispositionRow, 2) } },
      pageSize: 2,
    });
    expect(fake!.sent.filter((c) => c.service === "I0490")).toHaveLength(1);
    expect(summary.outcome).toBe("failed");
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "bad_response", rows: 2, written: 0 });
    expect(summary.services.I0470).toMatchObject({ result: "complete", written: 2 });
    expect(blob.pathnames().filter((p) => p.includes("/I0490/"))).toEqual([]);

    const s = await state(blob);
    expect(s.services.I0490.published).toBeNull();
    expect(s.services.I0490.building?.cursor.nextStart).toBe(1);
    const status = toFoodSafetyStatus(s)!.services.I0490;
    expect(status).toMatchObject({ lastResult: "failed", lastFailure: "bad_response", nextStart: 1, recordCount: 0 });
    expect(status.fieldCheck?.neverSeen).toEqual(expect.arrayContaining(["RTRVLDSUSE_SEQ", "PRDTNM", "CRET_DTM"]));
  });

  it("칸이 다시 맞으면 멈춘 쪽부터 이어받아요", async () => {
    const blob = memoryBlobStore();
    const good = rows(recallRow, 4);
    await run(blob, EVENING, { data: { I0490: { rows: good.map(renamed) } }, pageSize: 2 });
    await run(blob, NIGHT, { data: { I0490: { rows: good } }, pageSize: 2 });
    expect((await state(blob)).services.I0490).toMatchObject({
      lastResult: "complete",
      lastFailure: null,
      published: { recordCount: 4 },
    });
  });

  it("서비스마다 꼭 있어야 하는 칸 하나만 없어도 멈춰요", async () => {
    const cases = [
      ["I0490", recallRow, ["RTRVLDSUSE_SEQ", "PRDTNM", "CRET_DTM"]],
      ["I0470", dispositionRow, ["DSPSDTLS_SEQ", "PRCSCITYPOINT_BSSHNM", "DSPS_DCSNDT", "PUBLIC_DT"]],
      ["I0030", productRow, ["PRDLST_REPORT_NO", "PRDLST_NM", "PRMS_DT"]],
    ] as const;
    for (const [service, make, fields] of cases) {
      for (const field of fields) {
        const blob = memoryBlobStore();
        const without = (row: Record<string, unknown>) =>
          Object.fromEntries(Object.entries(row).filter(([name]) => name !== field));
        const data = { [service]: { rows: rows(make, 4).map(without) } };
        const { summary } = await run(blob, EVENING, { data, pageSize: 2 });
        expect(summary.services[service], field).toMatchObject({ calls: 1, result: "failed", failure: "bad_response" });
        expect(summary.services[service]?.fieldCheck?.neverSeen, field).toEqual([field]);
      }
    }
  });

  it("첫 쪽의 날짜를 하나도 읽지 못하면 멈추고, 읽는 줄이 있으면 계속 받아요", async () => {
    const bad = { CRET_DTM: "날짜 아님" };
    const blob = memoryBlobStore();
    const stopped = await run(blob, EVENING, {
      data: { I0490: { rows: [recallRow(1, bad), recallRow(2, bad), recallRow(3)] } },
      pageSize: 2,
    });
    expect(stopped.summary.services.I0490).toMatchObject({
      result: "failed",
      failure: "bad_response",
      written: 0,
      skipped: { bad_date: 2 },
    });
    const mixed = await run(memoryBlobStore(), EVENING, {
      data: { I0490: { rows: [recallRow(1, bad), recallRow(2), recallRow(3, bad), recallRow(4)] } },
      pageSize: 2,
    });
    expect(mixed.summary.services.I0490).toMatchObject({ result: "complete", written: 2, skipped: { bad_date: 2 } });
  });

  it("공개기한이 모두 지난 첫 쪽은 칸이 맞는 것이라 멈추지 않아요", async () => {
    const past = { PUBLIC_DT: "20261201" };
    const { summary } = await run(memoryBlobStore(), EVENING, {
      data: { I0470: { rows: [dispositionRow(1, past), dispositionRow(2, past), dispositionRow(3)] } },
      pageSize: 2,
    });
    expect(summary.services.I0470).toMatchObject({ result: "complete", written: 1, skipped: { public_period_ended: 2 } });
  });

  it("중간 쪽부터 칸이 달라지면 앞쪽은 저장하고, 멈춘 쪽의 없는 칸 이름을 상태에 남겨요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(blob, EVENING, {
      data: { I0490: { rows: [...rows(recallRow, 2), renamed(recallRow(3)), renamed(recallRow(4))] } },
      pageSize: 2,
    });
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "bad_response", rows: 4, written: 2 });
    const s = (await state(blob)).services.I0490;
    expect(s.building?.cursor.nextStart).toBe(3);
    expect(s.fieldCheck).toMatchObject({ rows: 2, neverSeen: expect.arrayContaining(["RTRVLDSUSE_SEQ"]) });
  });

  it("바뀐 것만 받기와 다시 받기에서 칸이 달라져도 화면이 읽는 세대는 그대로예요", async () => {
    const blob = memoryBlobStore();
    const good = rows(recallRow, 2);
    await run(blob, EVENING, { data: { I0490: { rows: good } } });
    const before = (await state(blob)).services.I0490.published;
    const { fake, summary } = await run(blob, "2027-01-06T12:30:00.000Z", {
      data: { I0490: { rows: good.map(renamed), changes: good.map(renamed) } },
    });
    // 바뀐 것만 받기와 다시 받기가 한 번씩 부르고 멈춰요.
    expect(fake!.sent.filter((c) => c.service === "I0490")).toHaveLength(2);
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "bad_response" });
    const published = (await state(blob)).services.I0490.published;
    expect(published).toEqual({ ...before, changesCursor: { nextStart: 1, totalCount: null } });
    expect((await readFoodSafetyRecords(blob, "I0490", { today: "2027-01-06" }))?.records).toHaveLength(2);
  });
});

describe("화면이 읽는 세대 지키기", () => {
  const REFRESH = "2027-01-06T12:30:00.000Z";
  const AFTER = "2027-01-06T18:30:00.000Z";

  async function published(count: number) {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: rows(recallRow, count) } }, pageSize: 2 });
    return blob;
  }
  const read = async (blob: MemoryBlobStore) =>
    (await readFoodSafetyRecords(blob, "I0490", { today: "2027-01-06" }))?.records.length;

  it("다시 받기가 비었거나 크게 줄었으면 앞 세대를 그대로 둬요", async () => {
    const cases: Array<[string, FakeClientOptions]> = [
      ["INFO-200", { data: { I0490: { rows: [] } } }],
      ["건수 없는 빈 응답", { data: { I0490: { rows: [], withTotal: false } } }],
      ["절반보다 적음", { data: { I0490: { rows: rows(recallRow, 2) } } }],
      [
        "가운데 쪽의 INFO-200",
        {
          data: { I0490: { rows: rows(recallRow, 6) } },
          replaceAt: [{ service: "I0490", start: 5, code: "INFO-200", totalCount: 0, rows: [] }],
        },
      ],
      [
        "둘째 쪽부터 읽을 수 없는 날짜",
        { data: { I0490: { rows: rows((n) => recallRow(n, n > 2 ? { CRET_DTM: "날짜 아님" } : {}), 6) } } },
      ],
    ];
    for (const [name, client] of cases) {
      const blob = await published(6);
      const { summary } = await run(blob, REFRESH, { ...client, pageSize: 2 });
      expect(summary.services.I0490, name).toMatchObject({ result: "failed", failure: "bad_response" });
      await run(blob, AFTER, { ...client, pageSize: 2 });
      expect(await read(blob), name).toBe(6);
      expect((await state(blob)).services.I0490.published?.fullRecords, name).toBe(6);
    }
  });

  it("받는 사이 전체 건수가 조금 줄면 새 건수대로 끝내요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, {
      data: { I0490: { rows: rows(recallRow, 6) } },
      pageSize: 2,
      replaceAt: [{ service: "I0490", start: 5, code: "INFO-000", totalCount: 5, rows: [recallRow(5)] }],
    });
    expect((await state(blob)).services.I0490).toMatchObject({ lastResult: "complete", published: { recordCount: 5 } });
  });

  it("건수를 모른 채 꽉 찬 쪽 뒤에 INFO-200이 오면 끝내되 확인하지 못했다고 적어요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, {
      data: { I0490: { rows: rows(recallRow, 2), withTotal: false } },
      pageSize: 2,
      replaceAt: [{ service: "I0490", start: 3, code: "INFO-200", totalCount: 0, rows: [] }],
    });
    expect((await state(blob)).services.I0490).toMatchObject({
      lastResult: "end_unconfirmed",
      lastFailure: null,
      published: { recordCount: 2, endConfirmed: false },
    });
  });

  it("바뀐 줄 하나의 칸이 틀려도 14일 뒤 다시 받기는 돌아요", async () => {
    const blob = await published(2);
    const { CRET_DTM: _date, ...broken } = recallRow(9);
    void _date;
    await run(blob, REFRESH, { data: { I0490: { rows: rows(recallRow, 3), changes: [broken] } }, pageSize: 2 });
    expect((await state(blob)).services.I0490.published).toMatchObject({ recordCount: 3, changesCursor: null });
  });

  it("날짜 조건이 듣지 않아 전체가 다시 오면 저장하지 않아요", async () => {
    const blob = await published(6);
    const data = { I0490: { rows: rows(recallRow, 6), changes: rows(recallRow, 6) } };
    const before = blob.pathnames();
    const { summary } = await run(blob, NIGHT, { data, pageSize: 2 }, { limits: { suspiciousChanges: 5 } });
    expect(summary.services.I0490).toMatchObject({ calls: 1, result: "failed", failure: "bad_response", written: 0 });
    expect(blob.pathnames()).toEqual(before);
  });

  it("저장 상한은 이미 쓴 크기까지 세고, 자리가 없으면 받던 세대를 비운 뒤 바뀐 것만 받아요", async () => {
    const blob = await published(6);
    const used = (await state(blob)).services.I0490.published!.bytes;
    const limits = { maxStoredBytes: Math.floor(used * 1.5) };
    const data = { I0490: { rows: rows(recallRow, 6), changes: [] as Record<string, unknown>[] } };
    const { summary } = await run(blob, REFRESH, { data, pageSize: 2 }, { limits });
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "storage_cap" });
    expect((await state(blob)).services.I0490.building).toBeNull();

    data.I0490.changes = [recallRow(7)];
    const next = await run(blob, AFTER, { data, pageSize: 2 }, { limits });
    expect(next.fake!.sent.filter((c) => c.service === "I0490")).toEqual([
      { service: "I0490", start: 1, changedSince: "2027-01-06" },
    ]);
    expect(await read(blob)).toBe(7);
  });

  it("받던 세대가 14일 넘게 나아가지 못하면 버리고 처음부터 다시 받아요", async () => {
    const blob = memoryBlobStore();
    const data = { I0490: { rows: rows(recallRow, 6) } };
    const failAt = [{ service: "I0490" as const, start: 3, kind: "server_error" as const, code: "ERROR-500" }];
    await run(blob, EVENING, { data, pageSize: 2, failAt });
    const stuck = await run(blob, "2027-01-04T12:30:00.000Z", { data, pageSize: 2, failAt });
    expect(stuck.fake!.sent[0].start).toBe(3);
    const fresh = await run(blob, REFRESH, { data, pageSize: 2 });
    expect(fresh.fake!.sent[0].start).toBe(1);
    expect((await state(blob)).services.I0490.published?.recordCount).toBe(6);
  });

  it("터무니없이 큰 전체 건수는 상태에 남기지 않고 실패로 적어요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(blob, EVENING, {
      data: {},
      replaceAt: [{ service: "I0490", start: 1, code: "INFO-000", totalCount: 1e20, rows: rows(recallRow, 2) }],
    });
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "bad_response", written: 0 });
    expect((await state(blob)).services.I0490.building?.cursor.totalCount).toBeNull();
  });

  it("다른 서비스의 쓰기가 실패하면 이번 실행에서 쓴 조각을 지워요", async () => {
    const blob = memoryBlobStore();
    const broken: MemoryBlobStore = {
      ...blob,
      write: async (pathname, value, options) => {
        if (pathname.includes("/I0470/")) throw new Error("쓰기 실패");
        return blob.write(pathname, value, options);
      },
    };
    const data = { I0490: { rows: rows(recallRow, 2) }, I0470: { rows: rows(dispositionRow, 2) } };
    await expect(run(broken, EVENING, { data })).rejects.toThrow("쓰기 실패");
    expect(blob.pathnames()).toEqual([FOODSAFETY_STATE_PATH]);
  });

  it("마지막 상태 쓰기가 쓰이고도 오류로 끝나면 조각을 지우지 않아요", async () => {
    for (const lost of [new Error("응답을 잃음"), new PreconditionFailed(FOODSAFETY_STATE_PATH)]) {
      const blob = memoryBlobStore();
      let stateWrites = 0;
      const flaky: MemoryBlobStore = {
        ...blob,
        write: async (pathname, value, options) => {
          const etag = await blob.write(pathname, value, options);
          if (pathname === FOODSAFETY_STATE_PATH && (stateWrites += 1) === 2) throw lost;
          return etag;
        },
      };
      await expect(run(flaky, EVENING, { data: { I0490: { rows: rows(recallRow, 2) } } })).rejects.toBe(lost);
      expect(await read(blob)).toBe(2);
    }
  });

  it("버린 세대의 조각은 다음 실행에서 지워요", async () => {
    const blob = await published(6);
    const kept = blob.pathnames();
    await run(blob, REFRESH, { data: { I0490: { rows: rows(recallRow, 2) } }, pageSize: 2 });
    expect(blob.pathnames().length).toBeGreaterThan(kept.length);
    await run(blob, AFTER, { data: { I0490: { rows: [] } } });
    expect(blob.pathnames()).toEqual(kept);
  });

  it("여러 실행에 걸쳐 받아도 줄 수를 더해, 읽지 못한 줄이 절반을 넘으면 화면에 내지 않아요", async () => {
    const make = (bad: (n: number) => boolean) => ({
      I0490: { rows: rows((n) => recallRow(n, bad(n) ? { CRET_DTM: "날짜 아님" } : {}), 24) },
    });
    for (const [bad, ok] of [
      [(n: number) => n > 2 && n <= 16, false],
      [(n: number) => n > 2 && n <= 14, true],
    ] as const) {
      const blob = memoryBlobStore();
      const data = make(bad);
      await run(blob, EVENING, { data, pageSize: 2, maxCalls: 10 });
      const middle = (await state(blob)).services.I0490.building!;
      expect(middle).toMatchObject({ fullRows: 16, fullRecords: ok ? 4 : 2, unreadableRows: ok ? 12 : 14 });
      await run(blob, NIGHT, { data, pageSize: 2 });
      const s = (await state(blob)).services.I0490;
      if (ok) expect(s.published).toMatchObject({ fullRows: 24, fullRecords: 12, unreadableRows: 12 });
      else expect(s).toMatchObject({ published: null, lastResult: "failed", lastFailure: "bad_response" });
    }
  });

  it("줄이 많은 쪽은 첫 쪽이 아니어도 읽을 수 있는 줄이 하나도 없으면 멈춰요", async () => {
    const blob = memoryBlobStore();
    const data = { I0490: { rows: rows((n) => recallRow(n, n > 50 ? { CRET_DTM: "날짜 아님" } : {}), 200) } };
    await run(blob, EVENING, { data, pageSize: 50 });
    const s = (await state(blob)).services.I0490;
    expect(s).toMatchObject({ lastResult: "failed", lastFailure: "bad_response" });
    expect(s.building?.cursor.nextStart).toBe(51);
  });

  it("공개기한이 비어 있는 줄이 많은 쪽은 멈추지 않고, 값이 있는데 읽지 못하면 멈춰요", async () => {
    const make = (value: string) => ({
      I0470: { rows: rows((n) => dispositionRow(n, n > 50 && n <= 100 ? { PUBLIC_DT: value } : {}), 150) },
    });
    const blank = await run(memoryBlobStore(), EVENING, { data: make(""), pageSize: 50 });
    expect(blank.summary.services.I0470).toMatchObject({ result: "complete", written: 100 });
    const odd = await run(memoryBlobStore(), EVENING, { data: make("꼴이 다름"), pageSize: 50 });
    expect(odd.summary.services.I0470).toMatchObject({ result: "failed", failure: "bad_response", written: 50 });
  });

  it("느려도 나아가고 있는 받기는 14일이 지나도 버리지 않아요", async () => {
    const blob = memoryBlobStore();
    const data = { I0490: { rows: rows(recallRow, 40) } };
    // 다른 두 서비스가 한 번씩 써서 회수 정보는 실행마다 네 줄씩 나아가요.
    for (const at of [EVENING, "2026-12-30T12:30:00.000Z"]) await run(blob, at, { data, pageSize: 2, maxCalls: 4 });
    const { fake } = await run(blob, REFRESH, { data, pageSize: 2, maxCalls: 4 });
    expect(fake!.sent[0].start).toBeGreaterThan(1);
  });

  it("앞에서 안 전체 건수는 건수 없는 쪽을 지나도 잊지 않아요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(blob, EVENING, {
      data: { I0490: { rows: rows(recallRow, 10) } },
      pageSize: 2,
      replaceAt: [
        { service: "I0490", start: 3, code: "INFO-000", totalCount: null, rows: [recallRow(3), recallRow(4)] },
        { service: "I0490", start: 5, code: "INFO-000", totalCount: null, rows: [recallRow(5)] },
      ],
    });
    expect(summary.services.I0490).toMatchObject({ result: "failed", failure: "bad_response", written: 4 });
  });

  it("바뀐 줄의 공개기한이 끝났으면 앞 조각의 옛 기록도 보여 주지 않아요", async () => {
    const blob = memoryBlobStore();
    const all = rows(dispositionRow, 2);
    await run(blob, EVENING, { data: { I0470: { rows: all } } });
    await run(blob, NIGHT, { data: { I0470: { rows: all, changes: [dispositionRow(1, { PUBLIC_DT: "20261201" })] } } });
    const set = await readFoodSafetyRecords(blob, "I0470", { today: "2026-12-23" });
    expect(set?.records.map((r) => r.recordId)).toEqual(["700002"]);
  });

  it("조각 파일이 하나라도 없으면 일부만 돌려주지 않고 오류를 던져요", async () => {
    const blob = await published(2);
    await blob.remove!(blob.pathnames().filter((p) => p.includes("/I0490/")));
    await expect(read(blob)).rejects.toThrow("조각 파일이 없어요");
  });
});

describe("읽기와 상태 경로", () => {
  it("행정처분결과는 공개기한이 지난 기록을 읽을 때도 빼요", async () => {
    const blob = memoryBlobStore();
    const data = {
      I0470: {
        rows: [dispositionRow(1, { PUBLIC_DT: "20261231" }), dispositionRow(2, { PUBLIC_DT: "20270301" })],
      },
    };
    await run(blob, EVENING, { data });
    expect((await readFoodSafetyRecords(blob, "I0470", { today: "2026-12-31" }))?.records).toHaveLength(2);
    const later = await readFoodSafetyRecords(blob, "I0470", { today: "2027-01-01" });
    expect(later?.records.map((r) => r.recordId)).toEqual(["700002"]);
  });

  it("받을 때 이미 공개기한이 지난 기록은 저장하지 않아요", async () => {
    const blob = memoryBlobStore();
    const { summary } = await run(blob, EVENING, {
      data: { I0470: { rows: [dispositionRow(1, { PUBLIC_DT: "20261201" }), dispositionRow(2)] } },
    });
    expect(summary.services.I0470).toMatchObject({ written: 1, skipped: { public_period_ended: 1 } });
  });

  it("칸 이름 맞춤 검사를 수집 결과와 상태에 싣고, 키·응답 원문·개인 정보 칸은 싣지 않아요", async () => {
    const blob = memoryBlobStore();
    const odd = rows(recallRow, 2).map(({ PRDTNM, ...rest }) => ({ ...rest, PRDT_NM: PRDTNM }));
    const { summary } = await run(blob, EVENING, { data: { I0490: { rows: odd } } });
    expect(summary.services.I0490?.fieldCheck?.neverSeen).toEqual(["PRDTNM"]);
    const status = toFoodSafetyStatus(await state(blob));
    expect(status?.services.I0490.fieldCheck?.neverSeen).toEqual(["PRDTNM"]);
    const text = JSON.stringify({ summary, status, state: await state(blob) });
    for (const leaked of ["지어낸로", "000-0000-0000", "fs-test", "정상처리"]) expect(text).not.toContain(leaked);
  });

  it("상태 경로 값은 서비스 셋을 모두 담아요", async () => {
    const blob = memoryBlobStore();
    await run(blob, EVENING, { data: { I0490: { rows: rows(recallRow, 30) } }, pageSize: 2, maxCalls: 2 });
    const status = toFoodSafetyStatus(await state(blob));
    expect(Object.keys(status!.services).sort()).toEqual(["I0030", "I0470", "I0490"]);
    expect(status!.services.I0490).toMatchObject({ phase: "full", nextStart: 5, totalCount: 30, recordCount: 0 });
    expect(status!.lastRunAt).toBe(EVENING);
    expect(toFoodSafetyStatus(null)).toBeNull();
  });

  it("기본 한도: 첫 바퀴 6쪽, 200초, 실행 표시 6분, 14일, 500MB, 1,000줄", () => {
    expect(FOODSAFETY_COLLECT_LIMITS).toEqual({
      firstRoundPages: 6,
      runBudgetMs: 200_000,
      leaseMs: 360_000,
      refreshAfterDays: 14,
      maxStoredBytes: 500 * 1024 * 1024,
      suspiciousChanges: 1_000,
      pageSize: 1_000,
    });
  });
});
