import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryBlobStore } from "@/lib/snapshot/memory-store";

const blob = memoryBlobStore();
vi.mock("@/lib/snapshot/blob-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/snapshot/blob-store")>()),
  vercelBlobStore: () => blob,
}));

const { GET } = await import("./route");
const shelf = await import("@/lib/snapshot/shelf");

// 시험용 값. 키 머리글자와 겹치지 않게 지어낸 값이에요.
const SECRET = "test-cron-value-0123456789";
const request = (authorization?: string) =>
  new Request("https://example.test/api/collect/shelf", { headers: authorization ? { authorization } : {} });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("선반을 만드는 경로", () => {
  it("CRON_SECRET이 없거나 맞지 않으면 거절해요", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(request(`Bearer ${SECRET}`))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request("Bearer nope"))).status).toBe(401);
    expect(blob.readCount()).toBe(0);
  });

  it("맞으면 실행하고, 재료가 없으면 무엇이 없는지 알려요", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ outcome: "waiting" });
    expect(blob.writeCount()).toBe(0);
  });

  it("오류가 나도 500 응답 본문에는 오류 메시지를 싣지 않아요", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.spyOn(shelf, "runShelfBuilder").mockRejectedValueOnce(new Error("detail with private-path"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ outcome: "error" });
    expect(logged).toHaveBeenCalledTimes(1);
  });
});
