/**
 * 첫 화면이 다루는 제품 종류. 수집기(2번 묶음)는 이것으로 받을 순위를 정하고, 이름 맞추기(8번
 * 묶음)는 이것으로 제품을 골라요. 종류를 바꿀 때는 이 파일만 고쳐요.
 */
export interface HomeTopic {
  /**
   * GenRank.com 카테고리의 키. 실제로 있는 것을 확인한 값만 넣어요. null이면 순위를 받지 않고,
   * 화면은 보여 줄 자료가 없다고 알려요.
   */
  categoryKey: string | null;
  /** 약통 라벨에 적는 제품 종류. */
  name: string;
  /**
   * 품목제조 신고에서 이 종류의 제품을 고르는 말. 품목명이나 기능성 원재료에 하나라도 있으면
   * 골라요. 띄어쓰기와 대소문자는 가리지 않아요. null이면 종류를 가리지 않아요.
   */
  words: readonly string[] | null;
  /**
   * 순위에 오르지만 브랜드나 제품이 아닌 이름(인증 표시, 기관, 정부 사이트). 순위 목록에는 그대로 두고,
   * 통과 기록 화면은 만들지 않아요. 무엇인지 확인한 이름만 넣어요.
   */
  marks: readonly string[];
  /** 답을 받는 질문. 쟁반에 올릴 이름과, 답이 알의 크기를 말하는지 세는 데 써요. */
  questions: readonly TopicQuestion[];
}

export interface TopicQuestion {
  /** GenRank.com 질문의 슬러그. 실제로 있는 것을 확인한 값만 넣어요. */
  slug: string;
  /** 화면에서 고를 때 쓰는 짧은 이름. */
  label: string;
}

/**
 * GenRank.com 한국 지수에는 비타민D만의 카테고리가 없고 "비타민 및 영양제" 하나예요(2026-12-22에
 * 사이트 검색으로 확인). https://www.genrank.com/ko-kr/c/products-health-vitamins
 */
export const HOME_TOPIC: HomeTopic = {
  categoryKey: "products-health-vitamins",
  name: "영양제",
  words: null,
  marks: [
    // 미국 약전(USP)이 검증한 보충제에 붙이는 표시예요. https://www.usp.org/verification-services/verified-mark
    "USP Verified Mark",
    // 시험과 인증을 하는 기관 NSF가 검증한 제품에 붙이는 표시예요. https://www.nsf.org
    "NSF 인증",
    // 식품의약품안전처가 식품 정보를 공개하는 사이트예요. https://www.foodsafetykorea.go.kr
    "식품안전나라",
    // 정부 기관이에요. https://www.mfds.go.kr
    "식품의약품안전처",
  ],
  // 앞의 일곱은 이 카테고리의 질문 모두이고(2026-12-30에 카테고리 화면에서 봄), 마지막은 부모님 선물을 묻는 질문이에요.
  questions: [
    { slug: "health-vitamins-best-omega3", label: "오메가3" },
    { slug: "health-vitamins-best-multivitamin-2", label: "종합비타민" },
    { slug: "supplement-brands-older-adults-ko", label: "중장년" },
    { slug: "health-best-general-4", label: "부모님 선물" },
    { slug: "trusted-vitamins-supplements-ko", label: "믿을 만한 영양제" },
    { slug: "health-vitamins-best-probiotics", label: "유산균" },
    { slug: "health-vitamins-best-red-ginseng", label: "홍삼" },
    { slug: "health-vitamins-best-kids-supplement", label: "어린이" },
  ],
};
