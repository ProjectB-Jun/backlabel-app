import { describe, expect, it } from "vitest";
import { readLook, tonesOf } from "./look";
import { sizeOf } from "./size";
import { coinSprite, pillSprite, spritePaths } from "./sprite";

describe("성상에서 생김새 읽기", () => {
  it.each([
    ["황갈색의 타원형 제피정제", "tablet-oblong", "brown", "plain"],
    ["밝은 회색의 장타원형 제피정제", "tablet-oblong", "gray", "light"],
    ["연한 노란 분홍색의 장방형 제피정제", "tablet-oblong", "pink", "light"],
    ["흰색의 원형 정제", "tablet-round", "white", "plain"],
    ["주황의 점도가 있는 내용물을 함유한 빨강의 타원형 연질캡슐", "oval", "red", "plain"],
    ["노란 회색의 분말을 함유한 하부 흑색 MBP로 인쇄된 하얀색의 경질캡슐", "hard", "white", "plain"],
    ["진한 갈색의 액상", "liquid", "brown", "deep"],
    ["흰노랑색의 분말", "powder", "cream", "plain"],
  ])("%s", (sentence, form, color, tone) => {
    expect(readLook(sentence)).toMatchObject({ form, color, tone, known: true });
  });

  it.each([
    ["반점", "미황색 바탕에 갈색 반점이 있는 장방형 정제", "tablet-oblong", "cream"],
    ["반점", "흰색 바탕에 노란색 반점이 있는 타원형 정제", "tablet-oblong", "white"],
    ["향", "흰색의 원형 츄어블정으로 오렌지향", "tablet-round", "white"],
    ["향", "흰색의 녹차향이 나는 원형 정제", "tablet-round", "white"],
    ["속", "분홍색으로 코팅된 내부가 흰색인 원형 정제", "tablet-round", "pink"],
    ["담긴 내용물", "빨간색의 불투명한 연질캡슐에 담긴 암갈색의 내용물", "oval", "red"],
    ["담긴 가루", "미황색의 분말을 충전한 백색 캡슐", "hard", "white"],
  ])("눈에 보이지 않는 %s의 색은 보지 않아요: %s", (_, sentence, form, color) => {
    expect(readLook(sentence)).toMatchObject({ form, color, known: true });
  });

  it("불투명한 캡슐은 비치지 않아요. 투명하거나 반투명한 껍질만 비쳐요", () => {
    const clear = (sentence: string) => readLook(sentence)?.clear;
    expect(clear("흰색의 불투명한 타원형 연질캡슐")).toBe(false);
    expect(clear("연한 노란색 내용물을 함유한 갈색의 불투명한 타원형 연질캡슐")).toBe(false);
    expect(clear("연한 노란색 내용물을 함유한 갈색의 반투명한 타원형 연질캡슐")).toBe(true);
    expect(clear("무색 투명한 타원형 연질캡슐에 충전된 노란색 유상 내용물")).toBe(true);
  });

  it("두 통의 색이 다른 캡슐은 윗통 색을 따로 둬요", () => {
    expect(readLook("흰색 분말을 함유한 상부 빨강색 하부 노랑색 경질캡슐")).toMatchObject({ form: "hard", color: "yellow", cap: "red" });
  });

  it("색을 모르면 모른다고 하고, 모양을 모르면 null이에요", () => {
    expect(readLook("고유의 색택과 향미가 있는 타원형 정제")).toMatchObject({ known: false, color: "gray" });
    expect(readLook("고유의 색택과 향미가 있고 이미, 이취가 없어야 한다")).toBeNull();
  });

  it("연한 색은 바탕이 더 밝아요", () => {
    expect(tonesOf("yellow", "light").b).not.toBe(tonesOf("yellow").b);
    expect(tonesOf("yellow", "light").b).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("크기 어림", () => {
  it.each([
    ["oval", 400, 16.0, 8.6, 14.5, 18.0],
    ["oval", 520, 17.2, 9.3, 15.7, 19.4],
    ["oblong", 800, 22.7, 8.7, 20.5, 26.0],
    ["oblong", 1202, 25.6, 9.9, 23.2, 29.3],
  ] as const)("%s %d mg", (form, mg, length, width, min, max) => {
    const size = sizeOf(form, mg);
    expect([size.length, size.width, size.min, size.max].map((value) => Math.round(value * 10) / 10)).toEqual([length, width, min, max]);
  });

  it("무거울수록 길고, 가운데 값은 범위 안에 있어요", () => {
    for (const form of ["oval", "oblong", "round", "hard", "tablet-round", "tablet-oblong"] as const) {
      const sizes = [150, 400, 900].map((mg) => sizeOf(form, mg));
      expect(sizes[0].length).toBeLessThan(sizes[2].length);
      for (const { length, min, max } of sizes) {
        expect(min).toBeLessThanOrEqual(length);
        expect(max).toBeGreaterThanOrEqual(length);
      }
    }
  });
});

describe("도트 그림", () => {
  it("한 칸이 1mm예요", () => {
    const sprite = pillSprite({ form: "oblong", length: 25.6, width: 9.8 });
    expect([sprite[0].length, sprite.length]).toEqual([26, 10]);
    expect(coinSprite()).toHaveLength(27);
  });

  it("같은 신고는 늘 같은 그림이고, 눌러 만든 알의 점은 신고마다 달라요", () => {
    const draw = (seed: string) => pillSprite({ form: "tablet-oblong", length: 19, width: 9, seed });
    expect(draw("1")).toEqual(draw("1"));
    expect(draw("1")).not.toEqual(draw("2"));
  });

  it("칸을 빠짐없이 한 번씩 그려요", () => {
    const sprite = pillSprite({ form: "hard", length: 18, width: 6.4 });
    const cells = spritePaths(sprite).flatMap(({ d }) => [...d.matchAll(/h(\d+)v1/g)].map(([, run]) => Number(run)));
    expect(cells.reduce((sum, run) => sum + run, 0)).toBe(sprite.join("").replaceAll(".", "").length);
  });
});
