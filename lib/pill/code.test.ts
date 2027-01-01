import { describe, expect, it } from "vitest";
import { MAX_SENT, answersCode, isReportNo, kindOf, pillCode, pillsCode, readAnswers, readPills, widestPair, type DrawnPill } from "./index";

const PILL: DrawnPill = { reportNo: "20040020006729", mg: 800, perDay: 1, form: "oblong", color: "brown", tone: "plain", clear: true, cap: null };

describe("주소에 담는 알", () => {
  it("담았다가 읽으면 같은 알이에요. 두 색 캡슐도 돼요", () => {
    const capsule: DrawnPill = { ...PILL, reportNo: "200400200061910", mg: 400, perDay: 2, form: "hard", color: "white", tone: "light", clear: false, cap: "green" };
    expect(pillCode(PILL)).toBe("20040020006729_800_1_b_brown-pc");
    expect(pillCode(capsule)).toBe("200400200061910_400_2_h_white-l_green");
    expect(readPills(pillsCode([PILL, capsule]))).toEqual([PILL, capsule]);
    // 주소에 그대로 쓸 수 있는 글자만 있어요.
    expect(encodeURIComponent(pillsCode([PILL, capsule]))).toBe(pillsCode([PILL, capsule]));
  });

  it("잘리거나 고친 주소, 너무 많은 알, 같은 알 두 개는 받지 않아요", () => {
    const no = PILL.reportNo;
    expect(readPills(`${no}_800_1_b_brown-pc`)).toEqual([PILL]);
    const bads = ["", "x", "_800_1_b", "_800_1_z_brown-pc", "_800_1_b_teal-pc", "_99999_1_b_brown-pc", "_800_0_b_brown-pc", "_800_1_b_brown-pc_teal", "<b>_800_1_b_brown-pc"].map((rest) => `${no}${rest}`);
    for (const bad of ["", "x", `../${no}_800_1_b_brown-pc`, ...bads]) {
      expect(readPills(bad), bad).toBeNull();
    }
    expect(readPills(pillsCode([PILL, PILL]))).toBeNull();
    expect(readPills(pillsCode(Array.from({ length: MAX_SENT + 1 }, (_, at) => ({ ...PILL, reportNo: `2004002000672${at}` }))))).toBeNull();
  });

  it("신고번호 자리에 전화번호나 다른 글을 넣은 주소는 받지 않아요", () => {
    for (const no of ["20040020006729", "200400200061910", "2004002000612"]) expect(isReportNo(no), no).toBe(true);
    for (const no of ["010-1234-5678", "01012345678", "821012345678", "FREE-CASH-CALL-NOW", "20040020", "20040020006729123", "2"]) {
      expect(isReportNo(no), no).toBe(false);
      expect(readPills(`${no}_800_1_b_brown-pc`), no).toBeNull();
    }
  });

  it("답은 알의 수와 맞을 때만 읽어요", () => {
    expect(answersCode([true, false])).toBe("yn");
    expect(readAnswers("#yn", 2)).toEqual([true, false]);
    for (const bad of ["", "#", "#y", "#yny", "#yx"]) expect(readAnswers(bad, 2), bad).toBeNull();
  });
});

describe("견줄 짝", () => {
  const omega = (mg: number, daily: number) => ({ mg, daily: [{ key: "omega3" as const, name: "EPA와 DHA", mg: daily }] });

  it("하루 양이 같은 것끼리만 견주고, 소수 첫째 자리 아래는 버려요", () => {
    expect(widestPair([omega(400, 600), omega(800, 600), omega(1300, 900)])).toMatchObject({ ratio: 2, light: { mg: 400 }, heavy: { mg: 800 } });
    expect(widestPair([omega(420, 600), omega(800, 600)])?.ratio).toBe(1.9);
  });

  it("차이가 1.5배가 안 되거나 하루 양이 다르면 짝이 없어요", () => {
    expect(widestPair([omega(600, 600), omega(800, 600)])).toBeNull();
    expect(widestPair([omega(400, 500), omega(800, 600)])).toBeNull();
    expect(widestPair([])).toBeNull();
  });

  it("오메가3을 먼저 골라요", () => {
    const vitamin = (mg: number) => ({ mg, daily: [{ key: "vitamin-c" as const, name: "비타민C", mg: 1000 }] });
    expect(widestPair([vitamin(300), vitamin(1200), omega(400, 600), omega(800, 600)])?.amount.key).toBe("omega3");
  });
});

it("품목명에서 종류를 읽어요. 원료가 없는 이름은 그 밖이에요", () => {
  expect(["알티지 오메가3 듀얼", "비타민C 1000", "비타민D3 2000IU", "멀티비타민 미네랄", "생유산균", "홍삼정", "비타민B 컴플렉스", "루테인 지아잔틴", "데일리 케어"].map(kindOf)).toEqual([
    "omega3",
    "vitamin-c",
    "vitamin-d",
    "multi",
    "biotics",
    "ginseng",
    "vitamin-b",
    "eye",
    "other",
  ]);
});
