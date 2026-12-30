/**
 * 원본 페이지 주소: 화면의 데이터가 나온 GenRank.com 페이지로 가는 링크.
 *
 * 데이터를 보여 주는 곳마다 그 데이터가 나온 GenRank.com 페이지(카테고리, 브랜드, 질문)로
 * 가는 링크를 달아요. 사이트 첫 화면 주소로는 그 데이터를 찾아갈 수 없어요. 그래서 원본 주소는 1번 묶음의 `sourceUrl()`만 만들 수 있는 별도 타입으로 두고,
 * 출처 표시 부품은 이 타입만 받아요. 아무 문자열이나 첫 화면 주소를 넣으면 타입 검사에서
 * 걸려요.
 *
 * 주소 규칙은 API 문서에 없어요. 사이트 첫 화면에서 본 형태는 카테고리
 * `/ko-kr/c/키`, 개체 `/ko-kr/e/슬러그`, 질문 `/ko-kr/q/슬러그`이고 응답에 slug 값이 있어요.
 */
export const SOURCE_PAGE_KINDS = ["category", "entity", "question"] as const;

export type SourcePageKind = (typeof SOURCE_PAGE_KINDS)[number];

export type SourceUrl = string & { readonly __brand: "GenRankSourceUrl" };

/** 1번 묶음(lib/genrank/)이 구현하는 함수의 모양. */
export type SourceUrlBuilder = (kind: SourcePageKind, keyOrSlug: string) => SourceUrl;
