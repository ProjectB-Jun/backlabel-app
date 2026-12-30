import type { SnapshotParams } from "./snapshot";
import type { SourceUrl } from "./source";
import type { WeekStart } from "./week";

/**
 * 사실 한 건과 그 근거. 핵심 화면(9번)이 만들고, 화면 공통(3번)의 부품이 근거와 함께 보여 줘요.
 *
 * 화면에 내는 사실마다 어느 측정 주의 어느 응답, 어느 외부 기록, 기준일을 함께 싣도록
 * 모양으로 강제해요. 보는 사람이 사실의 근거를 따라가 확인할 수 있게 하려는 거예요.
 *
 * - GenRank 근거는 한 건 이상 있어야 해요. 화면의 핵심 결과는 GenRank.com API 응답으로
 *   만든다는 원칙을 타입으로도 지키려는 거예요.
 * - 외부 근거는 없어도 돼요. 있으면 모두 적어요.
 * - API가 준 값을 그대로 쓰지 않고 계산했으면 `derived: true`로 두고 화면에
 *   자체 집계라고 적어요. 계산한 값을 GenRank.com의 결과처럼 보이지 않게 하려는 거예요.
 */

/** 한 개 이상인 목록. */
export type NonEmpty<T> = readonly [T, ...T[]];

/** GenRank 근거: 어느 측정 주의 어느 응답인지와, 그 데이터가 나온 GenRank.com 페이지. */
export interface GenRankEvidence {
  weekStart: WeekStart;
  /** 저장본의 API 경로와 매개변수. 검토자가 저장본과 대조할 때 써요. */
  path: string;
  params: SnapshotParams;
  /** 받은 시각, ISO 8601. */
  fetchedAt: string;
  /** 화면에 다는 원본 링크. */
  sourceUrl: SourceUrl;
}

/** 외부 근거: 어느 자료의 어느 기록인지와 그 기준일. */
export interface ExternalEvidence {
  source: string;
  recordId: string;
  /** 기록의 기준일, `YYYY-MM-DD`. */
  asOf: string;
  /** 사람이 열어 볼 수 있는 원본 주소. */
  url: string;
}

export interface FactEvidence {
  genrank: NonEmpty<GenRankEvidence>;
  external: readonly ExternalEvidence[];
}

export interface Fact<Value> {
  value: Value;
  evidence: FactEvidence;
  /** 이 사실의 기준일, `YYYY-MM-DD`. 보통 가장 최근 근거의 측정 주나 기준일이에요. */
  asOf: string;
  /** API가 준 값을 그대로 쓰지 않고 계산한 값이면 true. */
  derived: boolean;
}

/**
 * 이번 주와 지난주의 값. 첫 화면의 "지난주와 달라진 것" 칸에 써요.
 * 지난주 저장본이 없으면 `previous`는 null이에요. 보통 `Fact<WeekOverWeek<number>>`처럼
 * 쓰고, 두 주의 GenRank 근거를 모두 싣고 `derived: true`로 둬요.
 */
export interface WeekOverWeek<Value> {
  current: Value;
  previous: Value | null;
}
