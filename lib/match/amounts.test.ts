import { describe, expect, it } from "vitest";
import { amountsOf } from "./amounts";

// 번호와 표시량의 꼴은 2026-12-24와 25일에 식품안전나라에서 본 글을 따랐고, 양은 지어낸 것이에요.
const vitamins = `1) 성상: 고유의 향미가 있고 이미, 이취가 없는 연한 노란 분홍색의 장방형 제피정제
2) 비타민A: 표시량(350 ㎍ RAE/ 1560 mg)의 80 ~ 150%
3) 비타민E: 표시량(5 mg α-TE/ 1560 mg)의 80 ~ 150%
4) 비타민B12: 표시량(9.6 ㎍/ 1560 mg)의 80 ~ 180%
5) 납(mg/kg): 1.0 이하
6) 대장균군: 음성`;

describe("기준규격에서 함량 고르기", () => {
  it("표시량이 있는 항목만, 신고한 글자 그대로 옮겨요", () => {
    expect(amountsOf(vitamins)).toEqual([
      { name: "비타민A", amount: "350 ㎍ RAE", per: "1560 mg" },
      { name: "비타민E", amount: "5 mg α-TE", per: "1560 mg" },
      { name: "비타민B12", amount: "9.6 ㎍", per: "1560 mg" },
    ]);
  });

  it("번호의 꼴이 달라도 읽고, 괄호 안의 괄호와 쉼표를 지켜요", () => {
    expect(amountsOf("(1) 성상 : 연질캡슐\n(2) EPA와 DHA의 합 : 표시량(600 mg/1,025 mg)의 80% 이상 120% 이하")).toEqual([
      { name: "EPA와 DHA의 합", amount: "600 mg", per: "1,025 mg" },
    ]);
    expect(amountsOf("① 성상: 경질캡슐\n② 프로바이오틱스 수: 표시량(10,000,000,000(100억) CFU/400 mg) 이상\n③ 대장균군: 음성")).toEqual([
      { name: "프로바이오틱스 수", amount: "10,000,000,000(100억) CFU", per: "400 mg" },
    ]);
  });

  it("줄바꿈이 사라져 한 줄로 와도 번호를 따라 나눠요", () => {
    expect(amountsOf(vitamins.replaceAll("\n", " "))).toEqual(amountsOf(vitamins));
    // 1부터 이어지지 않는 수는 번호가 아니에요.
    expect(amountsOf("1. 성상: 정제 2. 비타민 (12) 복합: 표시량(1.5 mg/500 mg)의 80~180%")).toEqual([
      { name: "비타민 (12) 복합", amount: "1.5 mg", per: "500 mg" },
    ]);
  });

  it("표시량이 있는데 양을 나눠 읽을 수 없으면, 빠뜨리지 않고 신고한 글을 통째로 옮겨요", () => {
    expect(amountsOf("1) 비타민C: 표시량의 80 ~ 150%\n2) 아연: 표시량(mg)의 80 ~ 150%\n3) 칼슘: 표시량(210 mg의 80%")).toEqual([
      { name: "비타민C", amount: "표시량의 80 ~ 150%", per: null },
      { name: "아연", amount: "표시량(mg)의 80 ~ 150%", per: null },
      { name: "칼슘", amount: "표시량(210 mg의 80%", per: null },
    ]);
    // 빗금이 여럿이면 어느 것이 제품의 무게인지 몰라서 나누지 않아요.
    expect(amountsOf("1) 나이아신: 표시량(15 mg NE/1,560 mg/일)의 80~150%")).toEqual([
      { name: "나이아신", amount: "15 mg NE/1,560 mg/일", per: null },
    ]);
  });

  it("한 항목에 성분이 여럿이면 줄마다 나눠요", () => {
    const text = "1) 성상: 정제\n2) 함량\n가) 비타민C: 표시량(100 mg/500 mg)의 80~150%\n- 아연: 표시량(8.5 mg/500 mg)의 80~150%\n3) 붕해: 적합";
    expect(amountsOf(text).map(({ name, amount }) => [name, amount])).toEqual([["비타민C", "100 mg"], ["아연", "8.5 mg"]]);
  });

  it("표시량이 없는 글에서는 아무것도 고르지 않아요", () => {
    expect(amountsOf("성상: 고유의 색택과 향미가 있는 분말")).toEqual([]);
    expect(amountsOf("")).toEqual([]);
  });

  it("번호나 빗금 뒤의 무게가 없어도 읽어요", () => {
    expect(amountsOf("성상: 분말\n비타민D : 표시량(10 ㎍)의 80~180%")).toEqual([{ name: "비타민D", amount: "10 ㎍", per: null }]);
  });

  /** "이름 | 양 | 무게"로 줄여 적어요. */
  const brief = (text: string) => amountsOf(text).map(({ name, amount, per }) => [name, amount, per].filter((part) => part !== null).join(" | "));

  it.each([
    ["표시값", "1) 비타민B1 : 표시값(2,500ug / 450mg)의 80~180%", ["비타민B1 | 2,500ug | 450mg"]],
    ["표시량이 두 번", "1) 비타민C : 표시량의 80 ~ 150% (표시량 : 12 mg / 450 mg)", ["비타민C | 12 mg | 450 mg"]],
    ["이름 뒤 괄호 안의 표시량", "1. 비타민C(표시량 : 90mg/600mg) : 표시량의 80~150%", ["비타민C | 90mg | 600mg"]],
    ["괄호 없는 표시량", "1) 칼슘 : 표시량 310mg/1100mg의 80~150%", ["칼슘 | 310mg | 1100mg"]],
    ["다른 괄호", "1) 유산균 수 : 표시량{200억 CFU/3g} 이상", ["유산균 수 | 200억 CFU | 3g"]],
    ["양이 표시량 앞에", "1) 아연 : 7.5 mg / 150 mg (표시량의 80-150%)", ["아연 | 7.5 mg | 150 mg"]],
    ["양이 이름 옆에", "1) 칼슘 219.5mg/910mg : 표시량의 80~150%", ["칼슘 | 219.5mg | 910mg"]],
    ["동그란 괄호 번호", "⑴ 성상 : 정제\n⑵ 비타민D : 표시량(20 ㎍/500 mg)의 80~180%", ["비타민D | 20 ㎍ | 500 mg"]],
  ])("%s: 회사마다 다르게 적은 표시량을 읽어요", (_, text, expected) => {
    expect(brief(text)).toEqual(expected);
  });

  it("표시량이라는 말이 없어도 함량이면 읽고, 중금속과 세균은 고르지 않아요", () => {
    expect(brief("1. 성상 : 정제\n2. 총플라보노이드 : 12mg/900mg의 80~120%\n3. 진세노사이드의 합 : 11.5mg/3g 의 80% 이상")).toEqual([
      "총플라보노이드 | 12mg | 900mg",
      "진세노사이드의 합 | 11.5mg | 3g",
    ]);
    // "이상"은 표시량이 아니라 가장 적은 양이라서 함께 옮겨요.
    expect(brief("1) 프로바이오틱스 수 : 2,000,000,000(20억) CFU / 0.45 g\n2) 유산균수 : 300,000,000,000(3,000억)cfu/g 이상")).toEqual([
      "프로바이오틱스 수 | 2,000,000,000(20억) CFU | 0.45 g",
      "유산균수 | 300,000,000,000(3,000억)cfu/g 이상",
    ]);
    expect(
      brief("1) 납(mg/kg) : 1.0 이하\n2) 총비소 : 1.0 mg/kg 이하\n3) 세균수 : 3,000 CFU/g 이하\n4) 대장균 : n=5, c=1, m=0, M=10 CFU/g\n5) 수분 : 8.0% 이하\n6) 붕해 : 60분 이내"),
    ).toEqual([]);
  });

  it("이름이 윗줄에 있으면 붙이고, 재는 대상만 적은 줄에는 성분 이름을 함께 적어요", () => {
    expect(brief("1) 성상 : 정제\n2) 기능성분\n비타민C\n표시량(90 mg/600 mg)의 80~150%\n아연\n표시량(7.5 mg/600 mg)의 80~150%")).toEqual([
      "비타민C | 90 mg | 600 mg",
      "아연 | 7.5 mg | 600 mg",
    ]);
    expect(brief("1. 성상 : 액상\n2. 진세노사이드 Rg1과 Rb1의 합\n *최종제품 : 표시량(5mg/g)의 80~120%\n3. 대장균군 : 음성")).toEqual([
      "진세노사이드 Rg1과 Rb1의 합 최종제품 | 5mg/g",
    ]);
    // 이름을 알 수 없어도 양은 버리지 않아요.
    expect(brief("성상 : 분말\n표시량(90 mg/600 mg)의 80~150%")).toEqual([" | 90 mg | 600 mg"]);
  });

  it("양과 기준이 여러 줄에 나뉘어 있어도 한 번만 읽어요", () => {
    expect(brief("1) 비타민C : 90 mg/600 mg\n(표시량의 80~150%)\n2) 아연 :\n표시량(7 mg/\n600 mg)의 80~150%")).toEqual([
      "비타민C | 90 mg | 600 mg",
      "아연 | 7 mg | 600 mg",
    ]);
  });

  it("한 줄 안에서 번호를 다시 매긴 글도 나눠요", () => {
    const text = "1. 성상 : 정제 2. 함량 (1) 비타민C : 표시량(90 mg/600 mg)의 80~150% (2) 아연 : 표시량(7 mg/600 mg)의 80~150% (3) 셀렌 : 표시량(50 ㎍/600 mg)의 80~150% 3. 납(mg/kg) : 1.0 이하";
    expect(brief(text)).toEqual(["비타민C | 90 mg | 600 mg", "아연 | 7 mg | 600 mg", "셀렌 | 50 ㎍ | 600 mg"]);
  });

  it("빗금 뒤가 수와 단위로 된 무게일 때만 나눠요", () => {
    expect(brief("1) 진세노사이드 합 : 표시량(5mg/g)의 80~120%")).toEqual(["진세노사이드 합 | 5mg/g"]);
    expect(brief("1) EPA와 DHA의 합 : 표시량(0.5g/1.2g, 1회 섭취기준)의 80~120%")).toEqual(["EPA와 DHA의 합 | 0.5g/1.2g, 1회 섭취기준"]);
  });

  it("단위 뒤에 붙은 말, 거듭제곱, 점으로 끊은 수를 자르지 않아요", () => {
    expect(brief("1) 비타민A : 표시량의 80 ~ 150% (표시량 : 500 ㎍RAE / 600 mg)\n2) 나이아신 : 표시량의 80~150% (표시량 : 12 mgNE / 600 mg)")).toEqual([
      "비타민A | 500 ㎍RAE | 600 mg",
      "나이아신 | 12 mgNE | 600 mg",
    ]);
    expect(brief("1) 프로바이오틱스 수 : 3.0 x 10^11 cfu/g 이상\n2) 유산균 수 : 표시량: 200.000.000CFU/1,000mg")).toEqual([
      "프로바이오틱스 수 | 3.0 x 10^11 cfu/g 이상",
      "유산균 수 | 200.000.000CFU | 1,000mg",
    ]);
  });

  it("단위와 무게가 이름에 있고 수만 따로 있으면, 첫 콜론에서 나눠 그대로 옮겨요", () => {
    expect(brief("1) 실리마린(mg/700 mg) : 표시량(120)의 80~120%\n2) 우라실(mg/g) : 0.17 (표시량의 80~120%)")).toEqual([
      "실리마린(mg/700 mg) | 표시량(120)의 80~120%",
      "우라실(mg/g) | 0.17 (표시량의 80~120%)",
    ]);
  });

  it("글 가운데에서 시작한 번호 앞의 줄도 읽어요", () => {
    const text =
      "성상 : 정제\n실리마린 : 표시량(120 mg/600mg)의 80~120%\n비타민 B1 : 표시량(1.1mg/600mg)의 80~180%\n중금속\n(가) 납(mg/kg) : 1.0 이하\n(나) 카드뮴(mg/kg) : 0.5 이하\n크롬 : 표시량(150ug/600mg)의 80~180%\n대장균군 : 음성";
    expect(brief(text)).toEqual(["실리마린 | 120 mg | 600mg", "비타민 B1 | 1.1mg | 600mg", "크롬 | 150ug | 600mg"]);
  });

  it("괄호로 감싼 양, 폭이 없는 양, 가장 적은 양, 잘못 적은 표시량도 빠뜨리지 않아요", () => {
    const text =
      "1) 유산균수 : 표시량(10억 CFU/4 g) 이상\n2) 칼슘 (200mg/4g)의 80~150%\n3) 조단백질 : (18 g / 24 g)의 80~120 %\n4) 엽산: 300 μg DFE / 170 mg\n5) L-아르기닌: 900 mg/g 이상\n6) 비타민B2 : 포시량(1.4mg/ 400 mg)의 80~150%\n7) 아연 : 표시랑(8 mg/400 mg)의 80~150%\n8) 총비소 : 1.0 mg/kg 이하\n9) 납 (0.5 mg/kg) 이하";
    expect(brief(text)).toEqual([
      "유산균수 | 10억 CFU | 4 g",
      "칼슘 | 200mg | 4g",
      "조단백질 | 18 g | 24 g",
      "엽산 | 300 μg DFE | 170 mg",
      "L-아르기닌 | 900 mg/g 이상",
      "비타민B2 | 1.4mg | 400 mg",
      "아연 | 8 mg | 400 mg",
    ]);
  });

  it("안쪽 번호로 나눈 줄에도 윗줄의 성분 이름을 적어요", () => {
    expect(brief("1) 성상 : 분말\n2) 진세노사이드 Rg1과 Rb1의 합\n (1) 원료성 제품 : 표시량(6.0mg/g) 이상\n (2) 최종제품 : 표시량(5.0mg/g)의 80% 이상")).toEqual([
      "진세노사이드 Rg1과 Rb1의 합 원료성 제품 | 6.0mg/g",
      "진세노사이드 Rg1과 Rb1의 합 최종제품 | 5.0mg/g",
    ]);
  });

  it("범위로 적은 양은 한쪽만 적지 않고 줄을 통째로 옮겨요", () => {
    const text =
      "1) 옥타코사놀 : 표시량(7 mg/500 mg)의 80~120%\n2) 1-hexacosanol : 0.2-0.7mg/캡슐\n3) 1-triacontanol : 0.5 mg ~ 1.2 mg/캡슐\n4) Rosmarinic acid - 10 mg/500 mg\n5) 비타민 B12 - 2 ㎍/500 mg\n6) 루테인 : ≥ 20 mg/500 mg";
    expect(brief(text)).toEqual([
      "옥타코사놀 | 7 mg | 500 mg",
      "1-hexacosanol | 0.2-0.7mg/캡슐",
      "1-triacontanol | 0.5 mg ~ 1.2 mg/캡슐",
      "Rosmarinic acid | 10 mg | 500 mg",
      "비타민 B12 | 2 ㎍ | 500 mg",
      "루테인 | ≥ 20 mg/500 mg",
    ]);
  });

  it("균이 없다는 기준, 1 kg에 든 양, 수가 없는 줄은 함량이 아니에요", () => {
    const text =
      "1) 홍삼 : 표시량 이상\n2) 비타민C : 표시량(100 mg/1 g)의 80~150%\n3) Salmonella spp. : 음성/25 g\n4) E. coli : 0 CFU/10 g\n5) TAMC : 1,000 CFU/g\n6) 총비소 : 1.0 mg/kg\n7) 아플라톡신 : 10 ㎍/㎏\n8) 브로콜리(broccoli) 추출물 : 20 mg/1 g";
    expect(brief(text)).toEqual(["비타민C | 100 mg | 1 g", "브로콜리(broccoli) 추출물 | 20 mg | 1 g"]);
  });

  it("표시량이라는 말이 어디에도 없어도, 제품의 무게까지 적었으면 읽어요", () => {
    const text =
      "1) 성상 : 분말\n2) 비타민A (200 ug RE/130g) : 160 ~ 300\n3) 실리마린 (mg/130g) : 100~150\n4) 프로바이오틱스 (CFU/130g) : 90억 이상\n5) 아연 : 4 mg/2 g(1포)의 80~150%\n6) 진세노사이드 : 9mg/130ml\n7) 납(mg/kg) : 1.0 이하\n8) 세균수(CFU/g) : 3000\n9) 카드뮴(mg/g) : 0.5";
    expect(brief(text)).toEqual([
      "비타민A | 200 ug RE | 130g",
      "실리마린 (mg/130g) | 100~150",
      "프로바이오틱스 (CFU/130g) | 90억 이상",
      "아연 | 4 mg | 2 g",
      "진세노사이드 | 9mg | 130ml",
    ]);
  });

  it("재는 대상을 괄호나 줄표로 적어도 윗줄의 성분 이름을 함께 적어요", () => {
    const text =
      "1) 성상 : 분말\n2) 진세노사이드 Rg1, Rb1 및 Rg3의 합:\n [최종제품] 표시량(6㎎/g)의 80% 이상\n [원료성 제품] 표시량(8㎎/g) 이상\n3) 홍경천 로사빈의 합\n - 최종제품 : 표시량(5 mg/g)의 80~120%\n4) 코로솔산 - 최종제품 : 표시량(2 mg/g)의 80~120%";
    expect(brief(text)).toEqual([
      "진세노사이드 Rg1, Rb1 및 Rg3의 합 [최종제품] | 6㎎/g",
      "진세노사이드 Rg1, Rb1 및 Rg3의 합 [원료성 제품] | 8㎎/g",
      "홍경천 로사빈의 합 최종제품 | 5 mg/g",
      "코로솔산 - 최종제품 | 2 mg/g",
    ]);
  });

  it("전각 괄호로 감싼 양도 읽어요", () => {
    expect(brief("1) 비타민C : 표시량｛100 mg/500 mg｝의 80~150%\n2) 아연 : 표시량［8 mg/500 mg}의 80~150%\n3) 엽산 : 표시량（400 ㎍/500 mg）의 80~150%")).toEqual([
      "비타민C | 100 mg | 500 mg",
      "아연 | 표시량[8 mg/500 mg}의 80~150%",
      "엽산 | 400 ㎍ | 500 mg",
    ]);
  });

  // 틀린 양을 적는 것이 가장 나빠요. 양의 꼴과 글의 꼴을 모두 곱해, 양이 온전하거나 줄이 통째로 나오는지 봐요.
  const quantities = [
    "10 mg/500 mg", "1,025 mg / 1.2 g", "500 ㎍RAE / 600 mg", "5 mg α-TE/ 600 mg", "12 mgNE/600mg", "300 μg DFE / 170 mg", "20억 CFU/3g",
    "10,000,000,000(100억) CFU/400 mg", "3.0 x 10^11 cfu/g", "3.0*10^11 CFU/2 g", "3 × 10¹¹ CFU/g", "200.000.000CFU/1,000mg", "5mg/g", "0.5g/1.2g, 1회 섭취기준",
    "500 mg GAE/600 mg", "15 mg NE/1,560 mg/일", "3.0 x 1011 CFU/g", "1.2 kUSP/500 mg", "2 백만 CFU/g",
    "0.2-0.7mg/캡슐", "0.2 mg ~ 0.7 mg/500 mg", "10~20 mg/g", "10 ± 2 mg/g", "≥ 10 mg/500 mg", "10 mg 내지 20 mg/500 mg",
  ];
  const shapes: Array<(quantity: string) => string> = [
    (q) => `표시량(${q})의 80 ~ 150%`,
    (q) => `표시값 {${q}} 이상`,
    (q) => `표시량 ${q}의 80~150%`,
    (q) => `표시량의 80 ~ 150% (표시량 : ${q})`,
    (q) => `${q} (표시량의 80-150%)`,
    (q) => `${q}의 80~120%`,
    (q) => `(${q})의 80~120 %`,
    (q) => `${q} 이상`,
    (q) => q,
  ];
  it.each(quantities)("%s: 어떤 글에서도 잘라서 적지 않아요", (quantity) => {
    const plain = (text: string) => text.replace(/\s/g, "");
    for (const shape of shapes) {
      const text = `1) 성상 : 정제\n2) 비타민A : ${shape(quantity)}\n3) 비타민D : 표시량(10 ㎍/500 mg)의 80~180%\n4) 납(mg/kg) : 1.0 이하`;
      const read = amountsOf(text);
      expect(read.at(-1), text).toEqual({ name: "비타민D", amount: "10 ㎍", per: "500 mg" });
      for (const { name, amount, per } of read.slice(0, -1)) {
        expect(name, text).toBe("비타민A");
        const whole = plain(per ? `${amount}/${per}` : amount);
        expect([plain(quantity), plain(`${quantity} 이상`), plain(shape(quantity))], text).toContain(whole);
      }
      // 표시량이나 기준의 폭이 적혀 있으면 말없이 빠뜨리지 않아요.
      if (/표시|%/.test(shape(quantity))) expect(read, text).toHaveLength(2);
    }
  });
});
