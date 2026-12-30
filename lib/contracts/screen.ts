import type { SourceUrl } from "./source";
import type { WeekStart } from "./week";

/**
 * 화면 상태와 출처 표시 부품의 약속. 3번 묶음(components/)이 만들고 9번 묶음이 써요.
 */
export const SCREEN_STATUSES = ["ok", "empty", "stale", "error", "loading"] as const;

/**
 * - ok: 이번 측정 주의 저장본을 보여 줌
 * - empty: 저장본은 있으나 결과가 비어 있음
 * - stale: 수집이 실패해 지난 저장본을 보여 줌(측정 주를 함께 적음)
 * - error: 보여 줄 저장본이 없음
 * - loading: 느린 응답을 기다림
 */
export type ScreenStatus = (typeof SCREEN_STATUSES)[number];

export interface ScreenState {
  status: ScreenStatus;
  /** 화면에 적을 측정 주. 보여 줄 저장본이 없으면 null. */
  weekStart: WeekStart | null;
}

/**
 * 출처 표시 부품이 받는 값. 측정 주와 원본 주소는 반드시 받아요. 둘 중 하나가 없으면
 * 타입 검사에서 걸려 빌드가 실패해요. 화면에는 "출처: GenRank.com"과
 * 측정 주, 원본 링크를 함께 적어요.
 */
export interface SourceAttributionProps {
  weekStart: WeekStart;
  sourceUrl: SourceUrl;
}
