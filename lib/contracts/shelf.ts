import type { ExternalEvidence, NonEmpty } from "./fact";
import type { SourceUrl } from "./source";
import type { WeekStart } from "./week";

/**
 * 선반: 한 카테고리의 AI 추천 순위에 나온 이름마다 그 이름의 제품을 신고한 회사와 공개 기록을 이어 둔 것.
 *
 * 품목제조 신고만 수만 건이라 화면을 열 때마다 읽을 수 없어요. 그래서 예약 실행이 미리 이어서
 * 작은 파일 하나로 저장하고(2번 묶음), 화면(9번)과 검색 노출(4번)은 그 파일만 읽어요. 잇는
 * 규칙은 8번 묶음에 있어요.
 *
 * 찾아보고 없는 것과, 찾아보지 못했거나 가릴 수 없는 것을 나눠 담아요. 화면도 둘을 다른 말로 적어요.
 */
export interface Shelf {
  version: 1;
  /** 이은 시각, ISO 8601. */
  builtAt: string;
  /** 무엇으로 이었는지. 같으면 다시 잇지 않아요. */
  inputs: string;
  weekStart: WeekStart;
  /** 순위를 받은 시각, ISO 8601. */
  fetchedAt: string;
  category: { key: string; name: string; sourceUrl: SourceUrl };
  /** 약통 라벨에 적는 제품 종류. */
  topicName: string;
  /** 찾아본 자료와 그 기준일. 회수나 처분 자료를 아직 다 받지 못했으면 null. */
  checked: { reports: CheckedSource; recalls: CheckedSource | null; penalties: CheckedSource | null };
  /** 순위 순서. */
  entries: readonly ShelfEntry[];
}

/** 찾아본 자료 하나. 기록 한 건이 아니라 자료 전체를 가리켜요. */
export interface CheckedSource {
  source: string;
  /** 자료 안내 화면. */
  url: string;
  /** 이 날까지의 자료, `YYYY-MM-DD`. */
  asOf: string;
}

export interface ShelfEntry {
  /** GenRank 개체 ID. */
  id: string;
  /** 브랜드 화면의 주소에 쓰는 키. GenRank 슬러그예요. */
  slug: string;
  name: string;
  rank: number;
  /** 지난주 순위. 지난주에 순위에 없었거나 견줄 수 없으면 null(API가 둘을 나눠 주지 않아요). */
  previousRank: number | null;
  /** GenRank.com의 브랜드 페이지. */
  sourceUrl: SourceUrl;
  /** `mark`는 브랜드나 제품이 아닌 이름(인증 표시나 기관)이라 회사를 찾지 않아요. */
  kind: "name" | "mark";
  /**
   * 이 이름의 제품을 신고한 회사. 회사 이름까지 같은 곳, 그다음은 신고가 많은 곳 순서예요. 찾지 못했거나
   * 가릴 수 없으면 비어 있어요.
   */
  makers: readonly ShelfMaker[];
  /** 회사를 가릴 수 없는 까닭. 회사를 이었거나, 찾아봤는데 없으면 null이에요. */
  unsure: UnsureReason | null;
}

/**
 * 회사를 가릴 수 없는 까닭.
 * - `generic`: 원료, 나라, 인증 표시처럼 어느 회사의 제품에나 붙는 말이에요.
 * - `similar`: 비슷한 이름의 제품은 있지만 같은 이름인지 알 수 없어요.
 * - `same-name`: 이름이 같은 업소는 있지만, 이 이름을 붙인 제품은 찾지 못했어요.
 * - `many`: 이 이름의 제품을 신고한 회사가 너무 많아요.
 * - `incomplete`: 신고 자료를 끝까지 받았는지 확인하지 못했어요.
 * - `blocked`: 잘못 이어진 것을 확인하고 뺐어요.
 */
export const UNSURE_REASONS = ["generic", "similar", "same-name", "many", "incomplete", "blocked"] as const;
export type UnsureReason = (typeof UNSURE_REASONS)[number];

/** 찾은 기록. */
export interface Lookup<T> {
  /** 최근 것부터. */
  found: readonly T[];
  /** 끝까지 찾아봤는지. 아니면 비어 있어도 "없음"이 아니고, 찾은 것 말고 더 있을 수 있어요. */
  complete: boolean;
}

/**
 * 이 이름의 제품을 신고한 회사가 맞는지 신고 자료를 보고 확인한 것. 이름만 우연히 같은 다른 회사에 회수나
 * 처분을 붙이지 않으려고, 규칙으로 이은 뒤에 한 번 더 확인해요.
 */
export interface ShelfConfirmation {
  /** AI가 확인했는지, 사람이 확인했는지. */
  by: "ai" | "person";
  /** 근거로 본 제품. 이 회사가 신고한 품목명 그대로예요. 옛 선반 파일이면 null. */
  product: string | null;
  /** 확인한 날, `YYYY-MM-DD`. */
  checkedOn: string;
}

export interface ShelfMaker {
  /** 같은 회사인지 견주는 값. */
  id: string;
  name: string;
  /**
   * 무엇으로 이었는지. `product`는 신고한 제품의 이름이 맞는 것, `company`는 거기에 더해 회사 이름도
   * 순위의 이름과 같은 것이에요. `company`면 `products`에 그 회사의 제품이 모두 들어가요.
   */
  by: "company" | "product";
  /** 신고한 제품 수. `products`에는 최근 것만 담아요. */
  productCount: number;
  products: NonEmpty<ShelfProduct>;
  /** 아직 확인하지 않았으면 null. 그때는 회수와 처분이 비어 있고 `complete`도 false예요. */
  confirmed: ShelfConfirmation | null;
  /** 이 이름의 제품과 같은 회사의 다른 제품이 회수된 기록. */
  recalls: Lookup<ShelfRecall>;
  /** 회사가 받은 행정처분. */
  penalties: Lookup<ShelfPenalty>;
}

export interface ShelfProduct {
  name: string;
  /** 신고된 기능성 문구. */
  functions: string | null;
  /** 신고된 기능성 원재료. */
  ingredients: string | null;
  /** 신고된 섭취 시 주의사항. */
  caution: string | null;
  /** 신고된 먹는 방법. 옛 선반 파일이면 null. */
  intake: string | null;
  /** 신고된 기준규격에서 옮긴 함량. 신고 자료에 기준규격이 없거나 옛 선반 파일이면 null, 글에 함량이 없으면 빈 목록. */
  amounts: readonly ShelfAmount[] | null;
  /** 신고된 기준규격 글 그대로. 함량을 옮기다 빠뜨린 것이 있어도 볼 수 있게 함께 둬요. 없으면 null. */
  standards: string | null;
  evidence: ExternalEvidence;
}

/** 신고된 함량 하나. 신고한 글에서 옮기기만 하고, 셈하거나 단위를 바꾸지 않아요. */
export interface ShelfAmount {
  /** 성분 이름(예: "비타민C"). */
  name: string;
  /** 표시량의 빗금 앞(예: "100 mg"). 나눠 읽을 수 없으면 신고한 글 그대로("표시량의 80 ~ 150%"). */
  amount: string;
  /** 표시량의 빗금 뒤, 그 양이 들어 있는 제품의 무게(예: "1560 mg"). 신고한 글에 없거나 가릴 수 없으면 null. */
  per: string | null;
}

export interface ShelfRecall {
  /** 이 이름의 제품인지(`name`), 회사의 다른 제품인지(`other`), 가릴 수 없는지(`unsure`). */
  about: "name" | "other" | "unsure";
  /** 회수된 제품의 신고번호. 회수 기록에 없으면 null이고, 예전에 만든 파일에는 칸이 없어요. */
  reportNo?: string | null;
  productName: string;
  reason: string | null;
  grade: string | null;
  evidence: ExternalEvidence;
}

export interface ShelfPenalty {
  /** 처분의 종류(예: 시정명령). */
  type: string | null;
  violation: string | null;
  agency: string | null;
  /** 이 날까지 공개돼요, `YYYY-MM-DD`. 지나면 화면에서 빼요. */
  publicUntil: string;
  evidence: ExternalEvidence;
}
