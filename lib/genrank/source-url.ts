import type { SourcePageKind, SourceUrl, SourceUrlBuilder } from "@/lib/contracts";

/**
 * 원본 페이지 주소. 화면의 데이터가 나온 GenRank.com 페이지로 가는 링크를 만들어요.
 *
 * 키가 필요 없는 순수 함수라 `server-only`를 붙이지 않았고, 서버 전용 진입점
 * (`lib/genrank/index.ts`)에서도 내보내지 않아요. 이 파일을 따로 불러 써요.
 *
 * 주소 규칙은 API 문서에 없어서 GenRank.com 한국어 첫 화면의 링크에서 본 형태(카테고리
 * `/ko-kr/c/키`, 개체 `/ko-kr/e/슬러그`, 질문 `/ko-kr/q/슬러그`)를 따랐어요. 개체 페이지에는 응답의
 * `id`가 아니라 `slug`를, 카테고리 페이지에는 `key`를 넣어요. 응답의 `slug`로 만든 개체 주소 하나가
 * 웹 검색에 나오는 실제 페이지 주소와 같은 것을 봤어요. 질문 페이지로 가는 링크는 아직 쓰지 않아요.
 */

export const GENRANK_SITE_ORIGIN = "https://www.genrank.com";

/** 한국어 지수의 사이트 경로 앞부분. */
export const GENRANK_SITE_LOCALE = "ko-kr";

const KIND_SEGMENT: Record<SourcePageKind, string> = {
  category: "c",
  entity: "e",
  question: "q",
};

/**
 * 원본 페이지 주소를 만들어요. 키나 슬러그가 비었거나 경로를 바꾸는 글자(`/`, `?`, `#`,
 * `\`, `.`만으로 된 값)가 있으면 오류를 던져요. 사이트 첫 화면 주소가 출처 링크로
 * 들어가는 일을 막으려는 거예요.
 */
export const sourceUrl: SourceUrlBuilder = (kind, keyOrSlug) => {
  const segment = KIND_SEGMENT[kind];
  if (!segment) throw new Error(`원본 페이지 종류가 아니에요: ${String(kind)}`);
  const value = typeof keyOrSlug === "string" ? keyOrSlug.trim() : "";
  if (value === "" || /[/?#\\]/.test(value) || /^\.+$/.test(value)) {
    throw new Error(`원본 페이지 주소에 쓸 수 없는 키나 슬러그예요: ${JSON.stringify(keyOrSlug)}`);
  }
  return `${GENRANK_SITE_ORIGIN}/${GENRANK_SITE_LOCALE}/${segment}/${encodeURIComponent(value)}` as SourceUrl;
};
