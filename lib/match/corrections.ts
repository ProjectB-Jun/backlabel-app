/**
 * 근거를 보고 고친 것. AI 도구가 찾아 적은 것도 있어요. 규칙만으로는 틀리는 이름을 여기에 적으면 배포한 뒤 다음 예약 실행 때 화면에
 * 반영돼요. GenRank 개체 ID로 찾아서, GenRank.com이 이름을 조금 바꿔도 풀리지 않아요. 무엇을 보고
 * 확인했는지 줄마다 남겨요. 순위에 나온 이름과 식품안전나라 신고 자료만 보고 적어요.
 */
export interface Correction {
  /** 적을 때의 이름. 사람이 알아보려고 적고, 잇는 데는 쓰지 않아요. */
  name: string;
  /**
   * 같은 것을 가리키는 다른 이름과, 이 이름의 것으로 확인한 하위 제품(`가나다 코어`). 괄호 안의 말에서
   * 짐작하지 않고 여기 적은 것만 써요.
   */
  aliases?: readonly string[];
  /** 잇지 않을 회사의 인허가번호. `"all"`이면 그 이름은 어느 회사에도 잇지 않아요. */
  blocked?: readonly string[] | "all";
}

/** 열쇠는 GenRank 개체 ID예요. */
export type Corrections = Readonly<Record<string, Correction>>;

export const CORRECTIONS: Corrections = {
  // 같은 순위에 "정관장 (KGC인삼공사 브랜드)"라는 이름이 함께 있어서, 두 이름이 같은 브랜드를 가리켜요(2026-12-29에 봄).
  "1fc82dc0-98c7-4e07-bccb-6da035b3fc40": { name: "KGC인삼공사 정관장", aliases: ["정관장"] },
};
