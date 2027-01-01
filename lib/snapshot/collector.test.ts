import { describe, expect, it, vi } from "vitest";
import {
  asWeekStart,
  type GenRankCallOptions as CallOptions,
  type GenRankFailureKind,
  type GenRankResponseMeta,
  type GenRankResult,
  type SnapshotParams,
  type WeekStart,
} from "@/lib/contracts";
import { runCollector, type GenRankCallers } from "./collector";
import { COLLECTOR_STATE_PATH, GENRANK_SOURCE } from "./keys";
import type { JsonBlobStore } from "./blob-store";
import { memoryBlobStore, type MemoryBlobStore } from "./memory-store";
import {
  COLLECT_LIMITS,
  MEASUREMENT_STATUS_ITEM,
  type CollectItem,
  type CollectLimits,
  type CollectPlan,
} from "./plan";
import { readCollectorState } from "./state";
import { createSnapshotStore } from "./store";

/** 가짜 응답이 받은 시각. 시각이 다른 두 실행을 견줄 때 바꿔요. */
const DEFAULT_RECEIVED_AT = "2026-12-21T01:00:00.000Z";
let receivedAt = DEFAULT_RECEIVED_AT;

// 가짜 접근 함수 결과. 약속 파일의 세 갈래 모양을 따르되, 갈래를 가리키는 필드가
// 두 가지 이름(status, notModified) 가운데 무엇이어도 읽히는지 함께 보려고 둘 다 실어요.
const meta = (httpStatus: number | null, remaining: GenRankResponseMeta["remaining"] = null): GenRankResponseMeta => ({
  httpStatus,
  remaining,
  receivedAt,
});

function fresh(
  data: unknown,
  week: string,
  remaining: GenRankResponseMeta["remaining"] = null,
  validators: { etag: string | null; lastModified: string | null } = { etag: null, lastModified: null },
) {
  return {
    ok: true,
    status: "fresh",
    data,
    weekStart: asWeekStart(week),
    validators,
    meta: meta(200, remaining),
  } as unknown as GenRankResult<unknown>;
}

function notModified(week: string) {
  return {
    ok: true,
    status: "not_modified",
    weekStart: asWeekStart(week),
    meta: meta(304),
  } as unknown as GenRankResult<unknown>;
}

function failed(kind: GenRankFailureKind, extra: { retryAfterSeconds?: number; movedToId?: string; http?: number } = {}) {
  return {
    ok: false,
    status: "failed",
    kind,
    retryAfterSeconds: extra.retryAfterSeconds ?? null,
    movedToId: extra.movedToId ?? null,
    meta: meta(extra.http ?? 500),
  } as unknown as GenRankResult<unknown>;
}

const WEEK = "2026-12-20";
const LIMITS: CollectLimits = { ...COLLECT_LIMITS, minIntervalMs: 1000, runBudgetMs: 60_000 };

const items: readonly CollectItem[] = [
  { endpoint: "categoryRanking", params: { category: "a" }, weekParam: "week", source: { kind: "category", param: "category" } },
  { endpoint: "categoryRanking", params: { category: "b" }, weekParam: "week", source: { kind: "category", param: "category" } },
  { endpoint: "entityDetail", params: { id: "e1" }, idParam: "id", weekParam: "asOfWeek", source: { kind: "entity", bodySlug: true } },
];

const PATHS: Record<string, string> = { measurementStatus: "/runs", categoryRanking: "/ranking", entityDetail: "/entity" };

/** 시험용 계획. 경로마다 고정된 주소를 열쇠로 쓰고, data를 그대로 본문으로 써요. */
function plan(finished: WeekStart | null, list: readonly CollectItem[] = items): CollectPlan {
  return {
    status: MEASUREMENT_STATUS_ITEM,
    items: list,
    finishedWeek: () => finished,
    keyFor: (item, params) => (params.invalid ? null : { path: PATHS[item.endpoint], params }),
    unwrap: (data) => ({ body: data, methodologyVersion: null, staleSince: null }),
    sourceUrlFor: (item, params, body) => {
      if (!item.source) return null;
      const value = "param" in item.source ? params[item.source.param] : (body as { slug?: string }).slug;
      return `https://example.test/${item.source.kind}/${String(value)}`;
    },
  };
}

/** 시계를 손으로 움직이는 가짜. sleep은 시계를 그만큼 앞으로 보내요. */
function fakeClock(start = "2026-12-21T01:00:00.000Z") {
  let t = Date.parse(start);
  return {
    now: () => new Date(t),
    sleep: vi.fn(async (ms: number) => {
      t += ms;
    }),
    advance: (ms: number) => {
      t += ms;
    },
  };
}

type Responder = (params: SnapshotParams, options?: CallOptions) => GenRankResult<unknown>;

function callers(map: { status?: Responder; ranking?: Responder; entity?: Responder }) {
  const calls: Array<{ endpoint: string; params: SnapshotParams; options?: CallOptions }> = [];
  const wrap = (endpoint: string, fn?: Responder) =>
    fn
      ? async (params: SnapshotParams, options?: CallOptions) => {
          calls.push({ endpoint, params, options });
          return fn(params, options);
        }
      : undefined;
  const result: GenRankCallers = {
    measurementStatus: wrap("measurementStatus", map.status),
    categoryRanking: wrap("categoryRanking", map.ranking),
    entityDetail: wrap("entityDetail", map.entity),
  };
  return { callers: result, calls };
}

async function state(blob: MemoryBlobStore) {
  return (await readCollectorState(blob))?.value;
}

const statusOk: Responder = () => fresh({ week: WEEK, state: "done" }, WEEK);
const rankingIn = (week: string): Responder => (p) => fresh({ category: p.category, week }, week);
const rankingOk = rankingIn(WEEK);
const entityOk: Responder = (p) => fresh({ id: p.id }, WEEK);

describe("수집기: 연결과 측정 상태", () => {
  it("접근 함수가 이어지기 전에는 아무것도 부르거나 쓰지 않아요", async () => {
    const blob = memoryBlobStore();
    const summary = await runCollector({ blob, plan: plan(null), callers: {}, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("not_connected");
    expect(summary.calls).toBe(0);
    expect(blob.writeCount()).toBe(0);
  });

  it("측정 상태 한 경로만 받아 저장하고, 마지막 응답 코드와 남은 한도를 남겨요", async () => {
    const blob = memoryBlobStore();
    const remaining = { perMinute: 29, perDay: 999, perMonth: 9999 };
    const { callers: c, calls } = callers({ status: () => fresh({ state: "done" }, WEEK, remaining) });
    const summary = await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });

    expect(summary.outcome).toBe("done");
    expect(calls).toHaveLength(1);
    const s = await state(blob);
    expect(s?.last).toMatchObject({ httpStatus: 200, remaining, endpoint: "measurementStatus" });
    expect(s?.latestWeek).toBe(WEEK);
    expect(s?.lease).toBeNull();
    const pair = await createSnapshotStore(blob).readLatestPair({
      source: GENRANK_SOURCE,
      path: "/runs",
      params: {},
    });
    expect(pair.current?.body).toEqual({ state: "done" });
  });

  it("같은 주에 같은 본문을 다시 받으면 저장본을 다시 쓰지 않아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: statusOk });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    const before = blob.writeCount();
    const second = await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    expect(second.written).toBe(0);
    // 상태 파일만 두 번(실행 중 표시, 끝) 썼어요.
    expect(blob.writeCount() - before).toBe(2);
  });

  it("측정이 끝나지 않은 주는 다른 경로를 받지 않아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk, entity: entityOk });
    const summary = await runCollector({ blob, plan: plan(null), callers: c, limits: LIMITS, ...fakeClock() });
    expect(calls.map((x) => x.endpoint)).toEqual(["measurementStatus"]);
    expect(summary.progress).toBeNull();
  });
});

describe("수집기: 이어받기", () => {
  it("한 실행 한도에 닿으면 멈추고, 다음 실행이 남은 경로부터 받아요", async () => {
    const blob = memoryBlobStore();
    const limits = { ...LIMITS, perRun: 3 }; // 측정 상태 1 + 경로 2
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk, entity: entityOk });

    const first = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...fakeClock() });
    expect(first.outcome).toBe("partial");
    expect(first.progress).toEqual({ weekStart: WEEK, done: 2, total: 3 });

    const second = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...fakeClock() });
    expect(second.outcome).toBe("done");
    expect(second.progress).toEqual({ weekStart: WEEK, done: 3, total: 3 });
    expect(calls.map((x) => x.endpoint)).toEqual([
      "measurementStatus",
      "categoryRanking",
      "categoryRanking",
      "measurementStatus",
      "entityDetail",
    ]);
    expect((await state(blob))?.progress?.complete).toBe(true);

    // 세 번째 실행: 다 받은 주라 측정 상태만 봐요.
    await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...fakeClock() });
    expect(calls).toHaveLength(6);
  });

  it("새 주의 측정이 끝나면 진행을 처음부터 다시 세요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: statusOk, ranking: rankingOk, entity: entityOk });
    await runCollector({ blob, plan: plan(asWeekStart("2026-12-13")), callers: c, limits: LIMITS, ...fakeClock() });
    const next = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    expect(next.progress).toEqual({ weekStart: WEEK, done: 3, total: 3 });
  });

  it("호출 사이 간격을 지켜요", async () => {
    const blob = memoryBlobStore();
    const clock = fakeClock();
    const { callers: c } = callers({ status: statusOk, ranking: rankingOk, entity: entityOk });
    await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...clock });
    expect(clock.sleep).toHaveBeenCalledTimes(3);
    for (const [ms] of clock.sleep.mock.calls) expect(ms).toBe(LIMITS.minIntervalMs);
  });

  it("실행 시간 예산을 넘기면 새 호출을 시작하지 않아요", async () => {
    const blob = memoryBlobStore();
    const limits = { ...LIMITS, minIntervalMs: 25_000, runBudgetMs: 60_000 };
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk, entity: entityOk });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...fakeClock() });
    expect(summary.outcome).toBe("partial");
    // 0초, 25초, 50초에 부르고, 다음 호출은 75초째라 예산(60초) 밖이에요.
    expect(calls).toHaveLength(3);
  });
});

describe("수집기: 실패했을 때", () => {
  it("실패하면 멈추고, 이미 있는 저장본과 받은 진행은 남겨요", async () => {
    const blob = memoryBlobStore();
    const ok = callers({ status: statusOk, ranking: rankingIn("2026-12-13"), entity: entityOk });
    await runCollector({ blob, plan: plan(asWeekStart("2026-12-13")), callers: ok.callers, limits: LIMITS, ...fakeClock() });

    const broken = callers({
      status: statusOk,
      ranking: (p) => (p.category === "a" ? rankingOk(p) : failed("unavailable", { http: 503 })),
      entity: entityOk,
    });
    const summary = await runCollector({
      blob,
      plan: plan(asWeekStart(WEEK)),
      callers: broken.callers,
      limits: LIMITS,
      ...fakeClock(),
    });
    expect(summary.outcome).toBe("stopped");
    expect(summary.progress).toEqual({ weekStart: WEEK, done: 1, total: 3 });
    expect((await state(blob))?.last?.httpStatus).toBe(503);

    // 지난주 저장본은 그대로 있어서 화면은 그 주를 보여 줄 수 있어요.
    const store = createSnapshotStore(blob);
    const b = await store.readLatestPair({ source: GENRANK_SOURCE, path: "/ranking", params: { category: "b" } });
    expect(b.current?.weekStart).toBe("2026-12-13");
    const a = await store.readLatestPair({ source: GENRANK_SOURCE, path: "/ranking", params: { category: "a" } });
    expect(a.current?.weekStart).toBe(WEEK);
    expect(a.previous?.weekStart).toBe("2026-12-13");
  });

  it("측정 상태부터 실패하면 아무것도 쓰지 않고 상태만 남겨요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: () => failed("unauthorized", { http: 401 }) });
    const summary = await runCollector({ blob, plan: plan(null), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("stopped");
    expect(blob.pathnames()).toEqual([COLLECTOR_STATE_PATH]);
    expect((await state(blob))?.last).toMatchObject({ httpStatus: 401, result: "unauthorized" });
  });

  it("429를 받으면 알려 준 시간만큼 쉬고, 그 사이 실행은 부르지 않아요", async () => {
    const blob = memoryBlobStore();
    const clock = fakeClock();
    const { callers: c, calls } = callers({ status: () => failed("rate_limited", { retryAfterSeconds: 120, http: 429 }) });
    const first = await runCollector({ blob, plan: plan(null), callers: c, limits: LIMITS, ...clock });
    expect(first.outcome).toBe("paused");
    expect((await state(blob))?.pausedUntil).toBe("2026-12-21T01:02:00.000Z");

    clock.advance(60_000);
    const second = await runCollector({ blob, plan: plan(null), callers: c, limits: LIMITS, ...clock });
    expect(second.outcome).toBe("paused");
    expect(calls).toHaveLength(1);
  });

  it("하루 한도 429는 알려 준 시간이 없으면 다음 한국 자정까지 쉬어요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: () => failed("quota", { http: 429 }) });
    await runCollector({ blob, plan: plan(null), callers: c, limits: LIMITS, ...fakeClock() });
    expect((await state(blob))?.pausedUntil).toBe("2026-12-21T15:00:00.000Z");
  });

  it("측정이 끝나지 않았다는 응답을 받은 경로는 받은 것으로 치지 않아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: statusOk, ranking: () => failed("week_not_measured", { http: 409 }) });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("stopped");
    expect(summary.progress?.done).toBe(0);
  });

  it("없는 경로(404)는 건너뛰고 다음 경로를 받아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({
      status: statusOk,
      ranking: (p) => (p.category === "a" ? failed("not_found", { http: 404 }) : rankingOk(p)),
      entity: entityOk,
    });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("done");
    expect(summary.progress).toEqual({ weekStart: WEEK, done: 3, total: 3 });
  });

  it("합쳐진 개체(301)는 새 ID를 남기고 새 ID로 다시 받아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c, calls } = callers({
      status: statusOk,
      ranking: rankingOk,
      entity: (p) => (p.id === "e1" ? failed("moved", { movedToId: "e9", http: 301 }) : entityOk(p)),
    });
    await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    expect(calls.filter((x) => x.endpoint === "entityDetail").map((x) => x.params.id)).toEqual(["e1", "e9"]);
    expect((await state(blob))?.moved).toEqual({ e1: "e9" });
    const saved = await createSnapshotStore(blob).read(
      { source: GENRANK_SOURCE, path: "/entity", params: { id: "e9" } },
      asWeekStart(WEEK),
    );
    expect(saved?.body).toEqual({ id: "e9" });
  });

  it("304면 저장본을 그대로 두고 확인 시각만 새로 적어요", async () => {
    const blob = memoryBlobStore();
    let modified = true;
    const { callers: c } = callers({ status: () => (modified ? statusOk({}) : notModified(WEEK)) });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    const snapshotFiles = blob.pathnames().filter((p) => p.startsWith("snapshots/"));
    modified = false;
    const summary = await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.written).toBe(0);
    expect(blob.pathnames().filter((p) => p.startsWith("snapshots/"))).toEqual(snapshotFiles);
    const s = await state(blob);
    expect(s?.last).toMatchObject({ httpStatus: 304, result: "not_modified" });
    expect(Object.values(s?.checkedAt ?? {})).toEqual(["2026-12-21T01:00:00.000Z"]);
  });
});

describe("수집기: 호출 예산과 겹친 실행", () => {
  it("하루 예산을 다 쓰면 멈추고, 한국 날짜가 바뀌면 다시 세요", async () => {
    const blob = memoryBlobStore();
    const clock = fakeClock();
    const limits = { ...LIMITS, perDay: 2 };
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk, entity: entityOk });
    const first = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...clock });
    expect(first.outcome).toBe("budget_exhausted");
    expect(calls).toHaveLength(2);

    const sameDay = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...clock });
    expect(sameDay.outcome).toBe("budget_exhausted");
    expect(calls).toHaveLength(2);

    clock.advance(24 * 60 * 60_000);
    await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...clock });
    expect(calls).toHaveLength(4);
  });

  it("주 예산은 측정 주 안에서 세요", async () => {
    const blob = memoryBlobStore();
    const limits = { ...LIMITS, perWeek: 3 };
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk, entity: entityOk });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits, ...fakeClock() });
    expect(summary.outcome).toBe("budget_exhausted");
    expect(calls).toHaveLength(3);
    expect((await state(blob))?.budget).toMatchObject({ week: WEEK, weekCalls: 3 });
  });

  it("API가 알려 준 하루 남은 호출이 0이면 더 부르지 않아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c, calls } = callers({
      status: () => fresh({}, WEEK, { perMinute: 5, perDay: 0, perMonth: 500 }),
      ranking: rankingOk,
    });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("budget_exhausted");
    expect(calls).toHaveLength(1);
  });

  it("다른 실행이 돌고 있으면 아무것도 부르지 않아요", async () => {
    const blob = memoryBlobStore();
    const clock = fakeClock();
    const { callers: c, calls } = callers({ status: statusOk });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...clock });
    const stored = await readCollectorState(blob);
    await blob.write(
      COLLECTOR_STATE_PATH,
      { ...stored!.value, lease: { runId: "other", until: "2026-12-21T01:05:00.000Z" } },
      { ifMatch: stored!.etag },
    );
    const summary = await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...clock });
    expect(summary.outcome).toBe("busy");
    expect(calls).toHaveLength(1);

    // 실행 중 표시가 낡으면(중간에 죽은 실행) 다시 돌아요.
    clock.advance(10 * 60_000);
    const later = await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...clock });
    expect(later.outcome).toBe("done");
  });

  it("상태 파일 모양이 틀리면 호출 수를 0으로 되돌리지 않고 멈춰요", async () => {
    const blob = memoryBlobStore();
    await blob.write(COLLECTOR_STATE_PATH, { version: 1, nonsense: true });
    const { callers: c, calls } = callers({ status: statusOk });
    await expect(runCollector({ blob, plan: plan(null), callers: c, limits: LIMITS, ...fakeClock() })).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe("수집기: 조건부 요청", () => {
  const tag = { etag: '"v1"', lastModified: "Sun, 20 Dec 2026 00:00:00 GMT" };

  it("지난 응답의 조건부 요청 값을 저장본에 담고, 다음 호출에 실어 보내요", async () => {
    const blob = memoryBlobStore();
    const { callers: c, calls } = callers({
      status: (_p, options) => (options?.conditional ? notModified(WEEK) : fresh({ s: 1 }, WEEK, null, tag)),
    });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    const saved = await createSnapshotStore(blob).read(
      { source: GENRANK_SOURCE, path: "/runs", params: {} },
      asWeekStart(WEEK),
    );
    expect((saved as unknown as { validators: unknown }).validators).toEqual(tag);

    const second = await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    expect(calls[0].options).toBeUndefined();
    expect(calls[1].options).toEqual({ conditional: { ...tag, weekStart: WEEK } });
    expect(second.written).toBe(0);
  });

  it("새 측정 주의 경로에는 지난주 응답의 값을 싣지 않아요", async () => {
    const blob = memoryBlobStore();
    let week = "2026-12-13";
    const { callers: c, calls } = callers({
      status: statusOk,
      ranking: (p) => fresh({ category: p.category, week }, week, null, tag),
    });
    const one: readonly CollectItem[] = [items[0]];
    const planFor = (w: string): CollectPlan => plan(asWeekStart(w), one);
    await runCollector({ blob, plan: planFor(week), callers: c, limits: LIMITS, ...fakeClock() });
    week = WEEK;
    await runCollector({ blob, plan: planFor(week), callers: c, limits: LIMITS, ...fakeClock() });
    const rankingCalls = calls.filter((x) => x.endpoint === "categoryRanking");
    expect(rankingCalls).toHaveLength(2);
    expect(rankingCalls[1].options).toBeUndefined();
    const pair = await createSnapshotStore(blob).readLatestPair({
      source: GENRANK_SOURCE,
      path: "/ranking",
      params: { category: "a" },
    });
    expect([pair.current?.weekStart, pair.previous?.weekStart]).toEqual([WEEK, "2026-12-13"]);
  });
});

describe("수집기: 상태 파일을 지키는 장치", () => {
  it("첫 실행이 겹치면 상태 파일을 늦게 만들려는 쪽은 아무것도 부르지 않고 물러나요", async () => {
    const blob = memoryBlobStore();
    // 이 실행이 상태를 읽은 뒤, 첫 호출 전에 다른 실행이 상태 파일을 먼저 만든 상황.
    const racing: JsonBlobStore = {
      read: async (pathname, options) => {
        const value = await blob.read(pathname, options);
        if (pathname === COLLECTOR_STATE_PATH && value === null) {
          await blob.write(pathname, { marker: "other run" });
        }
        return value as never;
      },
      write: (pathname, value, options) => blob.write(pathname, value, options),
    };
    const { callers: c, calls } = callers({ status: statusOk });
    const summary = await runCollector({ blob: racing, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("busy");
    expect(calls).toHaveLength(0);
    expect((await blob.read(COLLECTOR_STATE_PATH))?.value).toEqual({ marker: "other run" });
  });

  it("실행 중에 다른 실행이 상태 파일을 고치면 덮어쓰지 않고 멈춰요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: statusOk });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });

    const sneaky = callers({
      status: () => {
        // 호출이 도는 사이 다른 실행이 상태 파일을 고쳐요(조건부 쓰기가 막아야 함).
        void readCollectorState(blob).then((stored) =>
          blob.write(COLLECTOR_STATE_PATH, { ...stored!.value, updatedAt: "other" }, { ifMatch: stored!.etag }),
        );
        return statusOk({});
      },
      ranking: rankingOk,
      entity: entityOk,
    });
    const limits = { ...LIMITS, persistEvery: 1 };
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: sneaky.callers, limits, ...fakeClock() });
    expect(summary.outcome).toBe("busy");
    expect((await state(blob))?.updatedAt).toBe("other");
  });

  it("함수가 중간에 강제로 끝나도 호출 수를 모자라게 세지 않아요", async () => {
    const blob = memoryBlobStore();
    let writesAllowed = true;
    const killable: JsonBlobStore = {
      read: (pathname, options) => blob.read(pathname, options),
      write: async (pathname, value, options) => {
        if (!writesAllowed) throw new Error("function killed");
        return blob.write(pathname, value, options);
      },
    };
    let n = 0;
    const { callers: c, calls } = callers({
      status: statusOk,
      ranking: (p) => {
        n += 1;
        if (n === 2) writesAllowed = false; // 두 번째 경로를 부르는 중에 강제 종료
        return rankingOk(p);
      },
      entity: entityOk,
    });
    await expect(
      runCollector({ blob: killable, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() }),
    ).rejects.toThrow();
    const saved = await state(blob);
    expect(calls.length).toBe(3);
    expect(saved?.budget.dayCalls).toBeGreaterThanOrEqual(calls.length);
    expect(saved?.budget.weekCalls).toBeGreaterThanOrEqual(calls.length);
  });

  it("정상으로 끝나면 미리 잡았다 쓰지 않은 예산을 돌려놔요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: statusOk });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    expect((await state(blob))?.budget).toMatchObject({ dayCalls: 1, weekCalls: 1 });
  });

  it("마지막 호출이 실패해도 마지막으로 성공한 시각은 남아요", async () => {
    const blob = memoryBlobStore();
    let ok = true;
    const { callers: c } = callers({ status: () => (ok ? statusOk({}) : failed("unavailable", { http: 503 })) });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    ok = false;
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    const s = await state(blob);
    expect(s?.last?.httpStatus).toBe(503);
    expect(s?.lastSuccessAt).toBe("2026-12-21T01:00:00.000Z");
  });

  it("합쳐진 개체의 ID 대응을 화면이 읽는 저장본 쪽에도 남겨요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({
      status: statusOk,
      ranking: rankingOk,
      entity: (p) => (p.id === "e1" ? failed("moved", { movedToId: "e9", http: 301 }) : entityOk(p)),
    });
    await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    expect(await createSnapshotStore(blob).readMovedIds(GENRANK_SOURCE)).toEqual({ e1: "e9" });
  });

  it("304가 다른 주를 말해도 저장본, 측정 주, 조건부 요청 값을 바꾸지 않아요", async () => {
    const blob = memoryBlobStore();
    const tag = { etag: '"v1"', lastModified: null };
    let first = true;
    const { callers: c } = callers({
      status: () => (first ? fresh({ s: "A" }, "2026-12-13", null, tag) : notModified(WEEK)),
    });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    const filesBefore = blob.pathnames();
    const stateBefore = await state(blob);
    first = false;
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    const after = await state(blob);
    expect(blob.pathnames()).toEqual(filesBefore);
    expect(after?.latestWeek).toBe("2026-12-13");
    expect(after?.validators).toEqual(stateBefore?.validators);
    expect(after?.bodies).toEqual(stateBefore?.bodies);
    const saved = await createSnapshotStore(blob).read(
      { source: GENRANK_SOURCE, path: "/runs", params: {} },
      asWeekStart("2026-12-13"),
    );
    expect(saved?.body).toEqual({ s: "A" });
  });

  it("다시 불러도 결과가 같은 실패는 건너뛰고 다음 경로를 받아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({
      status: statusOk,
      ranking: (p) => (p.category === "a" ? failed("bad_request" as never, { http: 400 }) : rankingOk(p)),
      entity: entityOk,
    });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("done");
    expect(summary.progress?.done).toBe(3);
  });
});

describe("수집기: 1번 접근 함수와 잇는 규칙", () => {
  const one = (item: CollectItem): readonly CollectItem[] => [item];

  it("끝난 측정 주를 매개변수로 넘기고, 저장본 열쇠에는 측정 주를 넣지 않아요", async () => {
    const blob = memoryBlobStore();
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk });
    await runCollector({ blob, plan: plan(asWeekStart(WEEK), one(items[0])), callers: c, limits: LIMITS, ...fakeClock() });
    expect(calls[1].params).toEqual({ category: "a", week: WEEK });
    const saved = await createSnapshotStore(blob).read(
      { source: GENRANK_SOURCE, path: "/ranking", params: { category: "a" } },
      asWeekStart(WEEK),
    );
    expect(saved?.params).toEqual({ category: "a" });
  });

  it("조건부 요청 값을 실을 때는 그 저장본의 측정 주(conditional.weekStart)를 함께 넘겨요", async () => {
    const blob = memoryBlobStore();
    const tag = { etag: '"s1"', lastModified: null };
    const { callers: c, calls } = callers({ status: () => fresh({ s: 1 }, WEEK, null, tag) });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    expect(calls[0].params).toEqual({});
    expect(calls[1].params).toEqual({});
    expect(calls[1].options).toEqual({ conditional: { ...tag, weekStart: WEEK } });
  });

  it("원본 페이지 주소를 만들어 저장본에 담아요(매개변수의 키, 본문의 슬러그)", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({
      status: statusOk,
      ranking: rankingOk,
      entity: (p) => fresh({ id: p.id, slug: "brand-one" }, WEEK),
    });
    await runCollector({ blob, plan: plan(asWeekStart(WEEK)), callers: c, limits: LIMITS, ...fakeClock() });
    const store = createSnapshotStore(blob);
    const ranking = (await store.read(
      { source: GENRANK_SOURCE, path: "/ranking", params: { category: "a" } },
      asWeekStart(WEEK),
    )) as { sourceUrl?: string } | null;
    const entity = (await store.read(
      { source: GENRANK_SOURCE, path: "/entity", params: { id: "e1" } },
      asWeekStart(WEEK),
    )) as { sourceUrl?: string } | null;
    expect(ranking?.sourceUrl).toBe("https://example.test/category/a");
    expect(entity?.sourceUrl).toBe("https://example.test/entity/brand-one");
  });

  it("원본 주소를 만들 수 없어도 저장본은 남겨요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: statusOk, ranking: rankingOk });
    const broken: CollectPlan = {
      ...plan(asWeekStart(WEEK), one(items[0])),
      sourceUrlFor: () => {
        throw new Error("bad slug");
      },
    };
    const summary = await runCollector({ blob, plan: broken, callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.written).toBe(2);
  });

  it("순위 밖 개체(측정 안 끝난 주 응답)는 실패로 세지 않고 그 주에 순위 밖으로 남겨요", async () => {
    const blob = memoryBlobStore();
    const absentItem: CollectItem = { ...items[2], absentWhenNotMeasured: true };
    const { callers: c } = callers({
      status: statusOk,
      ranking: rankingOk,
      entity: () => failed("week_not_measured", { http: 200 }),
    });
    const summary = await runCollector({
      blob,
      plan: plan(asWeekStart(WEEK), [items[0], absentItem]),
      callers: c,
      limits: LIMITS,
      ...fakeClock(),
    });
    expect(summary.outcome).toBe("done");
    expect(summary.absent).toBe(1);
    expect(summary.progress).toEqual({ weekStart: WEEK, done: 2, total: 2 });
    const store = createSnapshotStore(blob);
    const key = { source: GENRANK_SOURCE, path: "/entity", params: { id: "e1" } };
    expect(await store.isAbsent(key, asWeekStart(WEEK))).toBe(true);
    expect(await store.isAbsent(key, asWeekStart("2026-12-13"))).toBe(false);
  });

  it("그 표시가 없는 경로의 측정 안 끝난 주 응답은 그대로 멈춰요", async () => {
    const blob = memoryBlobStore();
    const { callers: c } = callers({ status: statusOk, entity: () => failed("week_not_measured", { http: 200 }) });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK), one(items[2])), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("stopped");
    expect(summary.absent).toBe(0);
  });

  it("넘긴 측정 주가 낡았다는 응답이면 측정 상태를 다시 읽고 새 주로 이어 받아요", async () => {
    const blob = memoryBlobStore();
    let finished = "2026-12-13";
    const statusPlan = (list: readonly CollectItem[]): CollectPlan => ({
      ...plan(null, list),
      finishedWeek: (body) => asWeekStart((body as { finished: string }).finished),
    });
    const { callers: c, calls } = callers({
      status: () => fresh({ finished }, WEEK),
      entity: (p) => {
        // 첫 부름 사이에 새 주 측정이 끝났어요.
        if (p.asOfWeek === "2026-12-13") {
          finished = WEEK;
          return failed("unavailable", { http: 200 });
        }
        return fresh({ id: p.id, slug: "s" }, String(p.asOfWeek));
      },
    });
    const summary = await runCollector({ blob, plan: statusPlan(one(items[2])), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("done");
    expect(calls.map((x) => x.endpoint)).toEqual(["measurementStatus", "entityDetail", "measurementStatus", "entityDetail"]);
    expect(calls[3].params.asOfWeek).toBe(WEEK);
    expect(summary.progress).toEqual({ weekStart: WEEK, done: 1, total: 1 });
  });

  it("측정 상태를 다시 읽어도 주가 그대로면 멈춰요", async () => {
    const blob = memoryBlobStore();
    const statusPlan: CollectPlan = {
      ...plan(null, one(items[2])),
      finishedWeek: () => asWeekStart(WEEK),
    };
    const { callers: c, calls } = callers({ status: statusOk, entity: () => failed("unavailable", { http: 200 }) });
    const summary = await runCollector({ blob, plan: statusPlan, callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("stopped");
    expect(calls.map((x) => x.endpoint)).toEqual(["measurementStatus", "entityDetail", "measurementStatus"]);
  });

  it("연결 실패(응답 없음)의 unavailable은 측정 상태를 다시 읽지 않고 멈춰요", async () => {
    const blob = memoryBlobStore();
    const { callers: c, calls } = callers({ status: statusOk, entity: () => failed("unavailable", { http: null as never }) });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK), one(items[2])), callers: c, limits: LIMITS, ...fakeClock() });
    expect(summary.outcome).toBe("stopped");
    expect(calls).toHaveLength(2);
  });

  it("저장본 열쇠를 만들 수 없는 경로는 부르지 않고 건너뛰어요", async () => {
    const blob = memoryBlobStore();
    const bad: CollectItem = { endpoint: "categoryRanking", params: { invalid: true } };
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk });
    const summary = await runCollector({ blob, plan: plan(asWeekStart(WEEK), [bad, items[0]]), callers: c, limits: LIMITS, ...fakeClock() });
    expect(calls.map((x) => x.endpoint)).toEqual(["measurementStatus", "categoryRanking"]);
    expect(summary.progress).toEqual({ weekStart: WEEK, done: 2, total: 2 });
  });

  it("실패한 호출은 마지막 성공 시각을 바꾸지 않아요(두 실행의 응답 시각이 달라요)", async () => {
    const blob = memoryBlobStore();
    let ok = true;
    const { callers: c } = callers({ status: () => (ok ? statusOk({}) : failed("unavailable", { http: 503 })) });
    try {
      receivedAt = "2026-12-21T01:00:00.000Z";
      await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
      ok = false;
      receivedAt = "2026-12-21T07:00:00.000Z";
      await runCollector({ blob, plan: plan(null, []), callers: c, limits: LIMITS, ...fakeClock() });
    } finally {
      receivedAt = DEFAULT_RECEIVED_AT;
    }
    const s = await state(blob);
    expect(s?.last).toMatchObject({ at: "2026-12-21T07:00:00.000Z", httpStatus: 503 });
    expect(s?.lastSuccessAt).toBe("2026-12-21T01:00:00.000Z");
  });
});

describe("수집기: 순위 밖 기록과 상태 저장", () => {
  it("순위 밖 기록이 실패해도 상태 파일은 남기고, 그 항목은 다음 실행이 다시 확인해요", async () => {
    const blob = memoryBlobStore();
    const failingAbsent: JsonBlobStore = {
      read: (pathname, options) => blob.read(pathname, options),
      write: async (pathname, value, options) => {
        if (pathname.endsWith("/absent.json")) throw new Error("absent write failed");
        return blob.write(pathname, value, options);
      },
    };
    const absentItem: CollectItem = { ...items[2], absentWhenNotMeasured: true };
    const { callers: c, calls } = callers({
      status: statusOk,
      ranking: rankingOk,
      entity: () => failed("week_not_measured", { http: 200 }),
    });
    const list = [items[0], absentItem];
    await expect(
      runCollector({ blob: failingAbsent, plan: plan(asWeekStart(WEEK), list), callers: c, limits: LIMITS, ...fakeClock() }),
    ).rejects.toThrow("absent write failed");

    const s = await state(blob);
    expect(s?.lease).toBeNull();
    expect(s?.budget.dayCalls).toBe(calls.length);
    expect(s?.progress?.done).toHaveLength(1);
    expect(s?.progress?.complete).toBe(false);

    // 다음 실행은 받은 순위는 건너뛰고 개체만 다시 확인해요.
    await runCollector({ blob, plan: plan(asWeekStart(WEEK), list), callers: c, limits: LIMITS, ...fakeClock() });
    expect(calls.map((x) => x.endpoint)).toEqual([
      "measurementStatus",
      "categoryRanking",
      "entityDetail",
      "measurementStatus",
      "entityDetail",
    ]);
    expect(await createSnapshotStore(blob).isAbsent(
      { source: GENRANK_SOURCE, path: "/entity", params: { id: "e1" } },
      asWeekStart(WEEK),
    )).toBe(true);
  });
});

describe("수집기: 다음 실행에 다시 받아도 되는 경로", () => {
  const ids = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8"];
  const withLater: readonly CollectItem[] = [
    ...ids.map((id): CollectItem => ({ endpoint: "entityDetail", params: { id }, weekParam: "asOfWeek", retryLater: true })),
    items[0],
  ];
  const run = (blob: MemoryBlobStore, entity: Responder, clock = fakeClock(), limits = LIMITS) => {
    const { callers: c, calls } = callers({ status: statusOk, ranking: rankingOk, entity });
    const ids = () => calls.filter(({ endpoint }) => endpoint === "entityDetail").map(({ params }) => params.id);
    return runCollector({ blob, plan: plan(asWeekStart(WEEK), withLater), callers: c, limits, ...clock }).then((summary) => ({ summary, calls, asked: ids() }));
  };

  it.each([
    ["서버 오류", failed("unavailable", { http: 503 })],
    ["모양이 다른 200", failed("unavailable", { http: 200 })],
  ])("%s 하나가 다른 경로를 막지 않고, 다음 실행은 그것만 다시 받아요", async (_, bad) => {
    const blob = memoryBlobStore();
    const first = await run(blob, (p, o) => (p.id === "q2" ? bad : entityOk(p, o)));
    // 꼭 필요한 순위를 먼저 받아요. 계획에 늦게 적혀 있어도 그래요.
    expect(first.calls.map(({ endpoint }) => endpoint).slice(0, 2)).toEqual(["measurementStatus", "categoryRanking"]);
    expect(first.asked).toEqual(ids);
    expect(first.summary).toMatchObject({ outcome: "stopped", progress: { done: 8, total: 9 } });
    expect((await state(blob))?.progress?.complete).toBe(false);

    const second = await run(blob, entityOk);
    expect(second.asked).toEqual(["q2"]);
    expect(second.summary).toMatchObject({ outcome: "done", progress: { done: 9, total: 9 } });
  });

  it("모두 실패하면 실행마다 세 번만 부르고, 지난번에 못 부른 것부터 이어 가요", async () => {
    const blob = memoryBlobStore();
    const clock = fakeClock();
    const asked: unknown[][] = [];
    for (let at = 0; at < 3; at += 1) {
      receivedAt = clock.now().toISOString();
      asked.push((await run(blob, () => failed("unavailable", { http: 200 }), clock)).asked);
      clock.advance(6 * 3_600_000);
    }
    receivedAt = DEFAULT_RECEIVED_AT;
    expect(asked).toEqual([["q1", "q2", "q3"], ["q4", "q5", "q6"], ["q7", "q8", "q1"]]);
  });

  it("한 주 내내 모두 실패해도 순위는 받고, 주 상한에 닿지 않아요", async () => {
    const blob = memoryBlobStore();
    const clock = fakeClock("2026-12-20T18:00:00.000Z");
    let calls = 0;
    for (let at = 0; at < 24; at += 1) {
      const { summary } = await run(blob, () => failed("unavailable", { http: 500 }), clock, { ...COLLECT_LIMITS, minIntervalMs: 1000 });
      expect(summary.stoppedBecause).toContain("다음 실행");
      calls += summary.calls;
      clock.advance(6 * 3_600_000);
    }
    expect(calls).toBe(24 + 1 + 24 * 3);
    expect(calls).toBeLessThan(COLLECT_LIMITS.perWeek);
  });
});

describe("호출 한도 값", () => {
  it("하루 80건, 주 160건, 간격 7초예요", () => {
    expect(COLLECT_LIMITS).toMatchObject({ perDay: 80, perWeek: 160, minIntervalMs: 7_000 });
    // 한 실행에 다 부르고도 실행 시간 예산 안에 들어가요.
    expect(COLLECT_LIMITS.perRun * COLLECT_LIMITS.minIntervalMs).toBeLessThan(COLLECT_LIMITS.runBudgetMs);
    // 분당 기본 한도 10건 아래예요.
    expect(60_000 / COLLECT_LIMITS.minIntervalMs).toBeLessThan(10);
  });
});
