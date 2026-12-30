import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GENRANK_ENDPOINTS } from "@/lib/contracts";
import { createGenRankClient } from "@/lib/genrank";
import { fakeClock, fakeFetch } from "@/lib/genrank/__tests__/helpers";
import { runCollector } from "@/lib/snapshot/collector";
import { GENRANK_SOURCE } from "@/lib/snapshot/keys";
import { memoryBlobStore } from "@/lib/snapshot/memory-store";
import { COLLECT_LIMITS, type CollectItem } from "@/lib/snapshot/plan";
import { createSnapshotStore, type StoredSnapshot } from "@/lib/snapshot/store";
import { asWeekStart } from "@/lib/contracts";
import { genrankCallers } from "./callers";
import { GENRANK_COLLECT_PLAN } from "./genrank-plan";

// 1번 묶음의 가짜 응답(지어낸 이름). 시험에서만 읽어요.
const fixture = (name: string) =>
  JSON.parse(readFileSync(join(process.cwd(), "fixtures/genrank", `${name}.json`), "utf8")) as Record<string, unknown>;

const RANKING: CollectItem = {
  endpoint: "categoryRanking",
  params: { categoryKey: "example-supplements" },
  weekParam: "week",
  source: { kind: "category", param: "categoryKey" },
};
const ENTITY: CollectItem = {
  endpoint: "entityDetail",
  params: { entityId: "e1" },
  weekParam: "asOfWeek",
  idParam: "entityId",
  absentWhenNotMeasured: true,
  source: { kind: "entity", bodySlug: true },
};

describe("GenRank 수집 계획의 규칙", () => {
  const plan = GENRANK_COLLECT_PLAN;

  it("저장본 열쇠는 1번 묶음의 요청 경로와 매개변수이고, 측정 주는 넣지 않아요", () => {
    expect(plan.keyFor(RANKING, { categoryKey: "example-supplements" })).toEqual({
      path: "/categories/example-supplements/rankings",
      params: { language: "ko" },
    });
    expect(plan.keyFor(ENTITY, { entityId: "e1" })).toEqual({ path: "/entities/e1", params: { language: "ko" } });
    expect(plan.keyFor(plan.status, {})).toEqual({ path: "/runs", params: { language: "ko", scope: "national" } });
  });

  it("매개변수가 틀려 요청을 만들 수 없으면 열쇠도 null이에요", () => {
    expect(plan.keyFor(RANKING, { categoryKey: "../x" })).toBeNull();
  });

  it("원본 주소는 카테고리 키나 개체 슬러그로 만들어요", () => {
    expect(plan.sourceUrlFor(RANKING, { categoryKey: "example-supplements" }, {})).toBe(
      "https://www.genrank.com/ko-kr/c/example-supplements",
    );
    expect(plan.sourceUrlFor(ENTITY, { entityId: "e1" }, { entity: { slug: "brand-one" } })).toBe(
      "https://www.genrank.com/ko-kr/e/brand-one",
    );
    expect(plan.sourceUrlFor(ENTITY, { entityId: "e1" }, {})).toBeNull();
    expect(plan.sourceUrlFor(plan.status, {}, {})).toBeNull();
  });

  it("끝난 주는 한국어·전국 측정 가운데 끝난 가장 늦은 주예요", () => {
    expect(plan.finishedWeek(fixture("runs"))).toBe("2026-12-20");
    expect(plan.finishedWeek({ runs: [] })).toBeNull();
    expect(plan.finishedWeek(null)).toBeNull();
  });

  it("새 응답에서 본문과 곁값을 꺼내요", () => {
    expect(plan.unwrap({ body: { a: 1 }, methodologyVersion: "v4", staleSince: null })).toEqual({
      body: { a: 1 },
      methodologyVersion: "v4",
      staleSince: null,
    });
  });
});

describe("1번 접근 함수와 이은 수집(가짜 fetch)", () => {
  it("경로마다 1번 클라이언트의 같은 이름 함수를 이어요", () => {
    const callers = genrankCallers(createGenRankClient({ apiKey: "", clock: fakeClock() }));
    expect(Object.keys(callers).sort()).toEqual([...GENRANK_ENDPOINTS].sort());
  });

  it("측정 상태를 먼저 읽고, 끝난 주의 경로를 받아 원본 주소와 함께 저장해요", async () => {
    const clock = fakeClock();
    const entity = fixture("entity-detail");
    const fetch = fakeFetch(clock, [
      { status: 200, headers: { ETag: '"runs-1"' }, body: fixture("runs") },
      { status: 200, body: fixture("category-rankings") },
      { status: 200, body: entity },
      // 두 번째 실행: 측정 상태가 바뀌지 않았어요.
      { status: 304 },
    ]);
    const client = createGenRankClient({ apiKey: "test-only-value", fetch: fetch.impl, clock, minIntervalMs: 0 });
    const blob = memoryBlobStore();
    const plan = { ...GENRANK_COLLECT_PLAN, items: [RANKING, ENTITY] };
    const deps = {
      blob,
      plan,
      callers: genrankCallers(client),
      limits: { ...COLLECT_LIMITS, minIntervalMs: 0 },
      now: () => new Date(clock.now()),
      sleep: clock.sleep,
    };

    const first = await runCollector(deps);
    expect(first.outcome).toBe("done");
    expect(first.progress).toEqual({ weekStart: "2026-12-20", done: 2, total: 2 });
    expect(fetch.sent[1].url).toContain("/categories/example-supplements/rankings?");
    expect(fetch.sent[1].url).toContain("week=2026-12-20");
    expect(fetch.sent[2].url).not.toContain("asOfWeek");

    const store = createSnapshotStore(blob);
    const week = asWeekStart("2026-12-20");
    const ranking = (await store.read(
      { source: GENRANK_SOURCE, path: "/categories/example-supplements/rankings", params: { language: "ko" } },
      week,
    )) as StoredSnapshot | null;
    expect(ranking?.sourceUrl).toBe("https://www.genrank.com/ko-kr/c/example-supplements");
    expect(ranking?.body).toEqual(fixture("category-rankings"));
    const detail = (await store.read(
      { source: GENRANK_SOURCE, path: "/entities/e1", params: { language: "ko" } },
      week,
    )) as StoredSnapshot | null;
    const slug = (entity.entity as { slug: string }).slug;
    expect(detail?.sourceUrl).toBe(`https://www.genrank.com/ko-kr/e/${encodeURIComponent(slug)}`);

    const second = await runCollector(deps);
    expect(second.written).toBe(0);
    expect(fetch.sent[3].headers["if-none-match"]).toBe('"runs-1"');
    expect(fetch.remaining()).toBe(0);
  });
});
