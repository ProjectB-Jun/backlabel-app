import type { SourceUrl, TrayLink } from "@/lib/contracts";
import type { DailyAmount, DrawnPill, PillKind, UnreadReason } from "@/lib/pill";

/**
 * 알을 신고한 회사에서 찾은 기록.
 * - `waiting`: 이 이름의 제품을 신고한 회사가 맞는지 확인하기 전이라 찾아보지 않았어요.
 * - `unsearched`: 이 회사의 기록은 아직 찾아보지 않았어요.
 * - `unknown`: 저장해 둔 기록을 읽지 못했어요.
 */
export type PillRecords =
  | "waiting"
  | "unsearched"
  | "unknown"
  | {
      /** 이 알의 제품이 회수된 수. */
      own: number;
      /** 그 회사가 받은 나머지 회수. */
      company: number;
      /** 나머지 회수가 모두 다른 제품인 것을 번호로 확인했는지. */
      otherProducts: boolean;
      penalties: number;
      /** 회수를 끝까지 찾아봤는지. */
      recallsChecked: boolean;
      penaltiesChecked: boolean;
    };

/** 쟁반에 놓는 알 하나. 신고 하나에서 읽은 값이에요. */
export interface PillItem extends DrawnPill {
  /** 신고한 품목명과 회사. */
  name: string;
  company: string | null;
  kind: PillKind;
  unit: string;
  daily: readonly DailyAmount[];
  /** 색을 신고에서 읽었는지. */
  known: boolean;
  /** 어림한 길이와 두께, 길이의 범위. mm. */
  length: number;
  width: number;
  min: number;
  max: number;
  link: TrayLink;
  /** AI가 말한 이름과 GenRank.com의 브랜드 페이지. */
  said: string;
  entityUrl: SourceUrl;
  /** 이 알을 신고한 회사가 나오는, 이 이름의 회사 화면. 그 화면에 그 회사가 없으면 null이에요. */
  companyHref: string | null;
  /** 신고한 회사의 회수와 행정처분. */
  records: PillRecords;
  /** 이 이름을 말한 AI와 질문. 아직 답을 받지 못했으면 비어 있어요. */
  models: readonly string[];
  questions: readonly string[];
  /** 신고한 글. */
  intake: string | null;
  look: string | null;
}

/** 쟁반의 칸, 담은 알처럼 그림과 이름, 크기만 쓰는 곳에 넘기는 값. */
export type TrayPill = DrawnPill & Pick<PillItem, "name" | "unit" | "length" | "width" | "link">;

/** 알을 그리지 못한 이름. `reason`이 null이면 신고를 찾지 못한 거예요. */
export interface MissingItem {
  id: string;
  said: string;
  entityUrl: SourceUrl;
  reason: UnreadReason | null;
}
