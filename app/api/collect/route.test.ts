import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryBlobStore } from "@/lib/snapshot/memory-store";

const blob = memoryBlobStore();
vi.mock("@/lib/snapshot/blob-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/snapshot/blob-store")>()),
  vercelBlobStore: () => blob,
}));

const { GET } = await import("./route");

// 시험용 값. 키 머리글자와 겹치지 않게 지어낸 값이에요.
const SECRET = "test-cron-value-0123456789";

function request(authorization?: string) {
  return new Request("https://example.test/api/collect", {
    headers: authorization ? { authorization } : {},
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("수집기 경로", () => {
  it("CRON_SECRET이 설정되지 않았으면 거절해요", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(401);
    expect(blob.writeCount()).toBe(0);
  });

  it("머리말이 없거나 다르면 거절해요", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request("Bearer nope"))).status).toBe(401);
    expect(blob.writeCount()).toBe(0);
  });

  it("맞으면 수집기를 돌려요. GenRank 키가 없으면 부르지 않고 키 거절로 멈춰요(502)", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("GENRANK_API_KEY", "");
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.outcome).toBe("stopped");
    expect(body.calls).toBe(1);
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });
});

describe("수집기 경로의 오류 응답", () => {
  it("수집기가 오류를 던져도 500 응답 본문에는 오류 메시지를 싣지 않아요", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const collector = await import("@/lib/snapshot/collector");
    const spy = vi.spyOn(collector, "runCollector").mockRejectedValueOnce(new Error("detail with private-path and value-123"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ outcome: "error" });
    expect(text).not.toContain("detail");
    expect(text).not.toContain("value-123");
    expect(logged).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    logged.mockRestore();
  });
});
