import { describe, expect, it } from "vitest";
import { asWeekStart, type CheckedSource, type SourceUrl } from "@/lib/contracts";
import type { DispositionRecord, ProductReportRecord, RecallRecord } from "@/lib/external/foodsafety/records";
import { CONFIRMED, type ConfirmedMaker } from "./confirmed";
import { PRODUCTS_PER_MAKER, buildShelf, type ShelfInput } from "./shelf";

// 이름, 회사, 번호는 모두 지어낸 것이에요.
const base = (recordId: string, name: string, maker: string, asOf: string) =>
  ({ source: "시험 자료", recordId, name, maker, asOf, url: "https://example.com/data", urlKind: "dataset" }) as const;

const report = (reportNo: string, productName: string, businessName: string, licenseNo: string | null, permittedOn = "2026-01-02") =>
  ({
    ...base(reportNo, productName, businessName, permittedOn),
    service: "I0030",
    // 섭취방법과 기준규격 칸이 없는 것은 두 칸을 옮기기 전에 받은 기록이에요.
    details: { reportNo, productName, businessName, licenseNo, permittedOn, primaryFunction: "뼈의 형성과 유지", functionalIngredients: null },
  }) as unknown as ProductReportRecord;
const recall = (seq: string, productName: string, reportNo: string, licenseNo: string, registeredOn: string) =>
  ({
    ...base(seq, productName, "아무 회사", registeredOn),
    service: "I0490",
    details: { seq, productName, reportNo, licenseNo, registeredOn, reason: "함량 부족", grade: "3등급" },
  }) as unknown as RecallRecord;
const penalty = (seq: string, licenseNo: string, decidedOn: string) =>
  ({
    ...base(seq, "아무 회사", "아무 회사", decidedOn),
    service: "I0470",
    details: { seq, licenseNo, decidedOn, dispositionType: "시정명령", violation: "표시 사항 누락", agency: "어느 구청", publicUntil: "2027-03-10" },
  }) as unknown as DispositionRecord;

const confirmed = (company: string, product: string): ConfirmedMaker => ({ by: "ai", product, checkedOn: "2026-12-22", company });

const BOM = confirmed("봄눈재팜", "끄덕담 비타민D 1000");
const DUME = confirmed("두메찬식품", "끄덕담 비타민D 젤리");

const checked = (asOf: string): CheckedSource => ({ source: "시험 자료", url: "https://example.com/data", asOf });

function input(more: Partial<ShelfInput> = {}): ShelfInput {
  return {
    topic: { categoryKey: "k", name: "비타민D", words: ["비타민D"], marks: [], questions: [] },
    ranking: {
      weekStart: asWeekStart("2026-12-20"),
      fetchedAt: "2026-12-21T01:00:00.000Z",
      category: { key: "k", name: "시험 영양제" },
      rows: [
        { id: "2", slug: "neurupin", name: "느루핀", rank: 2, previousRank: null },
        { id: "1", slug: "kkeudeokdam", name: "끄덕담", rank: 1, previousRank: 3 },
      ],
    },
    reports: {
      complete: true,
      checked: checked("2026-12-21"),
      records: [
        report("P1", "끄덕담 비타민D 1000", "봄눈재팜", "L1", "2024-05-20"),
        report("P2", "끄덕담 비타민D 2000", "봄눈재팜", "L1", "2025-05-20"),
        report("P3", "끄덕담 비타민D 젤리", "두메찬식품", "L2"),
        report("P4", "끄덕담 오메가3", "서릿골바이오", "L3"),
      ],
    },
    recalls: {
      complete: true,
      checked: checked("2026-12-21"),
      records: [
        recall("R1", "끄덕담 비타민D 1000", "P1", "L1", "2026-10-01"),
        recall("R2", "다른 제품", "P9", "L1", "2026-11-01"),
        recall("R3", "또 다른 제품", "P8", "L1", "2026-12-01"),
      ],
    },
    penalties: { complete: true, checked: checked("2026-12-20"), records: [penalty("D1", "L2", "2026-03-01")] },
    sourceUrl: (kind, key) => `https://www.genrank.com/ko-kr/${kind}/${key}` as SourceUrl,
    builtAt: "2026-12-22T14:00:00.000Z",
    inputs: "x",
    confirmations: {
      "1": { name: "끄덕담", makers: { L1: BOM, L2: DUME, "name:봄눈재팜": BOM } },
    },
    ...more,
  };
}

describe("선반 만들기", () => {
  it("브랜드가 아닌 이름은 순위에 두되 회사를 찾지 않아요", () => {
    const base = input();
    const shelf = buildShelf({ ...base, topic: { ...base.topic, marks: ["느루핀"], questions: [] } });
    expect(shelf.entries.map(({ name, kind }) => [name, kind])).toEqual([
      ["끄덕담", "name"],
      ["느루핀", "mark"],
    ]);
    expect(shelf.entries[1].makers).toEqual([]);
  });

  it("순위 순서로 놓고 이름마다 회사와 기록을 이어요", () => {
    const shelf = buildShelf(input());
    expect(shelf.entries.map((entry) => [entry.rank, entry.name, entry.previousRank])).toEqual([
      [1, "끄덕담", 3],
      [2, "느루핀", null],
    ]);
    const [first, second] = shelf.entries;
    expect(first.sourceUrl).toBe("https://www.genrank.com/ko-kr/entity/kkeudeokdam");
    expect(shelf.category).toEqual({ key: "k", name: "시험 영양제", sourceUrl: "https://www.genrank.com/ko-kr/category/k" });

    // 종류가 다른 제품(오메가3)을 신고한 회사는 넣지 않아요.
    expect(first.makers.map((maker) => [maker.name, maker.productCount])).toEqual([["봄눈재팜", 2], ["두메찬식품", 1]]);
    const [bom, dume] = first.makers;
    expect(bom.products.map((product) => product.name)).toEqual(["끄덕담 비타민D 2000", "끄덕담 비타민D 1000"]);
    expect(bom.recalls.complete).toBe(true);
    expect(bom.recalls.found.filter(({ about }) => about === "name").map((record) => record.evidence.recordId)).toEqual(["R1"]);
    expect(bom.recalls.found.filter(({ about }) => about !== "name").map((record) => record.evidence.recordId)).toEqual(["R3", "R2"]);
    expect(bom.penalties).toEqual({ found: [], complete: true });
    expect(dume.penalties.found[0]).toMatchObject({ type: "시정명령", publicUntil: "2027-03-10", evidence: { asOf: "2026-03-01" } });
    expect(second.makers).toEqual([]);
  });

  it("신고된 먹는 방법과 함량을 옮기고, 두 칸을 받기 전의 기록이면 비워 둬요", () => {
    const source = input();
    const [first, ...others] = source.reports.records;
    const details = { ...first.details, intakeMethod: "1일 1회, 1회 1정", standards: "1) 성상: 정제\n2) 비타민D: 표시량(25 ㎍/500 mg)의 80~180%" };
    const [bom] = buildShelf({ ...source, reports: { ...source.reports, records: [{ ...first, details }, ...others] } }).entries[0].makers;
    expect(bom.products.map(({ intake, amounts }) => [intake, amounts])).toEqual([
      [null, null],
      ["1일 1회, 1회 1정", [{ name: "비타민D", amount: "25 ㎍", per: "500 mg" }]],
    ]);
    // 빠뜨린 것이 있어도 볼 수 있게 신고한 글도 그대로 담아요.
    expect(bom.products.map(({ standards }) => standards)).toEqual([null, details.standards]);
  });

  it("맞는 회사인지 확인하지 않았으면 회사만 두고, 기록은 있어도 붙이지 않아요", () => {
    const none = { found: [], complete: false };
    const confirmations = { "1": { name: "끄덕담", makers: { L1: BOM } } };
    const [bom, dume] = buildShelf(input({ confirmations })).entries[0].makers;
    expect(bom.confirmed).toEqual({ by: "ai", product: "끄덕담 비타민D 1000", checkedOn: "2026-12-22" });
    expect(bom.recalls.found).toHaveLength(3);
    expect(dume).toMatchObject({ name: "두메찬식품", productCount: 1, confirmed: null, recalls: none, penalties: none });
    // 다른 이름에서 확인한 회사여도, 이 이름에서 확인하지 않았으면 붙이지 않아요.
    const other = { "2": { name: "느루핀", makers: { L1: BOM, L2: DUME } } };
    for (const maker of buildShelf(input({ confirmations: other })).entries[0].makers) {
      expect(maker).toMatchObject({ confirmed: null, recalls: none, penalties: none });
    }
  });

  it("근거로 본 신고가 자료에 없으면 확인하지 않은 것으로 돌아가요", () => {
    const makers = (product: string) => {
      const confirmations = { "1": { name: "끄덕담", makers: { L1: confirmed("봄눈재팜", product) } } };
      return buildShelf(input({ confirmations })).entries[0].makers[0];
    };
    expect(makers("끄덕담 비타민D 3000")).toMatchObject({ name: "봄눈재팜", confirmed: null, recalls: { found: [], complete: false } });
    // 그 회사의 신고여도 이 이름을 붙인 제품이 아니면 근거가 되지 않아요.
    expect(makers("봄눈재팜 비타민D")).toMatchObject({ confirmed: null });
    // 회사 이름이 그대로 순위에 올라 그 회사의 신고를 모두 보여 줄 때도, 이름을 붙인 제품만 근거가 돼요.
    const reports = { ...input().reports, records: [report("P1", "끄덕담 비타민D 1000", "끄덕담", "L1"), report("P2", "고함량 비타민D", "끄덕담", "L1")] };
    const own = (product: string) => {
      const confirmations = { "1": { name: "끄덕담", makers: { L1: confirmed("끄덕담", product) } } };
      return buildShelf(input({ reports, confirmations })).entries[0].makers[0];
    };
    expect(own("끄덕담 비타민D 1000")).toMatchObject({ by: "company", productCount: 2, confirmed: { product: "끄덕담 비타민D 1000" } });
    expect(own("고함량 비타민D").confirmed).toBeNull();
    // 띄어쓰기가 달라도 같은 이름으로 봐요.
    expect(makers("끄덕담비타민D1000").confirmed).not.toBeNull();
  });

  it("뺀 회사는 확인한 목록에 있어도 잇지 않아요", () => {
    const corrections = { "1": { name: "끄덕담", blocked: ["L1"] } };
    expect(buildShelf(input({ corrections })).entries[0].makers.map(({ name }) => name)).toEqual(["두메찬식품"]);
  });

  it("자료가 없으면 끝까지 찾아본 것으로 하지 않아요", () => {
    const shelf = buildShelf(input({ recalls: null, penalties: null }));
    expect(shelf.checked).toMatchObject({ recalls: null, penalties: null });
    expect(shelf.entries[0].makers[0]).toMatchObject({
      recalls: { found: [], complete: false },
      penalties: { found: [], complete: false },
    });
  });

  it("신고 자료를 끝까지 받았는지 모르면, 못 찾은 이름을 가릴 수 없는 것으로 둬요", () => {
    const { reports } = input();
    expect(buildShelf(input()).entries[1].unsure).toBeNull();
    const [found, missed] = buildShelf(input({ reports: { ...reports, complete: false } })).entries;
    expect(found.unsure).toBeNull();
    expect(missed.unsure).toBe("incomplete");
  });

  it("사람이 고친 것을 따라요", () => {
    const corrections = { "1": { name: "끄덕담", blocked: "all" as const } };
    expect(buildShelf(input({ corrections })).entries[0]).toMatchObject({ makers: [], unsure: "blocked" });
  });

  it("끝까지 받았는지 모르는 자료에서 찾은 것은 적고, 더 있을 수 있다고 남겨요", () => {
    const recalls = { ...input().recalls!, complete: false };
    const [bom, dume] = buildShelf(input({ recalls })).entries[0].makers;
    expect(bom.recalls).toMatchObject({ found: [{}, {}, {}], complete: false });
    expect(dume.recalls).toEqual({ found: [], complete: false });
  });

  it("인허가번호가 없는 회사는 그 회사의 기록을 찾아보지 못한 것으로 둬요", () => {
    const reports = { ...input().reports, records: [report("P1", "끄덕담 비타민D 1000", "봄눈재팜", null)] };
    const [maker] = buildShelf(input({ reports })).entries[0].makers;
    expect(maker).toMatchObject({ id: "name:봄눈재팜", penalties: { found: [], complete: false } });
    expect(maker.recalls).toMatchObject({ found: [{ about: "name" }], complete: false });
  });

  it("제품이 많으면 최근 것만 담고 수는 그대로 적어요", () => {
    const records = Array.from({ length: 9 }, (_, i) => report(`P${i}`, `끄덕담 비타민D ${i}`, "봄눈재팜", "L1", `2025-01-0${i + 1}`));
    const [maker] = buildShelf(input({ reports: { ...input().reports, records } })).entries[0].makers;
    expect(maker.productCount).toBe(9);
    expect(maker.products).toHaveLength(PRODUCTS_PER_MAKER);
    expect(maker.products[0].name).toBe("끄덕담 비타민D 8");
  });

  it("종류를 정하지 않으면 모든 제품을 봐요", () => {
    const shelf = buildShelf(input({ topic: { categoryKey: "k", name: "영양제", words: null, marks: [], questions: [] } }));
    expect(shelf.entries[0].makers.map((maker) => maker.name)).toContain("서릿골바이오");
  });
});

describe("확인한 목록", () => {
  it("날짜가 맞고, 근거로 본 제품과 회사가 적혀 있어요", () => {
    for (const { makers } of Object.values(CONFIRMED)) {
      for (const [license, { product, company, checkedOn }] of Object.entries(makers)) {
        expect(license).toMatch(/^\d{11}$/);
        expect([product.trim(), company.trim()], license).not.toContain("");
        expect(new Date(checkedOn).toISOString().slice(0, 10), company).toBe(checkedOn);
      }
    }
  });

  it("적어 둔 신고가 자료에 있으면 모두 그 이름의 것으로 이어져요", () => {
    const base = input();
    for (const [id, { name, makers }] of Object.entries(CONFIRMED)) {
      const filings = Object.entries(makers).map(([license, { product, company }], index) => report(`P${index}`, product, company, license));
      const shelf = buildShelf({
        ...base,
        topic: { ...base.topic, words: null },
        ranking: { ...base.ranking, rows: [{ id, slug: "x", name, rank: 1, previousRank: null }] },
        reports: { ...base.reports, records: filings },
        corrections: undefined,
        confirmations: undefined,
      });
      const linked = shelf.entries[0].makers.filter((maker) => maker.confirmed).map((maker) => maker.id);
      expect(linked.sort(), name).toEqual(Object.keys(makers).sort());
    }
  });
});

describe("신고 하나씩 확인한 이름", () => {
  // 실제 이름과 번호예요. 품목명에 브랜드가 없고 다른 회사가 신고해서, 규칙만으로는 가릴 수 없어요.
  const name = "고려은단 식물성 퓨어 알티지 오메가3";
  const filed = report("20040020006729", "식물성 퓨어 알티지 오메가3", "(주)서흥", "20040020006");
  const build = (more: Partial<ShelfInput> = {}) =>
    buildShelf(
      input({
        topic: { ...input().topic, name: "영양제", words: null },
        ranking: { ...input().ranking, rows: [{ id: "omega", slug: "omega", name, rank: 6, previousRank: null }] },
        reports: { ...input().reports, records: [filed, report("1", "고려은단 비타민C", "고려은단(주)", "20210010817"), report("20040020006111", "식물성 퓨어 알티지 오메가3 미니", "(주)서흥", "20040020006")] },
        recalls: { complete: true, checked: checked("2026-12-21"), records: [recall("R1", "서흥 다른 제품", "20040020006999", "20040020006", "2026-10-01")] },
        confirmations: {},
        ...more,
      }),
    ).entries[0];

  it("쟁반의 알과 같은 회사로 잇고, 기록까지 붙여요", () => {
    const { makers, unsure } = build();
    expect(unsure).toBeNull();
    expect(makers.map(({ id, productCount, confirmed }) => ({ id, productCount, confirmed }))).toEqual([
      { id: "20040020006", productCount: 1, confirmed: { by: "ai", product: "식물성 퓨어 알티지 오메가3", checkedOn: "2026-12-30" } },
    ]);
    expect(makers[0].recalls).toMatchObject({ complete: true, found: [{ about: "other", reportNo: "20040020006999" }] });
  });

  it("확인한 목록에 없으면 전처럼 가릴 수 없다고 해요", () => {
    expect(build({ checked: {} })).toMatchObject({ makers: [], unsure: "similar" });
  });
});
