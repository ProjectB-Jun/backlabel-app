import { describe, expect, it } from "vitest";
import { ownRecallText, pillRecordText } from "@/components/pill/record";
import { BOTTLE_COPY } from "@/lib/copy";
import type { Shelf, ShelfMaker, ShelfRecall } from "@/lib/contracts";
import { pillRecords, showsFiler } from "./pill-records";

// 이름, 회사, 번호는 모두 지어낸 것이에요.
const PILL = { reportNo: "20990000001007", name: "끄덕담 오메가3", company: "(주)봄눈재팜" };
const recall = (recordId: string, reportNo: string | null | undefined, productName: string) => ({ about: "other", reportNo, productName, reason: null, grade: null, evidence: { recordId } }) as unknown as ShelfRecall;
const maker = (more: Partial<ShelfMaker> = {}): ShelfMaker =>
  ({ id: "20990000001", name: "봄눈재팜", by: "product", confirmed: { by: "ai", product: null, checkedOn: "2026-12-30" }, recalls: { found: [], complete: true }, penalties: { found: [], complete: true }, ...more }) as unknown as ShelfMaker;
const shelf = (entries: Record<string, ShelfMaker[]>) => ({ entries: Object.entries(entries).map(([slug, makers]) => ({ slug, makers })) }) as unknown as Shelf;
const found = (...recalls: ShelfRecall[]) => maker({ recalls: { found: recalls, complete: true } });
const text = (value: Shelf | null, pill = PILL) => pillRecordText(pillRecords(pill, "kkeudeokdam", value)).text;

describe("알 옆의 회사 기록", () => {
  it("같은 회사의 다른 제품이 회수된 것을 이 알의 회수라고 하지 않아요", () => {
    expect(text(shelf({ kkeudeokdam: [found(recall("1", "20990000001003", "봄눈 도라지차"))] }))).toBe("다른 제품 회수 1건");
    expect(text(shelf({ kkeudeokdam: [found(recall("1", PILL.reportNo, "끄덕담 오메가3"), recall("2", "20990000001003", "봄눈 도라지차"))] }))).toBe("이 제품 회수 1건, 다른 제품 회수 1건");
  });

  it("번호로 가릴 수 없으면 다른 제품이라고도 하지 않아요", () => {
    // 번호 칸이 없던 때의 선반 파일, 번호가 비었거나 자리만 채운 회수, 이름은 같은데 번호가 다른 회수.
    for (const unsure of [recall("1", undefined, "끄덕담 오메가3"), recall("1", null, "끄덕담 오메가3"), recall("1", "0", "끄덕담 오메가3"), recall("1", null, "봄눈 도라지차"), recall("1", "20990000001003", "끄덕담 오메가3")]) {
      expect(text(shelf({ kkeudeokdam: [found(unsure)] }))).toBe("회사 회수 1건");
    }
    // 이 이름의 회사 화면이 이 이름의 제품이라고 적은 회수. 다른 이름의 화면에서 온 것이면 상관없어요.
    const named = { ...recall("1", "20990000001003", "끄덕담 오메가3 60캡슐"), about: "name" } as ShelfRecall;
    expect(text(shelf({ kkeudeokdam: [found(named)] }))).toBe("회사 회수 1건");
    expect(text(shelf({ neurupin: [found(named)] }))).toBe("다른 제품 회수 1건");
  });

  it("찾아보고 없는 것, 끝까지 확인하지 못한 것, 찾아보지 않은 것을 다른 말로 적어요", () => {
    expect(text(shelf({ kkeudeokdam: [maker()] }))).toBe(BOTTLE_COPY.none);
    expect(text(shelf({ kkeudeokdam: [maker({ recalls: { found: [], complete: false } })] }))).toBe(BOTTLE_COPY.unknown);
    expect(text(shelf({ kkeudeokdam: [maker({ confirmed: null })] }))).toBe(BOTTLE_COPY.waiting);
    expect(text(shelf({ kkeudeokdam: [] }))).toBe(BOTTLE_COPY.beforeSearch);
    expect(text(null)).toBe(BOTTLE_COPY.unknown);
  });

  it("순위에 없는 이름의 알도 그 회사를 다른 이름으로 찾아봤으면 기록을 적고, 두 이름에 함께 있는 회수는 한 번만 세요", () => {
    const same = found(recall("1", "20990000001003", "봄눈 도라지차"));
    expect(text(shelf({ neurupin: [same], duruming: [same] }))).toBe("다른 제품 회수 1건");
    // 그 이름의 회사 화면이 "확인 전"이면 알 옆에서도 같은 말을 해요.
    expect(text(shelf({ kkeudeokdam: [maker({ confirmed: null })], neurupin: [same] }))).toBe(BOTTLE_COPY.waiting);
  });

  it("인허가번호와 업소명이 모두 같을 때만 같은 회사로 봐요", () => {
    const others = shelf({ kkeudeokdam: [found(recall("1", null, "봄눈 도라지차"))] });
    for (const pill of [{ ...PILL, reportNo: "20990000002007" }, { ...PILL, company: "다른회사" }, { ...PILL, company: null }]) {
      expect(pillRecords(pill as typeof PILL, "kkeudeokdam", others)).toBe("unsearched");
    }
    expect(pillRecords(PILL, "kkeudeokdam", shelf({ kkeudeokdam: [maker({ id: "name:봄눈재팜" })] }))).toBe("unsearched");
  });

  it("행정처분은 회사의 것이라고 적어요", () => {
    const penalties = { found: [{ evidence: { recordId: "p" } }], complete: true } as unknown as ShelfMaker["penalties"];
    expect(text(shelf({ kkeudeokdam: [maker({ penalties })] }))).toBe("회사 처분 1건");
  });

  it("약국 카드에는 이 제품의 회수만 적고, 가릴 수 없으면 없다고도 하지 않아요", () => {
    const card = (value: Shelf | null) => ownRecallText(pillRecords(PILL, "kkeudeokdam", value));
    const own = recall("1", PILL.reportNo, "끄덕담 오메가3");
    const other = recall("2", "20990000001003", "봄눈 도라지차");
    const unsure = recall("3", null, "봄눈 도라지차");
    const penalties = { found: [{ evidence: { recordId: "p" } }], complete: false } as unknown as ShelfMaker["penalties"];
    expect(card(shelf({ kkeudeokdam: [found(own, other, unsure)] }))).toBe("회수 1건");
    expect(card(shelf({ kkeudeokdam: [{ ...found(other), penalties }] }))).toBe(BOTTLE_COPY.none);
    expect(card(shelf({ kkeudeokdam: [found(other, unsure)] }))).toBeNull();
    expect(card(shelf({ kkeudeokdam: [maker({ recalls: { found: [], complete: false } })] }))).toBe(BOTTLE_COPY.unknown);
    expect(card(shelf({ kkeudeokdam: [] }))).toBe(BOTTLE_COPY.beforeSearch);
  });

  it("그 회사가 정말 나오는 화면에만 길을 걸어요", () => {
    expect(showsFiler(PILL, "kkeudeokdam", shelf({ kkeudeokdam: [maker({ confirmed: null })] }))).toBe(true);
    expect(showsFiler(PILL, "kkeudeokdam", shelf({ kkeudeokdam: [], neurupin: [maker()] }))).toBe(false);
    expect(showsFiler(PILL, "kkeudeokdam", null)).toBe(false);
  });
});
