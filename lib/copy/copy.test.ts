import { describe, expect, it } from "vitest";
import { asWeekStart } from "@/lib/contracts";
import * as copy from "./index";
import { findCopyProblems } from "./rules";

type CopyTree = string | ((...args: never[]) => string) | { readonly [key: string]: CopyTree };

/** 문구 모음의 모든 글을 꺼내요. 함수는 숫자와 날짜 글 두 가지로 불러 봐요. 쟁반의 글은 여러 숫자를 셈해서 숫자로만 불러요. */
function collect(tree: CopyTree, path: string, out: Array<[string, string]>): void {
  if (tree === "") return;
  if (typeof tree === "string") {
    out.push([path, tree]);
  } else if (typeof tree === "function") {
    const fn = tree as (...args: unknown[]) => string;
    if (/^(TRAY|HOW)_COPY/.test(path)) return void out.push([`${path}(3, 2, 2)`, fn(3, 2, 2)]);
    out.push([`${path}(3)`, fn(3, "2026년 12월 20일")]);
    out.push([`${path}(글)`, fn("12월 20일 주", "2026년 12월 20일")]);
  } else if (tree !== null && typeof tree === "object") {
    for (const [key, value] of Object.entries(tree)) collect(value, `${path}.${key}`, out);
  }
}

const COPY_GROUPS = {
  SITE_COPY: copy.SITE_COPY,
  SOURCE_COPY: copy.SOURCE_COPY,
  STATUS_COPY: copy.STATUS_COPY,
  CHANGE_COPY: copy.CHANGE_COPY,
  BOTTLE_COPY: copy.BOTTLE_COPY,
  HOME_COPY: copy.HOME_COPY,
  BRAND_COPY: copy.BRAND_COPY,
  ASK_COPY: copy.ASK_COPY,
  HOW_COPY: copy.HOW_COPY,
  PHONES_COPY: copy.PHONES_COPY,
  TRAY_STATUS_COPY: copy.TRAY_STATUS_COPY,
  // 목록이나 알을 받는 글 세 가지는 값을 넣어서 봐요.
  TRAY_COPY: {
    ...copy.TRAY_COPY,
    list: { ...copy.TRAY_COPY.list, daily: "" },
    board: { ...copy.TRAY_COPY.board, pairLead: copy.TRAY_COPY.board.pairLead("오메가3", 600, { mg: 400, perDay: 2 }, { mg: 800, perDay: 1 }) },
    answers: { ...copy.TRAY_COPY.answers, pair: copy.TRAY_COPY.answers.pair("오메가3", 2, { perDay: 2 }, { perDay: 1 }) },
  },
} as unknown as Record<string, CopyTree>;

describe("화면 문구 모음", () => {
  const texts: Array<[string, string]> = [];
  for (const [name, group] of Object.entries(COPY_GROUPS)) collect(group, name, texts);

  it("문구가 하나 이상 있어요", () => {
    expect(texts.length).toBeGreaterThan(20);
  });

  it.each(texts)("%s: 빈말, 빈 칸, 예시 문구, 이모지, 순위 과장, 깎아내리기가 없어요", (_path, text) => {
    expect(findCopyProblems(text)).toEqual([]);
  });

  it("목록을 받는 글도 규칙을 지켜요", () => {
    const { daily } = copy.TRAY_COPY.list;
    expect(daily([{ name: "EPA와 DHA", mg: 600 }])).toBe("하루 EPA와 DHA 600mg");
    expect(copy.TRAY_COPY.board.pairLead("오메가3", 600, { mg: 400, perDay: 2 }, { mg: 800, perDay: 1 })).toBe("맨 앞의 두 알은 하루 오메가3 600mg으로 같아요. 하나는 400mg짜리 두 알, 하나는 800mg짜리 한 알이에요.");
    const { pair } = copy.TRAY_COPY.answers;
    expect(pair("오메가3", 1.9, { perDay: 2 }, { perDay: 1 })).toBe("신고를 보면 차이가 나요. 하루 오메가3 양이 같은 두 제품도 알 하나의 무게는 1.9배예요. 하나는 하루 두 알, 하나는 한 알이에요.");
    expect(pair("오메가3", 1.5, { perDay: 1 }, { perDay: 1 })).toMatch(/1\.5배예요\. 둘 다 하루 한 알이에요\.$/);
  });

  it("알의 크기는 언제나 “약”을 붙이고, 길이와 폭이 다른 것을 모두 적어요", () => {
    expect(copy.aboutMm(23.4)).toBe("약 23mm");
    expect(copy.aboutSize(23.4, 9.1)).toBe("길이 약 23mm, 폭 약 9mm");
    expect(copy.aboutSize(15.6, 15.6)).toBe("지름 약 16mm");
    const { diff } = copy.TRAY_COPY.list;
    expect(diff(0, 0)).toBe("비슷해요");
    expect(diff(6.2, 0)).toBe("약 6mm 더 길어요");
    expect(diff(-3, 0)).toBe("약 3mm 더 짧아요");
    expect(diff(0, 2)).toBe("폭이 약 2mm 더 넓어요");
    expect(diff(-2.4, 7.1)).toBe("약 2mm 더 짧고, 폭은 약 7mm 더 넓어요");
    expect([1, 2, 11].map(copy.pillsText)).toEqual(["한 알", "두 알", "11알"]);
  });

  it('출처 표기는 "출처: GenRank.com" 그대로예요', () => {
    expect(copy.SOURCE_COPY.label).toBe("출처: GenRank.com");
    expect(copy.SITE_COPY.footer.source).toBe("출처: GenRank.com");
  });

  it("바닥글은 AI 추천 순위가 품질이나 판매 순위가 아니라고 알려요", () => {
    expect(copy.SITE_COPY.footer.rankMeaning).toContain("AI");
    expect(copy.SITE_COPY.footer.rankMeaning).toContain("아니에요");
  });
});

describe("문구 규칙 검사", () => {
  it("규칙에 어긋난 글을 잡아요", () => {
    expect(findCopyProblems("")).toHaveLength(1);
    expect(findCopyProblems("AI 기반 인사이트를 한눈에")).toHaveLength(3);
    expect(findCopyProblems("예시 문구입니다")).not.toEqual([]);
    expect(findCopyProblems("{name}님")).not.toEqual([]);
    expect(findCopyProblems("이번 주 판매 1위 브랜드")).not.toEqual([]);
    expect(findCopyProblems("최악의 브랜드")).not.toEqual([]);
    expect(findCopyProblems("추천 순위 \u{1F525}")).not.toEqual([]);
    expect(findCopyProblems("AI-powered insights at a glance")).toHaveLength(3);
    expect(findCopyProblems("GenRank.com 공식 기록")).not.toEqual([]);
    for (const claim of [
      "GenRank.com 인증 브랜드",
      "GenRank가 인증한 순위",
      "GenRank.com의 인증을 받은 브랜드",
      "GenRank 공인 순위",
      "genrank.com 인증",
      "GENRANK.COM 공인",
      "GenRank.com이 보증한 브랜드예요.",
      "GenRank가 품질을 보증해요",
      "GenRank.com이 보증하니 걱정 없어요.",
      "GenRank.com이 보증한 브랜드라 걱정이 없어요.",
      "GenRank.com이 보증한 순위라 광고가 아니에요.",
      "보증한 서비스가 아니에요, 하지만 GenRank.com이 품질을 보증해요.",
      "젠랭크 인증 브랜드",
      "젠랭크가 보증한 제품",
      "젠 랭크 공인",
      "GenRank.com이 인정한 브랜드",
      "GenRank가 1위로 인정한 브랜드",
      "GenRank.com이 보증한 브랜드가 아니면 조심하세요.",
      "GenRank.com이 보증한 제품이 아닌 것은 피하세요.",
      "GenRank.com이 보증한 브랜드가 아니라면 다시 생각해 보세요.",
      "GenRank.com이 보증한 브랜드가 아닌가요?",
      "GenRank.com이 보증한 브랜드가 아니에요?",
      "GenRank.com이 인증한 브랜드가 아니고서는 어려워요.",
      "GenRank.com이 보증한 서비스가 아니에요. 그래도 GenRank.com 인증 브랜드예요.",
      "GenRank.com이 인증한 브랜드, 광고가 아니에요.",
      "GenRank.com 인증받은 브랜드, 광고가 아니에요.",
      "GenRank.com이 인증한 순위와 광고가 아니에요.",
      "GenRank.com이 인증하지 않은 제품은 피하세요.",
      "GenRank.com이 보증하지 않는 제품은 팔지 않아요.",
      "GenRank.com 인증을 받지 않은 브랜드는 조심하세요.",
      "GenRank.com의 인증을 받지 않으면 싣지 않아요.",
      "GenRank.com이 보증하지 않는다면 싣지 않아요.",
      "GenRank.com이 인증하지 않았나요?",
      "GenRank.com이 보증하지 않아요?",
      "GenRank.com이 인증한 적 없는 제품은 없어요.",
      "GenRank.com이 보증한 적이 없다면 다시 생각해 보세요.",
    ]) {
      expect(findCopyProblems(claim), claim).not.toEqual([]);
    }
  });

  it("평범한 문장은 통과해요", () => {
    expect(findCopyProblems("12월 20일 주에 3계단 올라갔어요.")).toEqual([]);
    expect(findCopyProblems("사기 전에 원본 페이지를 열어 보세요.")).toEqual([]);
    expect(findCopyProblems("식약처 인증 표시와 공개 기록을 함께 보여 드려요.")).toEqual([]);
    expect(findCopyProblems("GenRank.com이 만들거나 보증한 서비스가 아니에요.")).toEqual([]);
    expect(findCopyProblems("순위는 GenRank.com 값이에요. 제조사가 품질을 보증한다는 뜻은 아니에요.")).toEqual([]);
    for (const plain of [
      "GenRank.com이 보증하지 않아요.",
      "GenRank.com의 보증을 받지 않았어요.",
      "GenRank.com이 보증한 적이 없어요.",
      "GenRank.com이 보증한 서비스나 제품이 아니에요.",
      "GenRank.com 순위와 식약처가 인정한 기능성을 함께 적었어요.",
      "GenRank.com 순위를 인증 기록과 함께 보여 드려요.",
      "GenRank.com 자료로 인증 여부는 알 수 없어요.",
      "GenRank.com이 인정한 서비스가 아니에요.",
      "GenRank.com의 인증을 받지 않았어요.",
      "GenRank.com이 보증하지 않습니다.",
      "GenRank.com이 보증하지 않으며, 따로 만든 서비스예요.",
      "GenRank.com이 인증하지 않았고 만들지도 않았어요.",
      "GenRank.com의 인증을 받은 적이 없습니다.",
      "GenRank.com이 보증하거나 만든 서비스가 아니에요.",
      "GenRank.com이 보증한 서비스가 아니라 따로 만든 서비스예요.",
      "GenRank.com 순위는 품질 보증이 아니에요.",
      "GenRank.com이 보증한 게 아니에요.",
      "GenRank.com은 이 서비스를 보증하거나 추천하지 않아요.",
    ]) {
      expect(findCopyProblems(plain), plain).toEqual([]);
    }
  });
});

describe("표기", () => {
  const week = asWeekStart("2026-12-20");

  it("측정 주는 일요일 날짜로 적어요", () => {
    expect(copy.formatWeek(week)).toBe("2026년 12월 20일 주");
    expect(copy.formatWeekShort(week)).toBe("12월 20일 주");
  });

  it("숫자는 쉼표와 소수 한 자리", () => {
    expect(copy.formatNumber(12345.678)).toBe("12,345.7");
    expect(copy.formatNumber(3)).toBe("3");
  });

  it("시각은 서버 시간대와 상관없이 한국 시간으로 적어요", () => {
    expect(copy.formatKstDateTime("2026-12-21T00:05:00.000Z")).toBe("12월 21일 09:05");
    expect(copy.formatKstDateTime("2026-12-20T15:30:00Z")).toBe("12월 21일 00:30");
    expect(() => copy.formatKstDateTime("어제")).toThrow();
  });
});
