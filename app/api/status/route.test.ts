import { describe, expect, it, vi } from "vitest";
import { asWeekStart } from "@/lib/contracts";
import { COLLECTOR_STATE_PATH } from "@/lib/snapshot/keys";
import { memoryBlobStore } from "@/lib/snapshot/memory-store";
import { FOODSAFETY_STATE_PATH, emptyFoodSafetyState } from "@/lib/snapshot/foodsafety/state";
import { emptyCollectorState } from "@/lib/snapshot/state";

const blob = memoryBlobStore();
let broken = false;
vi.mock("@/lib/snapshot/blob-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/snapshot/blob-store")>()),
  vercelBlobStore: () => {
    if (broken) throw new Error("no store");
    return blob;
  },
}));

const { GET } = await import("./route");

describe("상태 경로", () => {
  it("수집 전에는 값이 모두 null이에요", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      weekStart: null,
      lastFetchedAt: null,
      lastHttpStatus: null,
      remaining: null,
      lastSuccessfulFetchAt: null,
      foodsafety: null,
      tray: null,
    });
  });

  it("정한 값만 내보내고 응답 본문이나 진행 목록은 내보내지 않아요", async () => {
    const state = emptyCollectorState("2026-12-21", asWeekStart("2026-12-20"));
    state.latestWeek = asWeekStart("2026-12-27");
    state.finishedWeek = asWeekStart("2026-12-20");
    state.last = {
      endpoint: "measurementStatus",
      at: "2026-12-21T01:00:00.000Z",
      httpStatus: 200,
      remaining: { perMinute: 29, perDay: 998, perMonth: 9998 },
      result: "unavailable",
    };
    state.lastSuccessAt = "2026-12-20T01:00:00.000Z";
    state.progress = { weekStart: asWeekStart("2026-12-20"), done: ["a"], complete: false };
    await blob.write(COLLECTOR_STATE_PATH, state);
    const res = await GET();
    expect(res.headers.get("cache-control")).toContain("s-maxage=600");
    expect(await res.json()).toEqual({
      weekStart: "2026-12-20",
      lastFetchedAt: "2026-12-21T01:00:00.000Z",
      lastHttpStatus: 200,
      remaining: { perMinute: 29, perDay: 998, perMonth: 9998 },
      lastSuccessfulFetchAt: "2026-12-20T01:00:00.000Z",
      foodsafety: null,
      tray: null,
    });
  });

  it("식품안전나라 수집 상태를 싣되, 진행 조각 이름이나 응답 메시지는 싣지 않아요", async () => {
    const fs = emptyFoodSafetyState();
    fs.lastRunAt = "2026-12-21T12:10:00.000Z";
    fs.services.I0490 = {
      ...fs.services.I0490,
      building: {
        id: "2026-12-21-abcdef12",
        startedOn: "2026-12-21",
        shards: ["0000-full-abcdef12"],
        recordCount: 2,
        bytes: 100,
        fullRows: 2,
        fullRecords: 2,
        unreadableRows: 0,
        fieldsVersion: 1,
        progressedAt: "2026-12-21T12:10:05.000Z",
        cursor: { nextStart: 3, totalCount: 10 },
      },
      lastFetchedAt: "2026-12-21T12:10:05.000Z",
      lastSuccessfulFetchAt: "2026-12-21T12:10:05.000Z",
      lastResult: "partial",
      lastCode: "INFO-000",
      fieldCheck: { rows: 2, absent: {}, neverSeen: [] },
    };
    await blob.write(FOODSAFETY_STATE_PATH, fs);
    const body = await (await GET()).json();
    expect(body.foodsafety.services.I0490).toEqual({
      phase: "full",
      nextStart: 3,
      totalCount: 10,
      recordCount: 0,
      lastFetchedAt: "2026-12-21T12:10:05.000Z",
      lastSuccessfulFetchAt: "2026-12-21T12:10:05.000Z",
      lastResult: "partial",
      lastFailure: null,
      lastCode: "INFO-000",
      fieldCheck: { rows: 2, absent: {}, neverSeen: [] },
    });
    expect(Object.keys(body.foodsafety).sort()).toEqual(["lastRunAt", "services", "skippedReason"]);
    expect(JSON.stringify(body)).not.toContain("0000-full");
  });

  it("식품안전나라 상태 파일이 망가져도 GenRank 값은 내보내요", async () => {
    await blob.write(FOODSAFETY_STATE_PATH, { version: 99 });
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.foodsafety).toBeNull();
    expect(body.weekStart).toBe("2026-12-20");
  });

  it("저장소에 닿지 않으면 503이에요", async () => {
    broken = true;
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "storage_unavailable" });
    broken = false;
  });
});
