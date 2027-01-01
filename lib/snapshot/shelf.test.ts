import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asWeekStart, type HomeTopic, type SnapshotKey } from "@/lib/contracts";
import { dispositionRow, productRow, recallRow } from "@/lib/external/foodsafety/__tests__/fake-responses";
import { sourceUrl } from "@/lib/genrank/source-url";
import { folderStore } from "./folder-store";
import { runFoodSafetyCollector } from "./foodsafety/collector";
import { fakeFoodSafetyClient } from "./foodsafety/__tests__/fake-client";
import { sampleDir } from "./index";
import { memoryBlobStore, type MemoryBlobStore } from "./memory-store";
import { RANKING_SIZE, rankingItem } from "./plan";
import { SHELF_PATH, readShelf, runShelfBuilder, withoutExpired } from "./shelf";
import { createSnapshotStore } from "./store";

// 이름, 회사, 번호는 모두 지어낸 것이에요.
const TOPIC: HomeTopic = { categoryKey: "k", name: "비타민D", words: ["비타민D"], marks: [], questions: [] };
const KEY: SnapshotKey = { source: "genrank", path: "/categories/k/rankings", params: { language: "ko", limit: 20 } };
const NOW = new Date("2026-12-22T14:10:00.000Z");
const WEEK = asWeekStart("2026-12-20");

const LICENSE = "19900001";
/** 이름과 회사가 맞는지 확인한 목록. */
vi.mock("@/lib/match/confirmed", () => ({
  CONFIRMED: { e1: { name: "끄덕담", makers: { "19900001": { by: "ai", product: "끄덕담 비타민D 1000", checkedOn: "2026-12-22", company: "봄눈재팜" } } } },
}));
const rankingRow = (rank: number, name: string, slug = `slug-${rank}`) => ({ id: `e${rank}`, slug, name, rank, score: 1, previous_rank: null });

async function putRanking(blob: MemoryBlobStore, rankings: unknown[] = [rankingRow(1, "끄덕담"), rankingRow(2, "느루핀")]) {
  await createSnapshotStore(blob).write({
    ...KEY,
    weekStart: WEEK,
    fetchedAt: "2026-12-21T01:00:00.000Z",
    methodologyVersion: null,
    body: { category: { key: "k", name_ko: "시험 영양제" }, rankings },
  });
}

async function putRecords(blob: MemoryBlobStore, services: Array<"I0030" | "I0490" | "I0470"> = ["I0030", "I0490", "I0470"]) {
  const rows = {
    I0030: [productRow(1, { PRDLST_NM: "끄덕담 비타민D 1000", BSSH_NM: "봄눈재팜", LCNS_NO: LICENSE, PRDLST_REPORT_NO: "P1" })],
    I0490: [recallRow(1, { PRDTNM: "끄덕담 비타민D 1000", LCNS_NO: LICENSE, PRDLST_REPORT_NO: "P1" })],
    I0470: [dispositionRow(1, { LCNS_NO: LICENSE, PUBLIC_DT: "20270310" })],
  };
  const data = Object.fromEntries(services.map((id) => [id, { rows: rows[id] }]));
  await runFoodSafetyCollector({
    blob,
    client: fakeFoodSafetyClient({ data }),
    now: () => new Date("2026-12-22T12:10:00.000Z"),
  });
}

const run = (blob: MemoryBlobStore, more: Partial<Parameters<typeof runShelfBuilder>[0]> = {}) =>
  runShelfBuilder({ blob, topic: TOPIC, rankingKey: KEY, sourceUrl, codeVersion: "a", now: () => NOW, ...more });

describe("선반 만들기 실행", () => {
  it("순위와 기록을 이어 한 파일로 저장해요", async () => {
    const blob = memoryBlobStore();
    await putRanking(blob);
    await putRecords(blob);
    expect(await run(blob)).toEqual({ outcome: "built", entries: 2, withMaker: 1, skippedRows: 0 });

    const shelf = await readShelf(blob);
    expect(shelf).toMatchObject({
      weekStart: "2026-12-20",
      builtAt: NOW.toISOString(),
      topicName: "비타민D",
      category: { key: "k", name: "시험 영양제", sourceUrl: "https://www.genrank.com/ko-kr/c/k" },
      checked: { reports: { source: "식품안전나라 건강기능식품 품목제조 신고사항 현황", asOf: "2026-12-22" } },
    });
    const [maker] = shelf!.entries[0].makers;
    expect(maker).toMatchObject({ name: "봄눈재팜", confirmed: { by: "ai", product: "끄덕담 비타민D 1000", checkedOn: "2026-12-22" }, recalls: { found: [{ about: "name" }], complete: true }, penalties: { found: [{ publicUntil: "2027-03-10" }], complete: true } });
    // 주소와 전화는 들어가지 않아요.
    expect(JSON.stringify(shelf)).not.toMatch(/가상구|000-0000/);
  });

  it("재료가 그대로면 큰 자료를 읽지도 쓰지도 않아요", async () => {
    const blob = memoryBlobStore();
    await putRanking(blob);
    await putRecords(blob);
    await run(blob);
    const [writes, reads] = [blob.writeCount(), blob.readCount()];
    expect(await run(blob)).toEqual({ outcome: "unchanged" });
    expect(blob.writeCount()).toBe(writes);
    expect(blob.readCount() - reads).toBeLessThanOrEqual(5);
    // 잇는 코드나 순위가 바뀌면 다시 이어요.
    expect(await run(blob, { codeVersion: "b" })).toMatchObject({ outcome: "built" });
    await putRanking(blob, [rankingRow(1, "느루핀")]);
    expect(await run(blob)).toMatchObject({ outcome: "built", entries: 1 });
  });

  it("재료가 없으면 무엇이 없는지 알리고 앞서 만든 선반을 그대로 둬요", async () => {
    const blob = memoryBlobStore();
    expect(await run(blob, { rankingKey: null })).toEqual({ outcome: "waiting", missing: "category" });
    expect(await run(blob)).toEqual({ outcome: "waiting", missing: "ranking" });
    await putRanking(blob);
    expect(await run(blob)).toEqual({ outcome: "waiting", missing: "reports" });
    expect(blob.pathnames()).not.toContain(SHELF_PATH);
    expect(await readShelf(blob)).toBeNull();
  });

  it("주소로 쓸 수 없는 슬러그는 빼고 몇 개인지 알려요", async () => {
    const blob = memoryBlobStore();
    await putRanking(blob, [rankingRow(1, "끄덕담"), rankingRow(2, "느루핀", "a/b"), rankingRow(3, "두루밍", "..")]);
    await putRecords(blob);
    expect(await run(blob)).toMatchObject({ entries: 1, skippedRows: 2 });
  });

  it("순위 응답의 모양이 다르면 저장하지 않고 오류로 끝나요", async () => {
    const blob = memoryBlobStore();
    await putRanking(blob, [{ id: "e1", name: "끄덕담" }]);
    await putRecords(blob);
    await expect(run(blob)).rejects.toThrow();
    expect(blob.pathnames()).not.toContain(SHELF_PATH);
  });

  it("근거로 본 제품을 적기 전에 만든 선반 파일도 읽고, 그때의 근거 주소는 버려요", async () => {
    const blob = memoryBlobStore();
    await putRanking(blob);
    await putRecords(blob);
    await run(blob);
    const old = JSON.parse(JSON.stringify(await readShelf(blob)));
    for (const { makers } of old.entries) for (const { confirmed } of makers) if (confirmed) {
      delete confirmed.product;
      Object.assign(confirmed, { url: "https://example.com/a", where: "라벨의 제조원 칸" });
    }
    await blob.write(SHELF_PATH, old);
    expect((await readShelf(blob))!.entries[0].makers[0].confirmed).toEqual({ by: "ai", product: null, checkedOn: "2026-12-22" });
  });

  it("함량과 먹는 방법을 옮기기 전에 만든 선반 파일도 읽어요", async () => {
    const blob = memoryBlobStore();
    await putRanking(blob);
    await putRecords(blob);
    await run(blob);
    const old = JSON.parse(JSON.stringify(await readShelf(blob)));
    for (const { makers } of old.entries) {
      for (const { products } of makers) {
        for (const product of products) {
          delete product.intake;
          delete product.amounts;
          delete product.standards;
        }
      }
    }
    await blob.write(SHELF_PATH, old);
    expect((await readShelf(blob))!.entries[0].makers[0].products[0]).toMatchObject({ intake: null, amounts: null, standards: null });
  });

  it("모양이 틀린 선반 파일은 읽지 않고 오류를 던져요", async () => {
    const blob = memoryBlobStore();
    await blob.write(SHELF_PATH, { version: 1, entries: [] });
    await expect(readShelf(blob)).rejects.toThrow("모양");
  });
});

describe("화면이 읽을 때", () => {
  it("공개기한이 지난 처분은 빼고, 그 날까지는 보여 줘요", async () => {
    const blob = memoryBlobStore();
    await putRanking(blob);
    await putRecords(blob);
    await run(blob);
    const shelf = (await readShelf(blob))!;
    expect(withoutExpired(shelf, "2027-03-10").entries[0].makers[0].penalties.found).toHaveLength(1);
    expect(withoutExpired(shelf, "2027-03-11").entries[0].makers[0].penalties).toEqual({ found: [], complete: true });
  });

  it("지어낸 자료 폴더는 배포에서 읽지 않아요", () => {
    expect(sampleDir({ SAMPLE_DATA_DIR: "x" })).toBe("x");
    expect(sampleDir({ SAMPLE_DATA_DIR: "x", VERCEL: "1" })).toBeNull();
    expect(sampleDir({})).toBeNull();
  });
});

describe("폴더 저장소", () => {
  const dir = mkdtempSync(join(tmpdir(), "backlabel-"));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("파일을 읽고, 없으면 null이고, 쓰지는 않아요", async () => {
    mkdirSync(join(dir, "a"), { recursive: true });
    writeFileSync(join(dir, "a/b.json"), '{"x":1}');
    const store = folderStore(dir);
    expect((await store.read("a/b.json"))?.value).toEqual({ x: 1 });
    expect(await store.read("a/c.json")).toBeNull();
    await expect(store.write("a/b.json", {})).rejects.toThrow("읽기만");
  });
});

describe("수집 계획", () => {
  it("카테고리를 정했을 때만 순위를 받아요", () => {
    expect(rankingItem(null)).toBeNull();
    expect(rankingItem("k")).toMatchObject({ endpoint: "categoryRanking", params: { categoryKey: "k", limit: RANKING_SIZE } });
  });
});
