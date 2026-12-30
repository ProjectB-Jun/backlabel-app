import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOME_TOPIC } from "@/lib/contracts";
import { productRow } from "@/lib/external/foodsafety/__tests__/fake-responses";
import { createGenRankClient } from "@/lib/genrank";
import { fakeClock, fakeFetch, type FakeResponseSpec } from "@/lib/genrank/__tests__/helpers";
import { runCollector } from "@/lib/snapshot/collector";
import { runFoodSafetyCollector } from "@/lib/snapshot/foodsafety/collector";
import { fakeFoodSafetyClient } from "@/lib/snapshot/foodsafety/__tests__/fake-client";
import { memoryBlobStore } from "@/lib/snapshot/memory-store";
import { COLLECT_LIMITS, type CollectPlan } from "@/lib/snapshot/plan";
import { readShelf } from "@/lib/snapshot/shelf";
import { genrankCallers } from "./callers";
import { GENRANK_COLLECT_PLAN } from "./genrank-plan";

// 순위 받기부터 선반 만들기까지, 실제 계획과 경로를 그대로 이어 돌려요. 응답과 이름은 지어낸 것이에요.
const blob = memoryBlobStore();
vi.mock("@/lib/snapshot/blob-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/snapshot/blob-store")>()),
  vercelBlobStore: () => blob,
}));
const { GET } = await import("./shelf/route");

afterEach(() => {
  vi.unstubAllEnvs();
});

const fixture = (name: string) => JSON.parse(readFileSync(join(process.cwd(), "fixtures/genrank", `${name}.json`), "utf8"));

async function collect(plan: CollectPlan, responses: FakeResponseSpec[]) {
  const clock = fakeClock();
  const fetch = fakeFetch(clock, responses);
  const client = createGenRankClient({ apiKey: "test-key-not-real", fetch: fetch.impl, clock });
  const summary = await runCollector({
    blob,
    plan,
    callers: genrankCallers(client),
    limits: COLLECT_LIMITS,
    now: () => new Date(clock.now()),
    sleep: clock.sleep,
  });
  return { summary, sent: fetch.sent };
}

describe("순위 받기부터 선반까지", () => {
  it("측정 상태만 받던 때에 이미 끝난 주도, 카테고리를 정한 뒤 첫 실행이 순위를 받아 와요", async () => {
    vi.stubEnv("CRON_SECRET", "test-cron-value-0123456789");
    // 카테고리를 정하기 전의 실행: 측정 상태만 받고 끝나요.
    await collect({ ...GENRANK_COLLECT_PLAN, items: [] }, [{ status: 200, headers: { ETag: '"runs-1"' }, body: fixture("runs") }]);

    // 정한 뒤의 첫 실행: 측정 상태가 그대로(304)여도 끝난 주의 순위를 받아요.
    const { summary, sent } = await collect(GENRANK_COLLECT_PLAN, [
      { status: 304 },
      { status: 200, headers: { ETag: '"rank-1"' }, body: fixture("category-rankings") },
    ]);
    expect(summary).toMatchObject({ outcome: "done", calls: 2, written: 1, progress: { weekStart: "2026-12-20", done: 1, total: 1 } });
    const url = new URL(sent[1].url);
    expect(url.pathname).toBe(`/api/v2/categories/${HOME_TOPIC.categoryKey}/rankings`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ language: "ko", limit: "20", week: "2026-12-20" });

    await runFoodSafetyCollector({
      blob,
      client: fakeFoodSafetyClient({
        data: { I0030: { rows: [productRow(1, { PRDLST_NM: "가나다 바이탈 멀티비타민", BSSH_NM: "봄눈재팜" })] } },
      }),
      now: () => new Date("2026-12-22T12:10:00.000Z"),
    });

    const response = await GET(
      new Request("https://example.test/api/collect/shelf", { headers: { authorization: "Bearer test-cron-value-0123456789" } }),
    );
    expect(await response.json()).toEqual({ outcome: "built", entries: 4, withMaker: 1, skippedRows: 0 });
    const shelf = await readShelf(blob);
    expect(shelf?.weekStart).toBe("2026-12-20");
    expect(shelf?.entries[0]).toMatchObject({ name: "가나다 바이탈", rank: 1, previousRank: 2, makers: [{ name: "봄눈재팜" }] });
  });
});
