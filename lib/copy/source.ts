import type { SourcePageKind } from "@/lib/contracts";

/**
 * 근거 줄의 문구. 출처 표기는 "출처: GenRank.com"이에요.
 * 모양: 출처: GenRank.com · 2026년 12월 20일 주 · 원본 보기
 */
export const SOURCE_COPY = {
  label: "출처: GenRank.com",
  /** 원본 링크의 글. 페이지 종류를 알면 무엇의 원본인지 적어요. */
  originalLink: {
    category: "카테고리 원본 보기",
    entity: "브랜드 원본 보기",
    question: "질문 원본 보기",
  } satisfies Record<SourcePageKind, string>,
  originalLinkDefault: "원본 보기",
  /** 화면 읽기 도구에만 들리는 글. */
  opensInNewTab: "(GenRank.com, 새 창)",
  derived: "자체 집계",
  derivedNote: "GenRank.com 값으로 이 사이트가 계산한 값이에요.",
  /** 외부 자료를 함께 쓴 사실의 근거 줄에 이어 적는 글. */
  external: (source: string, asOf: string) => `${source} ${asOf} 기준`,
  /** 접어 둔 근거 줄에서, 회사와 기록을 찾은 외부 자료의 이름. */
  publicRecords: "식품안전나라",
  externalOpensInNewTab: "(새 창)",
  fetchedAt: (when: string) => `${when}에 받아 온 값`,
  moreEvidence: "근거 더 보기",
} as const;
