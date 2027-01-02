import type { CheckedSource } from "./shelf";
import type { SourceUrl } from "./source";
import type { WeekStart } from "./week";

/**
 * 쟁반: 이번 주 AI 답변에 나온 이름마다 이어진 품목제조 신고를 모은 것. 화면은 이 신고의 글에서 알의 크기와 생김새를
 * 읽어 그려요.
 *
 * 신고가 수만 건이라 화면을 열 때마다 찾을 수 없어요. 그래서 예약 실행이 선반을 만들 때 함께 만들어 작은 파일 하나로
 * 저장해요. 글을 읽는 규칙(`lib/pill/`)이 바뀌어도 파일을 다시 만들지 않게, 읽은 결과가 아니라 신고한 글을 담아요.
 */
export interface Tray {
  version: 1;
  /** 만든 시각, ISO 8601. */
  builtAt: string;
  /** 무엇으로 만들었는지. 같으면 다시 만들지 않아요. */
  inputs: string;
  weekStart: WeekStart;
  /** 순위를 받은 시각, ISO 8601. */
  fetchedAt: string;
  category: { key: string; name: string; sourceUrl: SourceUrl };
  /** 찾아본 신고 자료와 기준일. */
  reports: CheckedSource;
  /** 이번 주에 답을 받은 질문. 아직 받지 못했으면 비어 있어요. */
  questions: readonly TrayQuestion[];
  /** 이번 주 답을 읽지 못한 질문의 수. 아직 받지 못했거나, 없어졌거나, 응답의 모양이 달라요. 세지 않았으면 null. */
  unreadQuestions: number | null;
  /** 순위의 이름이 먼저, 그다음은 질문의 답에만 나온 이름이에요. */
  names: readonly TrayName[];
  /** 저장해 둔 신고 전체에서 알을 몇 건이나 읽는지. 세지 않았으면 null. */
  coverage: TrayCoverage | null;
}

/** AI가 말한 이름 하나와 그 이름의 신고. */
export interface TrayName {
  /** GenRank 개체 ID. */
  id: string;
  slug: string;
  name: string;
  /** GenRank.com의 브랜드 페이지. */
  sourceUrl: SourceUrl;
  /** 카테고리 순위. 받은 순위 안에 없으면 null. */
  rank: number | null;
  /** 어느 질문에서 어느 AI가 이 이름을 말했는지. */
  said: ReadonlyArray<{ question: string; models: readonly string[] }>;
  /** 이름이 똑같은 신고 먼저, 그다음은 최근에 신고한 것부터. 찾지 못했으면 비어 있어요. */
  filings: readonly TrayFiling[];
}

/**
 * 신고가 AI가 말한 이름과 얼마나 맞는지.
 * - `same`: 신고한 품목명이 AI가 말한 이름과 똑같아요(띄어쓰기와 앞에 붙은 브랜드 이름은 가리지 않아요).
 * - `brand`: AI가 브랜드만 말했고, 그 브랜드 이름으로 신고한 제품이에요. AI가 이 제품을 말한 것은 아니에요.
 * - `similar`: 이름이 비슷하지만 똑같지는 않아요. 다른 제품일 수 있어요.
 */
export const TRAY_LINKS = ["same", "brand", "similar"] as const;
export type TrayLink = (typeof TRAY_LINKS)[number];

/** 신고 하나에서 알을 읽는 데 쓰는 글. 신고한 그대로예요. */
export interface TrayFiling {
  reportNo: string;
  /** 신고한 품목명. */
  name: string;
  /** 신고한 회사. 만든 곳이나 파는 곳과 다를 수 있어요. */
  company: string | null;
  /** 신고한 날, `YYYY-MM-DD`. */
  filedOn: string;
  link: TrayLink;
  /** 섭취방법. */
  intake: string | null;
  /** 기준규격. */
  standards: string | null;
}

export interface TrayQuestion {
  slug: string;
  text: string;
  /** GenRank.com의 질문 페이지. */
  sourceUrl: SourceUrl;
  weekStart: WeekStart;
  answers: readonly TrayAnswer[];
}

/** AI 답 하나에서 센 것. 답의 글은 담지 않고, 크기나 알 수를 말한 자리만 짧게 옮겨요. */
export interface TrayAnswer {
  model: string;
  modelName: string;
  /** 답에 나온 이름의 수. */
  names: number;
  /** 알의 크기나 삼키기를 말한 자리. 찾지 못했으면 null. */
  size: string | null;
  /** 하루에 몇 알인지 말한 자리. 찾지 못했으면 null. */
  count: string | null;
  /**
   * 알의 길이를 mm나 cm로 적은 자리, 삼키기를 말한 자리, 회수나 행정처분을 말한 자리. 찾지 못했으면 null. 예전에 만든 파일에는
   * 없어요. 그때는 세지 않은 것이라, 없다고 적으면 안 돼요.
   */
  length?: string | null;
  swallow?: string | null;
  record?: string | null;
}

/** 신고를 몇 건이나 읽는지. */
export interface TrayCoverage {
  /** 본 신고의 수. */
  total: number;
  /** 하루 알 수, 무게, 모양을 모두 읽은 수. */
  read: number;
  /** 그 가운데 섭취방법과 표시량의 무게가 서로 맞은 수. */
  matched: number;
  /**
   * 하루에 여러 알이고 두 칸에 모두 무게가 있는 신고에서, 표시량의 무게가 하루 무게인 수와 아닌 수. 표시량만 있는 신고의
   * 알을 그려도 될지 정하는 근거예요. 예전에 만든 파일에는 없어요.
   */
  label?: { daily: number; other: number };
  /** 읽지 못한 까닭마다의 수. 까닭은 `lib/pill/`의 `UNREAD_REASONS`예요. */
  unread: Readonly<Record<string, number>>;
}
