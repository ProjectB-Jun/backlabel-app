import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { sampleTray } from "@/tests/e2e/data/make-tray";
import type { PillItem } from "@/components/pill/types";
import { countedQuestions, missingItems, openingOf, pillHrefs, pillItems, readTrayAt, sentPills, trayHref, trayOrder } from "./tray-view";
import { HOME_TOPIC } from "@/lib/contracts";
import type { ProductReportRecord } from "@/lib/external/foodsafety/records";
import { sourceUrl } from "@/lib/genrank/source-url";
import { buildTray } from "@/lib/match/tray";
import { kindCounts, readPills, pillsCode } from "@/lib/pill";

const FILE = join(__dirname, "../tests/e2e/data/tray/v1/home.json");
const tray = sampleTray();
const items = pillItems(tray);

describe("예시 쟁반", () => {
  it("파일이 잇는 코드로 만든 것과 같아요. 자료를 바꿨으면 UPDATE_SAMPLE=1을 주고 돌려요", () => {
    const made = `${JSON.stringify(tray, null, 1)}\n`;
    if (process.env.UPDATE_SAMPLE === "1") {
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(FILE, made);
    }
    expect(readFileSync(FILE, "utf8")).toBe(made);
  });

  it("하루 양이 같은 두 제품을 맨 앞에 놓아요. 이름이 똑같은 신고끼리만 견줘요", () => {
    const opening = openingOf(items, kindCounts(items));
    expect(opening).toMatchObject({
      kind: "pair",
      light: { reportNo: "20990000002002", mg: 400, perDay: 2 },
      heavy: { reportNo: "20990000002001", mg: 800, perDay: 1 },
      pair: { ratio: 2, amount: { key: "omega3", mg: 600 } },
    });
    // 두루밍 미니(300mg)는 하루 양이 같지만 AI가 브랜드만 말해서 배수에 넣지 않아요.
    expect(items.find(({ reportNo }) => reportNo === "20990000003001")).toMatchObject({ link: "brand", mg: 300 });
  });

  it("확인해 둔 두 신고는 이름이 똑같은 것으로 이어지고, 알 무게가 2배예요", () => {
    // 신고한 글은 2026년 12월 30일에 식품안전나라에서 읽은 것이에요(정답표는 lib/pill/read.test.ts). 회사와 인허가번호는 시험 값이에요.
    const look = (shape: string) => `(1) 성상 : 연한 노란색의 내용물을 함유한 연한 갈색의 반투명한 ${shape} 연질캡슐 (2) EPA와 DHA의 합 : 표시량(600 mg/0.8 g)의 80%~120%`;
    const filed = [
      ["1", "고려은단 비타민D", "1일 1회, 1회 1정을", "1) 성상: 흰색의 원형 정제"],
      ["20040020006729", "식물성 퓨어 알티지 오메가3", "1일 1회, 1회 1캡슐을", look("장방형")],
      ["200400200061910", "식물성 퓨어 알티지 오메가3 이지", "1일 1회, 1회 2캡슐을", look("타원형")],
    ].map(([reportNo, productName, intakeMethod, standards]) => ({
      details: { reportNo, productName, businessName: "시험회사", licenseNo: "20040020006", permittedOn: "2024-01-02", functionalIngredients: null, intakeMethod, standards },
    })) as unknown as ProductReportRecord[];
    const said = ["고려은단", "고려은단 식물성 퓨어 알티지 오메가3", "고려은단 식물성 퓨어 알티지 오메가3 이지"];
    const built = buildTray({
      topic: { ...HOME_TOPIC, marks: [], questions: [] },
      ranking: { weekStart: tray.weekStart, fetchedAt: tray.fetchedAt, category: tray.category, rows: said.map((name, at) => ({ id: `n${at}`, slug: `n${at}`, name, rank: at + 1, previousRank: null })) },
      questions: [],
      reports: { records: filed, complete: true, checked: tray.reports },
      sourceUrl,
      builtAt: tray.builtAt,
      inputs: "x",
    });
    const real = pillItems(built);
    expect(openingOf(real, kindCounts(real))).toMatchObject({ kind: "pair", light: { reportNo: "200400200061910", mg: 400 }, heavy: { reportNo: "20040020006729", mg: 800 }, pair: { ratio: 2 } });
  });

  it("견줄 짝이 없으면 종류 안에서 가장 짧은 것과 긴 것을 놓고, 배수를 말하지 않아요", () => {
    const rest = items.filter(({ reportNo }) => !["20990000002001", "20990000002002"].includes(reportNo));
    expect(openingOf(rest, kindCounts(rest))).toMatchObject({ kind: "pick", topic: "omega3", loose: true });
    expect(openingOf([], [])).toBeNull();
  });

  it("알이 하나라도 있으면 언제나 무언가를 놓아요: 종류마다 하나, 하나뿐, 길이가 모두 같음, 그 밖만 여럿", () => {
    const open = (some: PillItem[]) => openingOf(some, kindCounts(some));
    const [omega, vitamin, multi] = (["omega3", "vitamin-c", "multi"] as const).map((kind) => items.find((item) => item.kind === kind)!);
    const mixed = open([omega, vitamin, multi]);
    expect(mixed).toMatchObject({ kind: "pick", topic: null });
    expect(mixed!.light!.length).toBeLessThanOrEqual(mixed!.heavy.length);
    expect(open([omega])).toMatchObject({ kind: "pick", topic: null, light: null, heavy: omega });
    const twin = { ...vitamin, reportNo: "20990990000001" };
    expect(open([vitamin, twin])).toMatchObject({ topic: "vitamin-c", light: vitamin, heavy: twin });
    // "그 밖"은 종류의 이름이 아니라서 제목에 쓰지 않아요.
    expect(open([{ ...vitamin, kind: "other", daily: [] }, { ...multi, kind: "other", daily: [] }])).toMatchObject({ topic: null });
  });
});

describe("쟁반의 주소", () => {
  const kinds = kindCounts(items);

  it("종류와 쪽이 주소에 남고, 같은 화면의 주소는 하나뿐이에요", () => {
    const places = [
      [[], { kind: null, page: 1 }, "/pills"],
      [["all", "2"], { kind: null, page: 2 }, "/pills/all/2"],
      [["omega3"], { kind: "omega3", page: 1 }, "/pills/omega3"],
      [["omega3", "2"], { kind: "omega3", page: 2 }, "/pills/omega3/2"],
    ] as const;
    for (const [segments, at, href] of places) {
      expect(readTrayAt(segments, kinds), href).toEqual(at);
      expect(trayHref(at)).toBe(href);
    }
    for (const wrong of [["all"], ["all", "1"], ["omega3", "1"], ["omega3", "0"], ["omega3", "x"], ["ginseng"], ["nope"], ["omega3", "2", "3"]]) {
      expect(readTrayAt(wrong, kinds), wrong.join("/")).toBeNull();
    }
  });

  it("모두 볼 때는 제목이 말하는 두 알을 맨 앞에, 한 종류는 짧은 알부터 놓아요", () => {
    const opening = openingOf(items, kinds)!;
    const all = trayOrder(items, null, opening);
    expect(all.slice(0, 2).map(({ reportNo }) => reportNo)).toEqual(["20990000002002", "20990000002001"]);
    expect(new Set(all).size).toBe(items.length);
    const omega = trayOrder(items, "omega3", opening).map(({ length }) => length);
    expect(omega).toHaveLength(6);
    expect(omega).toEqual([...omega].sort((a, b) => a - b));
  });

  it("약통의 이름마다 이름이 가장 잘 맞는 알로 이어요", () => {
    const hrefs = pillHrefs(tray);
    for (const [said, href] of hrefs) {
      const best = items.find((item) => item.said === said)!;
      expect(href).toBe(`/pill/${best.reportNo}`);
      if (items.some((item) => item.said === said && item.link === "same")) expect(best.link).toBe("same");
    }
    expect(hrefs.has("Moru Nuvo Ultimate Omega")).toBe(false);
  });
});

describe("쟁반을 화면 값으로", () => {
  it("한 신고는 한 번만 놓고, 말한 AI와 질문을 함께 적어요", () => {
    expect(new Set(items.map(({ reportNo }) => reportNo)).size).toBe(items.length);
    expect(items.find(({ reportNo }) => reportNo === "20990000002001")).toMatchObject({ link: "same", models: ["가나 AI", "다라 AI"] });
  });

  it("알을 그리지 못한 이름은 까닭을 붙여요. 신고를 못 찾은 것과 가루나 액을 나눠요", () => {
    expect(missingItems(tray).map(({ said, reason }) => [said, reason])).toEqual([
      ["Moru Nuvo Ultimate Omega", null],
      ["포슬담 홍삼정", "liquid"],
    ]);
  });

  it("AI의 답에서 크기를 말한 답을 세고 그 자리를 옮겨요", () => {
    const [first, second] = countedQuestions(tray);
    expect(first).toMatchObject({ total: 3, size: 1, count: 1 });
    expect(first.quotes[0].text).toContain("삼키기");
    expect(second).toMatchObject({ total: 2, size: 0, count: 0, quotes: [] });
    // 길이나 회수를 말한 자리도 보여 줘요. 같은 글은 한 번만이에요.
    const [answer] = tray.questions[0].answers;
    const said = { ...answer, size: "캡슐 길이 12mm", length: "캡슐 길이 12mm", record: "회수된 적" };
    const [only] = countedQuestions({ ...tray, questions: [{ ...tray.questions[0], answers: [said] }] });
    expect(only.quotes.map(({ text }) => text)).toEqual(["캡슐 길이 12mm", "회수된 적"]);
  });

  it("보낸 링크의 알은 쟁반에서 빠진 뒤에도 그려요. 그때는 이름만 비어요", () => {
    const sent = readPills(pillsCode([items[0], { ...items[0], reportNo: "20990990000001" }]))!;
    expect(sentPills(sent, tray).map(({ name }) => name)).toEqual([items[0].name, null]);
    expect(sentPills(sent, null).every(({ name, mg }) => name === null && mg === Math.round(items[0].mg))).toBe(true);
  });
});
