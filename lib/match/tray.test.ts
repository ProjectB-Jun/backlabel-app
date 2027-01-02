import { describe, expect, it } from "vitest";
import { asWeekStart } from "@/lib/contracts";
import type { ProductReportRecord } from "@/lib/external/foodsafety/records";
import { sourceUrl } from "@/lib/genrank/source-url";
import { FILINGS_PER_NAME, answerCounts, buildTray, coverageOf, wantedNames, type QuestionInput, type TrayInput } from "./tray";

// 이름, 회사, 번호는 모두 지어낸 것이에요.
const WEEK = asWeekStart("2026-12-20");
const standards = (perDay: string) => `1) 성상: 연한 노란색 내용물을 함유한 투명한 타원형 연질캡슐\n2) EPA와 DHA의 합: 표시량(600 mg/${perDay})의 80~120%`;
const report = (reportNo: string, productName: string, businessName: string, licenseNo: string, more: Partial<ProductReportRecord["details"]> = {}) =>
  ({
    source: "시험 자료",
    recordId: reportNo,
    name: productName,
    maker: businessName,
    asOf: "2026-01-02",
    url: "https://example.com/data",
    urlKind: "dataset",
    service: "I0030",
    details: {
      reportNo,
      productName,
      businessName,
      licenseNo,
      permittedOn: "2026-01-02",
      functionalIngredients: null,
      intakeMethod: "1일 1회, 1회 2캡슐을",
      standards: standards("1 g"),
      ...more,
    },
  }) as unknown as ProductReportRecord;

const REPORTS = [
  report("1", "끄덕담 비타민D", "봄눈재팜", "20040020006"),
  report("2", "식물성 오메가3", "봄눈재팜", "20040020006"),
  report("3", "식물성 오메가3 미니", "봄눈재팜", "20040020006"),
  report("4", "식물성 오메가3", "다른회사", "20050011111"),
  report("5", "느루핀 알티지 오메가3 듀얼", "느루핀(주)", "20060022222"),
  report("6", "느루핀 알티지 오메가3 듀얼S", "느루핀(주)", "20060022222"),
];
const rows = [
  { id: "a", slug: "kkeudeokdam", name: "끄덕담", rank: 1, previousRank: null },
  { id: "b", slug: "kkeudeokdam-omega", name: "끄덕담 식물성 오메가3", rank: 2, previousRank: null },
  { id: "c", slug: "neurupin", name: "느루핀 알티지 오메가3 (듀얼 / 트리플)", rank: 3, previousRank: null },
  { id: "d", slug: "mark", name: "시험 인증", rank: 4, previousRank: null },
];
const question: QuestionInput = {
  weekStart: WEEK,
  slug: "best-omega3",
  text: "오메가3 추천해 줘",
  sourceUrl: sourceUrl("question", "best-omega3"),
  models: [
    { id: "m1", name: "AI 하나" },
    { id: "m2", name: "AI 둘" },
  ],
  answers: [
    { model: "m1", text: "하루 2캡슐을 드세요.", names: [{ id: "b", slug: "kkeudeokdam-omega", name: "끄덕담 식물성 오메가3" }] },
    { model: "m2", text: "캡슐이 작은 제품이에요.", names: [{ id: "e", slug: "nobody", name: "아무도모름" }, { id: "b", slug: "kkeudeokdam-omega", name: "끄덕담 식물성 오메가3" }] },
  ],
};
const input = (more: Partial<TrayInput> = {}): TrayInput => ({
  topic: { categoryKey: "k", name: "영양제", words: null, marks: ["시험 인증"], questions: [] },
  ranking: { weekStart: WEEK, fetchedAt: "2026-12-21T01:00:00.000Z", category: { key: "k", name: "시험 영양제" }, rows },
  questions: [question],
  reports: { records: REPORTS, complete: true, checked: { source: "시험 자료", url: "https://example.com/data", asOf: "2026-12-21" } },
  sourceUrl,
  builtAt: "2026-12-22T00:00:00.000Z",
  inputs: "x",
  corrections: {},
  ...more,
});

describe("쟁반 만들기", () => {
  const tray = buildTray(input());
  const linksOf = (id: string) => tray.names.find((name) => name.id === id)?.filings.map(({ reportNo, link }) => `${reportNo}:${link}`);

  it("순위의 이름이 먼저이고, 질문의 답에만 나온 이름을 뒤에 더해요. 인증 표시는 빼요", () => {
    expect(tray.names.map(({ id, rank }) => [id, rank])).toEqual([["a", 1], ["b", 2], ["c", 3], ["e", null]]);
  });

  it("브랜드를 떼고 신고한 이름이 흔한 말뿐이면, 확인해 둔 신고만 같은 이름으로 봐요", () => {
    // 봄눈재팜이 다른 브랜드의 "식물성 오메가3"도 만들 수 있어서, 이름만으로는 끄덕담의 것인지 몰라요.
    expect(linksOf("b")?.toSorted()).toEqual(["2:similar", "3:similar"]);
    const built = (product: string) =>
      buildTray(input({ checked: { "2": { product, checkedOn: "2026-12-30", why: "시험" } } })).names.find(({ id }) => id === "b")?.filings.map(({ reportNo, link }) => `${reportNo}:${link}`);
    expect(built("끄덕담 식물성 오메가3")).toEqual(["2:same", "3:similar"]);
    expect(built("두루밍 식물성 오메가3")?.toSorted()).toEqual(["2:similar", "3:similar"]);
  });

  it("브랜드를 떼고 신고한 이름에 이 제품만의 말이 있으면, 그 브랜드의 제품을 신고해 온 회사일 때만 같은 이름으로 봐요", () => {
    const records = [REPORTS[0], report("7", "식물성 오메가3 쁘띠", "봄눈재팜", "20040020006"), report("8", "식물성 오메가3 쁘띠", "다른회사", "20050011111")];
    const named = [rows[0], { ...rows[1], name: "끄덕담 식물성 오메가3 쁘띠" }];
    const built = buildTray(input({ questions: [], ranking: { ...input().ranking, rows: named }, reports: { ...input().reports, records } }));
    expect(built.names[1].filings.map(({ reportNo, link }) => `${reportNo}:${link}`)).toEqual(["7:same"]);
  });

  it("브랜드만 말한 이름에는 그 브랜드로 신고한 제품이라고 적어요", () => {
    expect(linksOf("a")).toEqual(["1:brand"]);
  });

  it("괄호 속 하위 제품과 똑같은 신고만 같은 이름이고, 한 글자라도 더 붙으면 비슷한 이름이에요", () => {
    expect(wantedNames("느루핀 알티지 오메가3 (듀얼 / 트리플)")).toEqual(["느루핀 알티지 오메가3", "느루핀 알티지 오메가3 듀얼", "느루핀 알티지 오메가3 트리플"]);
    expect(linksOf("c")).toEqual(["5:same", "6:similar"]);
  });

  it("어느 질문에서 어느 AI가 말했는지 담아요", () => {
    expect(tray.names[1].said).toEqual([{ question: "best-omega3", models: ["AI 하나", "AI 둘"] }]);
    expect(tray.names[0].said).toEqual([]);
  });

  it("답의 글은 담지 않고, 크기와 알 수를 말한 자리만 짧게 담아요", () => {
    expect(tray.questions[0].answers).toEqual([
      { model: "m1", modelName: "AI 하나", names: 1, size: null, count: "하루 2캡슐을 드세요.", length: null, swallow: null, record: null },
      { model: "m2", modelName: "AI 둘", names: 2, size: "캡슐이 작은 제품이에요.", count: null, length: null, swallow: null, record: null },
    ]);
  });

  it("종류마다 말한 답을 세고, 예전에 만든 파일에서 세지 않은 종류는 0이 아니라 null이에요", () => {
    expect(answerCounts(tray)).toEqual({ answers: 2, size: 1, count: 1, length: 0, swallow: 0, record: 0 });
    const old = tray.questions.map((question) => ({ ...question, answers: question.answers.map(({ model, modelName, names, size, count }) => ({ model, modelName, names, size, count })) }));
    expect(answerCounts({ questions: old })).toEqual({ answers: 2, size: 1, count: 1, length: null, swallow: null, record: null });
  });

  it("이름마다 담는 신고 수를 넘지 않고, 알을 그릴 수 있는 신고를 먼저 골라요", () => {
    const many = Array.from({ length: 9 }, (_, index) =>
      report(`m${index}`, `끄덕담 비타민${index}`, "봄눈재팜", "20040020006", index < 7 ? { intakeMethod: null } : {}),
    );
    const built = buildTray(input({ reports: { ...input().reports, records: many } }));
    const { filings } = built.names[0];
    expect(filings).toHaveLength(FILINGS_PER_NAME);
    expect(filings.slice(0, 2).map(({ reportNo }) => reportNo)).toEqual(["m8", "m7"]);
  });

  it("잇지 않기로 한 이름에는 신고를 붙이지 않아요", () => {
    const built = buildTray(input({ corrections: { b: { name: "끄덕담 식물성 오메가3", blocked: "all" } } }));
    expect(built.names.find(({ id }) => id === "b")?.filings).toEqual([]);
  });
});

describe("신고를 몇 건이나 읽는지 세기", () => {
  it("읽은 수와 읽지 못한 까닭을 더하면 모두예요", () => {
    const records = [
      report("1", "가", "봄눈재팜", "1"),
      report("2", "나", "봄눈재팜", "1", { intakeMethod: "1일 1회, 1회 2캡슐(1,000 mg)을" }),
      report("3", "다", "봄눈재팜", "1", { intakeMethod: null }),
      report("4", "라", "봄눈재팜", "1", { standards: "1) 성상: 흰색의 분말" }),
      report("5", "마", "봄눈재팜", "1", { intakeMethod: undefined, standards: undefined }),
    ];
    expect(coverageOf(records)).toEqual({ total: 5, read: 1, matched: 1, label: { daily: 1, other: 0 }, unread: { split: 1, count: 2, powder: 1 } });
  });
});
