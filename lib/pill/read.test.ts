import { describe, expect, it } from "vitest";
import { amountsOf } from "@/lib/match/amounts";
import { dailyAmounts, labelIsDaily, lookSentence, readPill, type Pill } from "./read";

/** 신고의 두 칸을 넣고 읽어요. 표시량의 무게가 하루 무게인 것은 확인한 것으로 둬요. */
const read = (intake: string | null, standards: string, dailyLabel = true) => readPill({ intake, standards, amounts: amountsOf(standards), dailyLabel });
const pillOf = (intake: string, standards: string): Pill => {
  const reading = read(intake, standards);
  if (reading.status !== "ok") throw new Error(`읽지 못함: ${reading.reason}`);
  return reading.pill;
};

const omega = (look: string, label: string) =>
  `(1) 성상 : 고유의 향미가 있고 이미, 이취가 없는 ${look} (2) EPA와 DHA의 합 : 표시량(${label})의 80%~120% (3) 비타민E : 표시량(11 mg α-TE/${label.split("/")[1]})의 80%~150% (4) 납(mg/kg) : 3.0 이하`;

/**
 * 정답표. 2026년 12월 30일에 식품안전나라 건강기능식품 검색에서 사람이 볼 수 있는 화면을 열어 읽은 신고예요. 신고번호로 다시
 * 찾을 수 있어요. 섭취방법은 읽은 하루 알 수와 무게로 다시 적었어요.
 */
const ANSWERS = [
  ["200400200061910", "1일 1회, 1회 2캡슐을", "연한 노란색의 내용물을 함유한 연한 갈색의 반투명한 타원형 연질캡슐", "600 mg/0.8 g", 2, 400, 600, "oval", "brown"],
  ["20040020016706", "1일 1회, 1회 2캡슐(0.84g)을 식전, 식후 관계 없이", "연한 노랑의 내용물을 함유한 투명의 타원형 장용성 연질캡슐", "600 mg/0.84g", 2, 420, 600, "oval", "yellow"],
  ["20040020016636", "1일 1회, 1회 2캡슐(1.04 g)을", "연한 노란색 내용물을 함유한 투명한 타원형 장용성 연질캡슐", "600 mg/1.04 g", 2, 520, 600, "oval", "yellow"],
  ["200600200033311", "1일 1회, 1회 1캡슐을", "연한 노랑색의 내용물을 함유한 투명한 장방형 연질캡슐", "600 mg/760 mg", 1, 760, 600, "oblong", "yellow"],
  ["20040020006729", "1일 1회, 1회 1캡슐을", "연한 노란색의 내용물을 함유한 연한 갈색의 반투명한 장방형 연질캡슐", "600 mg/0.8 g", 1, 800, 600, "oblong", "brown"],
  ["200600200081205", "1일 1회, 1회 1캡슐을", "연한 황갈색의 점도가 있는 내용물을 함유한 갈흑색의 장방형 연질캡슐", "600 mg/1199 mg", 1, 1199, 600, "oblong", "dark"],
  ["200600200081100", "1일 1회, 1회 1캡슐을", "연한 황갈색의 점도가 있는 내용물을 함유한 갈흑색의 장방형 연질캡슐", "600 mg/1202 mg", 1, 1202, 600, "oblong", "dark"],
  ["200400200061440", "1일 1회, 1회 2캡슐을", "연한 노란색의 내용물을 함유한 연한 갈색의 반투명한 타원형 연질캡슐", "900 mg/1.2 g", 2, 600, 900, "oval", "brown"],
  ["20040020016705", "1일 1회, 1회 2캡슐(1.24 g)을", "연한 노랑의 내용물을 함유한 투명의 타원형 장용성 연질캡슐", "900 mg/1.24 g", 2, 620, 900, "oval", "yellow"],
  ["200400170061957", "1일 1회, 1회 1캡슐을", "연한 노랑색의 내용물을 함유한 투명한 장방형 연질캡슐", "1,000 mg/1,300 mg", 1, 1300, 1000, "oblong", "yellow"],
  ["200400170061940", "1일 1회, 1회 2캡슐을", "연한 노랑색의 내용물을 함유한 투명한 타원형 연질캡슐", "1,000 mg/1,260 mg", 2, 630, 1000, "oval", "yellow"],
  ["200600200032760", "1일 1회, 1회 1캡슐을", "연한 노랑색 내용물을 함유한 투명한 장방형 연질캡슐", "1,100 mg/1,382 mg", 1, 1382, 1100, "oblong", "yellow"],
] as const;

describe("신고에서 알 읽기", () => {
  it.each(ANSWERS)("신고 %s: 하루 알 수, 무게, 하루 양, 모양, 색이 정답표와 같아요", (_, intake, look, label, perDay, mg, daily, form, color) => {
    const standards = omega(look, label);
    const pill = pillOf(intake, standards);
    expect([pill.perDay, pill.mg, pill.look.form, pill.look.color]).toEqual([perDay, mg, form, color]);
    expect(dailyAmounts(pill, amountsOf(standards))).toEqual([{ key: "omega3", name: "EPA와 DHA", mg: daily }]);
  });

  it("같은 하루 600 mg이라도 가장 무거운 알은 가장 가벼운 알의 3배예요", () => {
    const weights = ANSWERS.filter(([, , , , , , daily]) => daily === 600).map(([, , , , , mg]) => mg);
    expect(Math.max(...weights) / Math.min(...weights)).toBeCloseTo(3.005, 3);
  });

  const tablet = (label: string) => `1) 성상: 백색의 장방형 정제\n2) 비타민C: 표시량(${label})의 80~150%`;
  it.each([
    ["횟수와 한 번의 알 수", "1일 2회, 1회 1정을 물과 함께", "1000 mg/2160 mg", 2, 1080, "label"],
    ["앞뒤가 바뀐 글", "1회 1정씩 1일 2회 섭취", "1000 mg/2160 mg", 2, 1080, "label"],
    ["하루 알 수만", "1일 3정을 나누어 섭취", "1000 mg/2,400 mg", 3, 800, "label"],
    ["괄호가 한 번의 무게", "1일 2회, 1회 2정(1,600mg)을", "1000 mg/3200 mg", 4, 800, "both"],
    ["괄호가 한 알의 무게", "1일 1회, 1회 2정(800 mg)을", "1000 mg/1600 mg", 2, 800, "both"],
    ["곱하기로 적은 무게", "1일 1회, 1회 2정(800mg x 2정)을", "1000 mg/1600 mg", 2, 800, "both"],
    ["한 알당 무게", "1일 1회 2정(1정당 800 mg)을", "1000 mg/1600 mg", 2, 800, "both"],
    ["한글로 적은 수", "하루 한 번, 두 알을", "1000 mg/1600 mg", 2, 800, "label"],
    ["캅셀", "1일 1회, 1회 2캅셀을", "1000 mg/1600 mg", 2, 800, "label"],
  ] as const)("%s: 알 수와 무게를 읽어요", (_, intake, label, perDay, mg, from) => {
    const pill = pillOf(intake, tablet(label));
    expect([pill.perDay, pill.mg, pill.from]).toEqual([perDay, mg, from]);
  });

  it.each([
    ["가루", "1일 1회, 1회 1포(2g)를", "1) 성상: 흰노랑색의 분말\n2) 비타민C: 표시량(100 mg/2 g)의 80~150%", "powder"],
    ["액", "1일 1회, 1회 1포(12g)를", "1) 성상: 진한 갈색의 액상\n2) 비타민C: 표시량(100 mg/12 g)의 80~150%", "liquid"],
    ["구미", "1일 1회, 1회 2구미를", "1) 성상: 노란색의 구미 형태 젤리\n2) 비타민C: 표시량(100 mg/5 g)의 80~150%", "soft"],
    ["한 포에 든 알", "1일 1회, 1회 1포(3,575 mg)를", "1) 성상: 흰색의 원형 정제\n2) 비타민C: 표시량(100 mg/3575 mg)의 80~150%", "pack"],
    ["알 수가 정해지지 않음", "1일 1~2회, 1회 1정을", tablet("100 mg/500 mg"), "range"],
    ["나이마다 다름", "어린이는 1일 1회 1정, 성인은 1일 1회 2정을", tablet("100 mg/500 mg"), "range"],
    ["알 수가 없음", "물과 함께 섭취하십시오.", tablet("100 mg/500 mg"), "count"],
    ["무게가 없음", "1일 1회, 1회 1정을", "1) 성상: 백색의 장방형 정제\n2) 비타민C: 표시량(100 mg)의 80~150%", "weight"],
    ["두 무게가 다름", "1일 1회, 1회 1정(900 mg)을", tablet("100 mg/500 mg"), "clash"],
    ["성상이 없음", "1일 1회, 1회 1정을", "1) 비타민C: 표시량(100 mg/500 mg)의 80~150%", "look"],
    ["말이 안 되는 무게", "1일 1회, 1회 1정을", tablet("100 mg/50 g"), "weight"],
  ] as const)("%s: 짐작하지 않고 까닭을 돌려줘요", (_, intake, standards, reason) => {
    expect(read(intake, standards)).toEqual({ status: "unread", reason });
  });

  it("하루에 여러 알인데 표시량의 무게만 있으면, 하루 무게라고 확인한 신고만 그려요", () => {
    const [two, one] = ["1일 1회, 1회 2정을", "1일 1회, 1회 1정을"];
    expect(read(two, tablet("1000 mg/1600 mg"), false)).toEqual({ status: "unread", reason: "split" });
    expect(read(two, tablet("1000 mg/1600 mg"), true)).toMatchObject({ status: "ok", pill: { mg: 800, from: "label" } });
    // 한 알이면 나눌 것이 없고, 섭취방법에도 무게가 있으면 서로 맞춰 볼 수 있어요.
    expect(read(one, tablet("1000 mg/1600 mg"), false)).toMatchObject({ status: "ok", pill: { mg: 1600 } });
    expect(read("1일 1회, 1회 2정(1.6 g)을", tablet("1000 mg/1600 mg"), false)).toMatchObject({ status: "ok", pill: { mg: 800, from: "both" } });
  });

  it("두 칸에 모두 무게가 있으면 표시량의 무게가 하루 무게인지 알 수 있어요", () => {
    const daily = (intake: string, label: string) => labelIsDaily(pillOf(intake, tablet(label)), amountsOf(tablet(label)));
    expect(daily("1일 2회, 1회 1정(800 mg)을", "100 mg/1600 mg")).toBe(true);
    expect(daily("1일 2회, 1회 1정(800 mg)을", "100 mg/800 mg")).toBe(false);
    expect(daily("1일 1회, 1회 1정(800 mg)을", "100 mg/800 mg")).toBeNull();
    expect(daily("1일 2회, 1회 1정을", "100 mg/1600 mg")).toBeNull();
  });

  it.each([
    ["두 알을 더한 무게라고 적음", "1일 1회, 1회 2정(2정 기준 1,600 mg)을", 2, 800],
    ["두 알당 무게", "1일 1회, 1회 2정(2정당 1,600 mg)을", 2, 800],
    ["한 알당 무게", "1일 2회, 1회 1정(1정 기준 800 mg)을", 2, 800],
    ["나눠 먹는 횟수를 뒤에 적음", "1일 3정(2,400 mg)을 3회로 나누어 1회 1정씩", 3, 800],
    ["알 수가 아닌 '정도'", "1일 1회, 1회 2정(1,600 mg)을 물 1컵 정도와 함께", 2, 800],
  ] as const)("%s: 한 알의 무게로 읽어요", (_, intake, perDay, mg) => {
    const pill = pillOf(intake, tablet(`1000 mg/${perDay * mg} mg`));
    expect([pill.perDay, pill.mg, pill.from]).toEqual([perDay, mg, "both"]);
  });

  it.each([
    ["함께 먹는 다른 알", "1일 1회, 1회 2정과 1캡슐을", "count"],
    ["나이마다 다른 알 수를 괄호에 적음", "1일 1회 1정(만 3~6세), 2정(7세 이상)을", "range"],
    ["어른과 어린이", "성인 1일 1회 2정, 어린이 1정을", "range"],
    ["가장 많이 먹는 양", "1일 1회, 1회 1정, 최대 3정까지", "range"],
  ] as const)("%s: 첫 수만 보고 그리지 않아요", (_, intake, reason) => {
    expect(read(intake, tablet("100 mg/1000 mg"))).toEqual({ status: "unread", reason });
  });

  it("먹는 방법이 비어 있어도 멈추지 않아요", () => {
    expect(read(null, tablet("100 mg/500 mg"))).toEqual({ status: "unread", reason: "count" });
    expect(readPill({ intake: null, standards: null, amounts: null })).toEqual({ status: "unread", reason: "count" });
  });

  it("성상 문장만 떼어 내요", () => {
    expect(lookSentence("1) 성상: 백색의 정제\n2) 납: 1.0 이하")).toBe("백색의 정제");
    expect(lookSentence("(1) 성상 : 백색의 정제 (2) 납 : 1.0 이하")).toBe("백색의 정제");
    expect(lookSentence("① 성상: 백색의 정제 ② 납: 1.0 이하")).toBe("백색의 정제");
    expect(lookSentence("납: 1.0 이하")).toBeNull();
  });
});
