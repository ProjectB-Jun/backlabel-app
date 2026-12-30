import "server-only";

/**
 * GenRank.com API 접근의 서버 전용 진입점. 수집기(app/api/collect)만 불러요. 화면은 저장본만 읽어요.
 *
 * - `createGenRankClient`, `getGenRankClient`: 키를 실어 경로를 부르는 함수들
 * - `latestCompletedWeek`, `isWeekCompleted`: 측정 상태 읽기
 * - `ENDPOINT_SPECS`, `requestUrl`: 요청 경로와 매개변수(저장본 열쇠에 써요)
 *
 * 원본 페이지 주소(`sourceUrl`)는 키가 필요 없어서 이 진입점에 넣지 않았어요.
 * `lib/genrank/source-url`에서 따로 불러요.
 */
export * from "./client";
export * from "./endpoints";
export * from "./limiter";
export * from "./response";
export * from "./runs";
export * from "./types";
