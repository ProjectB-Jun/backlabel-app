import { describe, expect, it } from "vitest";
import { asWeekStart, type SnapshotRecord } from "@/lib/contracts";
import { isAuthorizedCron } from "./auth";
import { canonicalKeyText, snapshotKeyId, snapshotPathname, weeksPathname } from "./keys";
import { memoryBlobStore } from "./memory-store";
import { toCollectorStatus, emptyCollectorState } from "./state";
import { createSnapshotStore } from "./store";
import { safeErrorSummary } from "./safe-log";
import { kstDate, kstWeekStart, nextKstMidnight } from "./time";

const w = asWeekStart;

describe("한국 시간 날짜와 주", () => {
  it("UTC 15시 이후는 한국에서 다음 날이에요", () => {
    expect(kstDate(new Date("2026-12-20T14:59:59Z"))).toBe("2026-12-20");
    expect(kstDate(new Date("2026-12-20T15:00:00Z"))).toBe("2026-12-21");
  });

  it("측정 주는 한국 시간 일요일 0시에 바뀌어요", () => {
    // 한국 2026-12-19(토) 23:59 → 그 주 일요일 12-13
    expect(kstWeekStart(new Date("2026-12-19T14:59:00Z"))).toBe("2026-12-13");
    // 한국 2026-12-20(일) 00:00 → 12-20
    expect(kstWeekStart(new Date("2026-12-19T15:00:00Z"))).toBe("2026-12-20");
    expect(kstWeekStart(new Date("2027-01-01T03:00:00Z"))).toBe("2026-12-27");
  });

  it("다음 한국 자정을 UTC로 알려 줘요", () => {
    expect(nextKstMidnight(new Date("2026-12-21T03:00:00Z")).toISOString()).toBe("2026-12-21T15:00:00.000Z");
  });
});

describe("저장본 이름", () => {
  it("매개변수 순서가 달라도 같은 열쇠예요", () => {
    const a = { source: "genrank", path: "/v1/x", params: { b: 2, a: "1" } };
    const b = { source: "genrank", path: "/v1/x", params: { a: "1", b: 2 } };
    expect(canonicalKeyText(a)).toBe(canonicalKeyText(b));
    expect(snapshotKeyId(a)).toBe(snapshotKeyId(b));
    expect(snapshotKeyId({ ...a, params: { a: "1", b: 3 } })).not.toBe(snapshotKeyId(a));
  });

  it("저장 경로는 출처, 측정 주, 열쇠 ID로 이뤄져요", () => {
    const key = { source: "genrank", path: "/v1/categories/ranking", params: { category: "c1" } };
    expect(snapshotPathname(key, w("2026-12-20"))).toMatch(
      /^snapshots\/v1\/genrank\/2026-12-20\/v1-categories-ranking-[0-9a-f]{16}\.json$/,
    );
    expect(weeksPathname("genrank")).toBe("snapshots/v1/genrank/weeks.json");
    expect(() => weeksPathname("../x")).toThrow();
  });
});

function record(week: string, body: unknown, params = { category: "c1" }): SnapshotRecord {
  return {
    source: "genrank",
    path: "/v1/categories/ranking",
    params,
    weekStart: w(week),
    fetchedAt: `${week}T00:00:00.000Z`,
    methodologyVersion: null,
    body,
  };
}

describe("저장본 읽기와 쓰기", () => {
  const key = { source: "genrank", path: "/v1/categories/ranking", params: { category: "c1" } };

  it("쓴 저장본을 같은 열쇠와 주로 읽어요", async () => {
    const store = createSnapshotStore(memoryBlobStore());
    await store.write(record("2026-12-13", { n: 1 }, { category: "c1" }));
    expect((await store.read(key, w("2026-12-13")))?.body).toEqual({ n: 1 });
    expect(await store.read(key, w("2026-12-20"))).toBeNull();
    expect(await store.listWeeks("genrank")).toEqual(["2026-12-13"]);
  });

  it("가장 최근 주와 정확히 7일 앞 주를 짝으로 읽어요", async () => {
    const store = createSnapshotStore(memoryBlobStore());
    await store.write(record("2026-12-06", { n: 0 }));
    await store.write(record("2026-12-13", { n: 1 }));
    await store.write(record("2026-12-20", { n: 2 }));
    const pair = await store.readLatestPair<{ n: number }>(key);
    expect(pair.current?.weekStart).toBe("2026-12-20");
    expect(pair.previous?.weekStart).toBe("2026-12-13");
  });

  it("직전 주가 비면 두 주 전 것으로 채우지 않고 null로 둬요", async () => {
    const store = createSnapshotStore(memoryBlobStore());
    await store.write(record("2026-12-06", { n: 0 }));
    await store.write(record("2026-12-20", { n: 2 }));
    const pair = await store.readLatestPair(key);
    expect(pair.current?.weekStart).toBe("2026-12-20");
    expect(pair.previous).toBeNull();
  });

  it("이번 주에 그 열쇠가 없으면 그 열쇠가 있는 가장 최근 주를 읽어요", async () => {
    const store = createSnapshotStore(memoryBlobStore());
    await store.write(record("2026-12-13", { n: 1 }));
    await store.write(record("2026-12-20", { other: true }, { category: "c2" }));
    const pair = await store.readLatestPair(key);
    expect(pair.current?.weekStart).toBe("2026-12-13");
  });

  it("저장본이 없으면 둘 다 null이에요", async () => {
    const store = createSnapshotStore(memoryBlobStore());
    expect(await store.readLatestPair(key)).toEqual({ current: null, previous: null });
  });

  it("주 목록은 새 주가 생길 때만 고쳐 써요", async () => {
    const blob = memoryBlobStore();
    const store = createSnapshotStore(blob);
    await store.write(record("2026-12-20", { n: 1 }));
    await store.write(record("2026-12-20", { n: 2 }, { category: "c2" }));
    // 저장본 2번 + 주 목록 1번
    expect(blob.writeCount()).toBe(3);
  });

  it("한 저장소는 주 목록을 한 번만 읽어요", async () => {
    const blob = memoryBlobStore();
    const store = createSnapshotStore(blob);
    const before = blob.readCount();
    await store.write(record("2026-12-20", { n: 1 }, { category: "c1" }));
    await store.write(record("2026-12-20", { n: 2 }, { category: "c2" }));
    await store.write(record("2026-12-20", { n: 3 }, { category: "c3" }));
    await store.readLatestPair(key);
    // 주 목록 1번 + 짝 읽기(이번 주, 직전 주) 2번
    expect(blob.readCount() - before).toBe(3);
  });

  it("합쳐진 개체의 옛 ID → 새 ID를 남기고 읽어요", async () => {
    const blob = memoryBlobStore();
    const store = createSnapshotStore(blob);
    expect(await store.readMovedIds("genrank")).toEqual({});
    await store.recordMoved("genrank", "e1", "e9");
    await store.recordMoved("genrank", "e2", "e8");
    const writes = blob.writeCount();
    await store.recordMoved("genrank", "e1", "e9");
    expect(blob.writeCount()).toBe(writes);
    expect(await createSnapshotStore(blob).readMovedIds("genrank")).toEqual({ e1: "e9", e2: "e8" });
  });

  it("측정 주가 아닌 날짜는 쓰지 않아요", async () => {
    const store = createSnapshotStore(memoryBlobStore());
    await expect(store.write({ ...record("2026-12-20", {}), weekStart: "2026-12-21" as never })).rejects.toThrow();
  });
});

describe("수집기 보호", () => {
  it("Bearer와 비밀 값이 정확히 맞을 때만 통과해요", () => {
    expect(isAuthorizedCron("Bearer s3cret-value-123456", "s3cret-value-123456")).toBe(true);
    expect(isAuthorizedCron("Bearer wrong", "s3cret-value-123456")).toBe(false);
    expect(isAuthorizedCron("s3cret-value-123456", "s3cret-value-123456")).toBe(false);
    expect(isAuthorizedCron(null, "s3cret-value-123456")).toBe(false);
  });

  it("앞부분이나 뒷부분만 맞는 값은 거절해요", () => {
    const secret = "s3cret-value-123456";
    expect(isAuthorizedCron(`Bearer ${secret.slice(0, -1)}`, secret)).toBe(false);
    expect(isAuthorizedCron(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorizedCron(`Bearer ${secret} `, secret)).toBe(false);
    expect(isAuthorizedCron(`bearer ${secret}`, secret)).toBe(false);
    expect(isAuthorizedCron("Bearer", secret)).toBe(false);
  });

  it("비밀 값이 설정되지 않았으면 무엇이 와도 거절해요", () => {
    expect(isAuthorizedCron("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedCron("Bearer ", "")).toBe(false);
    expect(isAuthorizedCron("Bearer undefined", undefined)).toBe(false);
  });
});

describe("상태 경로 값", () => {
  it("약속한 다섯 값만 내보내고, 측정 주는 끝난 주예요", () => {
    const state = emptyCollectorState("2026-12-21", w("2026-12-20"));
    // 측정 상태 저장본은 아직 측정 중인 주에 속할 수 있지만, 상태 경로는 끝난 주를 보여요.
    state.latestWeek = w("2026-12-27");
    state.finishedWeek = w("2026-12-20");
    state.last = {
      endpoint: "measurementStatus",
      at: "2026-12-21T00:00:00.000Z",
      httpStatus: 200,
      remaining: { perMinute: 29, perDay: 999, perMonth: 9999 },
      result: "fresh",
    };
    state.lastSuccessAt = "2026-12-20T00:00:00.000Z";
    state.bodies = { secretish: "x" };
    const status = toCollectorStatus(state);
    expect(Object.keys(status).sort()).toEqual([
      "lastFetchedAt",
      "lastHttpStatus",
      "lastSuccessfulFetchAt",
      "remaining",
      "weekStart",
    ]);
    expect(status).toEqual({
      weekStart: "2026-12-20",
      lastFetchedAt: "2026-12-21T00:00:00.000Z",
      lastHttpStatus: 200,
      remaining: { perMinute: 29, perDay: 999, perMonth: 9999 },
      lastSuccessfulFetchAt: "2026-12-20T00:00:00.000Z",
    });
    expect(toCollectorStatus(null)).toEqual({
      weekStart: null,
      lastFetchedAt: null,
      lastHttpStatus: null,
      remaining: null,
      lastSuccessfulFetchAt: null,
    });
  });
});

describe("서버 기록에 남기는 오류 요약", () => {
  it("오류 종류와 메시지를 남기되 비밀 값은 가려요", () => {
    const env = { CRON_SECRET: "test-cron-value-0123456789", GENRANK_API_KEY: "fake-key-value-abcdef" };
    const error = new TypeError(
      "failed with test-cron-value-0123456789 and fake-key-value-abcdef, header Bearer abc.def",
    );
    const summary = safeErrorSummary(error, env);
    expect(summary.startsWith("TypeError: ")).toBe(true);
    expect(summary).not.toContain(env.CRON_SECRET);
    expect(summary).not.toContain(env.GENRANK_API_KEY);
    expect(summary).not.toContain("abc.def");
  });

  it("키 머리글자로 시작하는 글을 가려요", () => {
    const prefix = ["g", "r", "k", "_"].join("");
    expect(safeErrorSummary(new Error(`bad ${prefix}AbC123 here`), {})).toBe("Error: bad [가림] here");
  });

  it("긴 메시지는 잘라요", () => {
    expect(safeErrorSummary(new Error("x".repeat(500)), {}).length).toBeLessThan(220);
  });
});
