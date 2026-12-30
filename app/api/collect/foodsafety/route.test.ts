import { afterEach, describe, expect, it, vi } from "vitest";
import { dispositionRow, productRow, recallRow } from "@/lib/external/foodsafety/__tests__/fake-responses";
import { fakeFoodSafetyClient } from "@/lib/snapshot/foodsafety/__tests__/fake-client";
import { memoryBlobStore } from "@/lib/snapshot/memory-store";

const blob = memoryBlobStore();
vi.mock("@/lib/snapshot/blob-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/snapshot/blob-store")>()),
  vercelBlobStore: () => blob,
}));

const created: Array<ReturnType<typeof fakeFoodSafetyClient>> = [];
vi.mock("@/lib/external/foodsafety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/external/foodsafety")>()),
  createFoodSafetyClient: () => {
    const client = fakeFoodSafetyClient({
      data: { I0490: { rows: [recallRow(1)] }, I0470: { rows: [dispositionRow(1)] }, I0030: { rows: [productRow(1)] } },
    });
    created.push(client);
    return client;
  },
}));

const { GET } = await import("./route");

// 시험용 값. 키 머리글자와 겹치지 않게 지어낸 값이에요.
const SECRET = "test-cron-value-0123456789";

function request(authorization?: string) {
  return new Request("https://example.test/api/collect/foodsafety", {
    headers: authorization ? { authorization } : {},
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("식품안전나라 수집기 경로", () => {
  it("CRON_SECRET이 없으면 거절해요", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(401);
    expect(blob.writeCount()).toBe(0);
    expect(created).toHaveLength(0);
  });

  it("머리말이 없거나 다르면 거절해요", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request("Bearer nope"))).status).toBe(401);
    expect(blob.writeCount()).toBe(0);
    expect(created).toHaveLength(0);
  });

  it("맞으면 한 실행에 클라이언트 하나로 세 서비스를 불러요(한국 21시대)", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T12:10:00.000Z"));
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.outcome).toBe("done");
    expect(created).toHaveLength(1);
    expect(new Set(created[0].sent.map((call) => call.service))).toEqual(new Set(["I0490", "I0470", "I0030"]));
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it("다 받은 뒤 한국 9시대에 불리면 부르지 않고 daytime_window로 넘겨요", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T00:10:00.000Z"));
    const before = created.length;
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(await res.json()).toMatchObject({ outcome: "skipped", skippedReason: "daytime_window" });
    expect(created[before].sent).toEqual([]);
  });

  it("수집기가 오류를 던져도 500 응답 본문에는 오류 메시지를 싣지 않아요", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const collector = await import("@/lib/snapshot/foodsafety/collector");
    const spy = vi
      .spyOn(collector, "runFoodSafetyCollector")
      .mockRejectedValueOnce(new Error("detail with private-path and value-123"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ outcome: "error" });
    expect(logged).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    logged.mockRestore();
  });
});
