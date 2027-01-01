import {
  HOME_TOPIC,
  type GenRankEndpoint,
  type SnapshotKey,
  type SnapshotParams,
  type SourcePageKind,
  type WeekStart,
} from "@/lib/contracts";

/**
 * 무엇을 얼마나 받을지(수집 계획)와 호출 한도.
 *
 * 측정 상태를 먼저 보고, 새 주의 측정이 끝났으면 첫 화면에 쓸 카테고리 순위와 질문마다의 답을 한 번씩 받아요.
 * 카테고리와 질문은 lib/contracts/topic.ts가 정해요. 카테고리를 정하지 않았으면(null) 순위는 받지 않아요.
 *
 * 수집기(collector.ts)는 GenRank 경로의 모양을 모르고, 아래 `CollectPlan`의 함수로만
 * 저장본 열쇠, 본문, 원본 주소를 얻어요. GenRank에 맞춘 계획은 수집기 경로
 * (app/api/collect/genrank-plan.ts)가 1번 묶음의 함수로 만들어요.
 */
export interface CollectItem {
  endpoint: GenRankEndpoint;
  /** 접근 함수에 넘길 매개변수. 측정 주(`week`, `asOfWeek`)는 수집기가 채워요. */
  params: SnapshotParams;
  /** 끝난 측정 주를 어느 매개변수로 넘길지. 없으면 넘기지 않아요. */
  weekParam?: "week" | "asOfWeek";
  /**
   * 개체 ID가 담긴 매개변수 이름. 합쳐진 개체(301)가 새 ID를 알려 주면 다음부터 이
   * 매개변수를 새 ID로 바꿔 불러요.
   */
  idParam?: string;
  /**
   * true면 "측정이 끝나지 않은 주"(week_not_measured) 응답을 실패로 세지 않고, 그 주에
   * 순위 밖인 것으로 기록해요. 순위에서 빠진 개체의 상세가 매주 이렇게 와요.
   */
  absentWhenNotMeasured?: boolean;
  /**
   * true면 응답을 받지 못했거나 모양이 문서와 달라도 실행을 멈추지 않고 다음 경로로 가요. 받은 것으로 치지 않아서 다음
   * 실행이 다시 받아요. 없어도 화면이 나오는 자료에만 써요.
   */
  retryLater?: boolean;
  /** 원본 페이지 주소를 만들 재료. 매개변수 값이나 응답 본문의 슬러그. */
  source?: { kind: SourcePageKind; param: string } | { kind: SourcePageKind; bodySlug: true };
}

/** 새 응답의 `data`에서 저장할 값. */
export interface UnwrappedData {
  /** API가 준 응답 본문 그대로. */
  body: unknown;
  methodologyVersion: string | null;
  /** 예전에 계산한 답이면 그 시각. 새로 계산한 답이면 null. */
  staleSince: string | null;
}

export interface CollectPlan {
  /** 매 실행 처음에 부르는 측정 상태 경로. 응답은 그대로 저장본으로도 남겨요. */
  status: CollectItem;
  /** 끝난 측정 주마다 한 번씩 받을 경로. 한 실행에 다 못 받으면 다음 실행이 이어받아요. */
  items: readonly CollectItem[];
  /** 측정 상태 응답의 본문에서 측정이 끝난 가장 최근 주. 없으면 null. */
  finishedWeek: (statusBody: unknown) => WeekStart | null;
  /**
   * 저장본 열쇠의 경로와 매개변수. 측정 주(`week`, `asOfWeek`)는 넣지 않아요.
   * 측정 주는 저장본에 따로 있고, 열쇠에 넣으면 주마다 다른 열쇠가 되어 지난주와 견줄 수
   * 없어요. 매개변수가 틀려 열쇠를 만들 수 없으면 null.
   */
  keyFor: (item: CollectItem, params: SnapshotParams) => Omit<SnapshotKey, "source"> | null;
  /** 새 응답의 `data`에서 본문과 곁값을 꺼내요. */
  unwrap: (data: unknown) => UnwrappedData;
  /** 원본 페이지 주소. 만들 수 없으면 null. */
  sourceUrlFor: (item: CollectItem, params: SnapshotParams, body: unknown) => string | null;
}

/** 측정 주를 담는 매개변수 이름. 저장본 열쇠에서 빼요. */
export const WEEK_PARAMS = ["week", "asOfWeek"] as const;

/** 매개변수에서 측정 주를 뺀 새 객체. */
export function withoutWeekParams(params: SnapshotParams): SnapshotParams {
  const out: Record<string, string | number | boolean> = {};
  for (const [name, value] of Object.entries(params)) {
    if (!(WEEK_PARAMS as readonly string[]).includes(name)) out[name] = value;
  }
  return out;
}

export interface CollectLimits {
  /** 한국 날짜 하루에 부를 수 있는 최대 호출 수. */
  perDay: number;
  /** 측정 주(일요일 시작) 한 주에 부를 수 있는 최대 호출 수. */
  perWeek: number;
  /** 한 번 실행에 부르는 최대 호출 수. */
  perRun: number;
  /** 호출 사이 최소 간격(밀리초). */
  minIntervalMs: number;
  /** 한 번 실행에서 새 호출을 시작하지 않는 시점(밀리초). 함수 최대 실행 시간보다 짧게 둬요. */
  runBudgetMs: number;
  /**
   * 호출 몇 건마다 예산을 먼저 잡아 상태 파일에 쓸지. 함수가 강제로 끝나도 호출 수가
   * 모자라게 세지 않게 하려는 거예요. 작을수록 정확하지만 Blob 쓰기가 늘어요.
   */
  persistEvery: number;
  /** 실행 중 표시가 유효한 시간(밀리초). 이 안에 다른 실행이 오면 건너뛰어요. */
  leaseMs: number;
  /** 429가 기다릴 시간을 알려 주지 않았을 때 쉬는 시간(초). */
  defaultRetryAfterSeconds: number;
  /** 한 실행에서 `retryLater` 경로를 몇 번까지 실패해 볼지. 넘으면 나머지도 다음 실행으로 미뤄요. */
  laterPerRun: number;
}

/**
 * 호출 예산: 하루 80건, 주 160건. 2027년 1월 20일 뒤의 기본 한도(분당 10건, 하루 100건,
 * 한 달 1,000건)와, 기본 한도가 적용되는 일요일(하루 100건)보다 낮게 잡았어요. 같은 키로
 * 다른 도구(측정 스크립트 같은 것)가 하루 20건쯤 쓸 여유를 남기려는 거예요.
 * 요일마다 다르게 두지 않고 한 값으로 둬요. 요일과 기간을 가르는 코드와 시험이 늘지 않아요.
 * 간격 7초면 분당 8.6건으로 기본 분당 한도 10건 아래예요.
 * 한 실행 30건 x 7초 = 210초로, 실행 예산 240초 안에 들어가요.
 * 질문의 답이 한 주 내내 실패해도 실행마다 세 번만 다시 불러서, 하루 네 번 실행에 한 주 120건을 넘지 않아요.
 */
export const COLLECT_LIMITS: CollectLimits = {
  perDay: 80,
  perWeek: 160,
  perRun: 30,
  minIntervalMs: 7_000,
  runBudgetMs: 240_000,
  persistEvery: 5,
  leaseMs: 6 * 60_000,
  defaultRetryAfterSeconds: 60,
  laterPerRun: 3,
};

/** 측정 상태 경로. */
export const MEASUREMENT_STATUS_ITEM: CollectItem = {
  endpoint: "measurementStatus",
  params: {},
};

/** 첫 화면에 쓸 이름의 수. 순위 전체가 아니라 앞쪽만 받아요. */
export const RANKING_SIZE = 20;

/** 첫 화면 카테고리의 순위. 카테고리를 정하지 않았으면 null. */
export const RANKING_ITEM: CollectItem | null = rankingItem(HOME_TOPIC.categoryKey);

export function rankingItem(categoryKey: string | null): CollectItem | null {
  if (categoryKey === null) return null;
  return {
    endpoint: "categoryRanking",
    params: { categoryKey, limit: RANKING_SIZE },
    weekParam: "week",
    source: { kind: "category", param: "categoryKey" },
  };
}

/**
 * 질문마다의 답. 없어진 질문(`not_found`)과 그 주에 답이 없는 질문은 건너뛰고, 받지 못했거나 모양이 다른 질문은 다음
 * 실행이 다시 받아요. 질문 하나 때문에 다른 질문이나 순위를 못 받는 일은 없어요.
 */
export const questionItem = (slug: string): CollectItem => ({
  endpoint: "questionResults",
  params: { slug },
  weekParam: "week",
  absentWhenNotMeasured: true,
  retryLater: true,
  source: { kind: "question", param: "slug" },
});

/** 끝난 측정 주마다 받을 경로. 첫 화면이 꼭 쓰는 순위를 맨 먼저 받아요. */
export const COLLECT_ITEMS: readonly CollectItem[] = [
  ...(RANKING_ITEM ? [RANKING_ITEM] : []),
  ...HOME_TOPIC.questions.map(({ slug }) => questionItem(slug)),
];
