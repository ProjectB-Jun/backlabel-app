import { baseName, nameKey, recordNumber } from "./names";

/**
 * AI가 언론 기사와 신고를 보고 확인한 신고. 규칙만으로는 가릴 수 없는 두 가지를 적어요.
 *
 * - 흔한 말만으로 된 품목명("식물성 오메가3")은 여러 브랜드를 만드는 회사가 신고하면 어느 브랜드의 것인지 알 수 없어요.
 * - 하루에 여러 알인 신고의 표시량 무게가 하루 무게인지 한 알의 무게인지 신고에 적혀 있지 않을 때가 있어요.
 *
 * 쟁반의 알과 선반의 회사가 같은 목록을 봐요. 알에는 신고한 회사가 나오는데 그 이름의 회사 화면은 "가릴 수 없음"이라고 하지
 * 않으려는 거예요.
 *
 * 쇼핑몰은 근거로 쓰지 않아요. 신고 자료와 언론 기사만 보고, 무엇을 보고 확인했는지 남겨요.
 */
export interface CheckedFiling {
  /** 이 신고의 제품이 맞다고 확인한 이름. 브랜드를 붙인 온전한 이름이에요. */
  product: string;
  /** 표시량의 무게가 하루에 먹는 알을 모두 더한 무게라는 것을 확인했는지. */
  dailyLabel?: true;
  /** 확인한 날, `YYYY-MM-DD`. */
  checkedOn: string;
  why: string;
}

/** 열쇠는 신고번호예요. */
export type CheckedFilings = Readonly<Record<string, CheckedFiling>>;

export const CHECKED_FILINGS: CheckedFilings = {
  "20040020006729": {
    product: "고려은단 식물성 퓨어 알티지 오메가3",
    checkedOn: "2026-12-30",
    why: "품목명이 같고, 같은 회사가 신고한 '식물성 퓨어 알티지 오메가3 이지'가 고려은단이 이 제품의 캡슐을 줄여 낸 것이에요(의학신문 2024-01-30 보도, 2026-12-30에 봄).",
  },
  "200400200061910": {
    product: "고려은단 식물성 퓨어 알티지 오메가3 이지",
    checkedOn: "2026-12-30",
    dailyLabel: true,
    why: "보도에는 원래 제품과 원료와 함량이 같고 캡슐만 줄여 하루 두 알이라고 적혀 있어요(의학신문 2024-01-30, 2026-12-30에 봄). 두 신고의 표시량이 모두 600 mg/0.8 g이라, 0.8 g은 두 알을 더한 무게예요.",
  },
};

/** 이 이름의 제품으로 확인한 신고번호. */
export function checkedNumbers(name: string, checked: CheckedFilings = CHECKED_FILINGS): string[] {
  const key = nameKey(baseName(name));
  return Object.keys(checked).filter((no) => nameKey(checked[no].product) === key && recordNumber(no) !== null);
}
