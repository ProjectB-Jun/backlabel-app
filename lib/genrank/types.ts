import type { WeekStart } from "@/lib/contracts";

/**
 * GenRank.com API v2의 매개변수와 응답 본문 모양.
 *
 * 필드 이름과 값의 뜻은 GenRank.com API 문서 2.11.2판(2026-12-20, 글판 /api/v2/docs.md)에서 읽은
 * 것이에요. 이 서비스가 부르는 측정 상태와 카테고리 순위는 실제 응답을 받아 읽고 있어요. 나머지
 * 경로는 부른 적이 없어 확인 전이고, 쓰게 되면 표본 응답으로 이 파일부터 맞춰요.
 *
 * 응답 본문은 값을 바꾸지 않고 그대로 저장해요(이용약관). 그래서 여기 타입은 읽는 쪽이
 * 쓰는 모양을 알려 주는 용도이고, 실행 중에는 측정 주를 읽는 데 필요한 필드만 검사해요.
 */

/** 지수의 언어. 한국어 지수와 영어 지수는 서로 섞이지 않는 별개의 지수예요. */
export type GenRankLanguage = "ko" | "en";

export const DEFAULT_LANGUAGE: GenRankLanguage = "ko";

/** 모든 경로에 공통인 매개변수. */
export interface CommonParams {
  /** 기본값은 한국어 지수(ko). */
  language?: GenRankLanguage;
}

// ---------------------------------------------------------------------------
// 매개변수
// ---------------------------------------------------------------------------

/** GET /runs: 측정 상태. */
export interface MeasurementStatusParams extends CommonParams {
  /** 기본 national. */
  scope?: "national" | "regional";
  /** 최근 몇 주의 측정을 받을지. 1~26, 문서의 기본값은 4. */
  weeks?: number;
}

/** GET /categories/{key}/rankings: 카테고리 순위. */
export interface CategoryRankingParams extends CommonParams {
  categoryKey: string;
  /** 받을 측정 주. 없으면 보관된 가장 최근 판. */
  week?: WeekStart;
  /** 1~100, 문서의 기본값은 50. */
  limit?: number;
  /** 0~10000, 문서의 기본값은 0. */
  offset?: number;
}

/** GET /categories/{key}/history: 순위 이력. */
export interface RankingHistoryParams extends CommonParams {
  categoryKey: string;
  /** 보관된 판 몇 개. 1~104, 문서의 기본값은 26. */
  weeks?: number;
  /** 위에서 몇 개. 1~50, 문서의 기본값은 10. */
  top?: number;
  /** 순위와 상관없이 이력에 더할 개체의 ID나 슬러그. */
  entity?: string;
}

/** GET /categories/{key}/matrix: AI 서비스별 표. */
export interface AiBreakdownParams extends CommonParams {
  categoryKey: string;
  /** 개체 수. 1~50, 문서의 기본값은 15. */
  limit?: number;
  /** 순위와 상관없이 표에 넣을 개체의 ID나 슬러그. 5개까지. */
  pin?: readonly string[];
}

/** GET /categories/{key}/citations: 인용 출처. */
export interface CitationSourcesParams extends CommonParams {
  categoryKey: string;
  /** 받을 측정 주. 없으면 그 카테고리에 인용이 있는 가장 최근 주. */
  week?: WeekStart;
  /** 도메인 수. 1~50, 문서의 기본값은 20. */
  limit?: number;
  /** 도메인마다 보여 줄 페이지 수. 0~10, 문서의 기본값은 3. */
  urls?: number;
}

/** GET /entities/{id}: 개체 상세. */
export interface EntityDetailParams extends CommonParams {
  /** 개체 ID나 슬러그. */
  entityId: string;
  /**
   * 이 응답을 어느 측정 주의 것으로 저장할지. 이 경로의 응답에는 측정 주 필드가 없고
   * 최근 4주를 모은 값이에요. 그래서 수집기가 측정 상태에서 읽은 가장 최근의 끝난 주를
   * 넘겨요.
   */
  asOfWeek: WeekStart;
}

/** GET /questions/{slug}/results: 질문 하나의 이번 주 답. */
export interface QuestionResultsParams extends CommonParams {
  slug: string;
  /** 받을 측정 주. 없으면 끝난 가장 최근 주. */
  week?: WeekStart;
}

// ---------------------------------------------------------------------------
// 응답 본문
// ---------------------------------------------------------------------------

/**
 * 모든 응답에 붙는 meta. 문서는 필드 목록을 싣지 않았고 아래 두 개만 언급해요.
 * 나머지 필드는 그대로 남겨 둬요.
 */
export interface GenRankMeta {
  /** 답을 계산한 시각, ISO 8601 UTC. ETag는 이 값을 무시해요. */
  generated_at?: string;
  methodology_version?: string;
  [field: string]: unknown;
}

export type GeoMode = "city" | "metro" | "country";

export interface CategoryRef {
  key: string;
  name_ko: string;
  name_en: string;
  level: number;
  geo_mode: GeoMode;
}

export type RunStatus = "running" | "completed" | "failed";

export interface RunRow {
  id: string;
  week_start: string;
  scope: "national" | "regional";
  /** v4.0 전의 측정은 null. */
  language: GenRankLanguage | null;
  trigger_type: string;
  status: RunStatus;
  questions_total: number;
  questions_completed: number;
  started_at: string;
  completed_at: string;
  routes: { batch: number; direct: number; openrouter: number };
}

export interface MeasurementStatusBody {
  meta: GenRankMeta;
  runs: RunRow[];
}

export interface RankingRow {
  id: string;
  slug: string;
  name: string;
  rank: number;
  /** 순위의 바탕인 가중 합. 상한이 없어서 같은 카테고리, 같은 주 안에서만 견줘요. */
  score: number;
  /** 새로 들어왔거나 견줄 수 없으면 null. */
  previous_rank: number | null;
}

export interface CategoryRankingBody {
  meta: GenRankMeta;
  category: CategoryRef;
  week_start: string;
  previous_week: string;
  methodology_version: string;
  total: number;
  offset: number;
  rankings: RankingRow[];
}

export interface RankingHistoryBody {
  meta: GenRankMeta;
  category: CategoryRef;
  /** 오래된 주부터. 측정 방법의 큰 판이 바뀌면 이어진 이력이 아니에요. */
  weeks: { week_start: string; methodology_version: string }[];
  entities: { id: string; slug: string; name: string; current_rank: number }[];
  points: { week_start: string; entity_id: string; rank: number; score: number }[];
}

export interface AiBreakdownBody {
  meta: GenRankMeta;
  category: CategoryRef;
  window: { from_week: string; to_week: string };
  surfaces: { model_id: string; name: string; role: "scored" | "observed"; weight: number }[];
  rows: {
    id: string;
    slug: string;
    name: string;
    /** 그 카테고리에서 순위가 없는 고정 개체는 null. */
    rank: number | null;
    pinned: boolean;
    /** surfaces와 같은 순서. */
    cells: { model_id: string; trials: number; mentions: number }[];
    total: { trials: number; mentions: number };
  }[];
}

export type CitationSourceType =
  | "portal"
  | "social"
  | "community"
  | "directory"
  | "shopping"
  | "media"
  | "reference"
  | "public"
  | "other";

export interface CitationByModel {
  model_id: string;
  responses: number;
  questions: number;
  answers: number;
}

export interface CitationSourcesBody {
  meta: GenRankMeta;
  category: CategoryRef;
  /** 그 카테고리에 아직 인용이 없으면 null. */
  week_start: string | null;
  /** 최근 주부터. */
  weeks: string[];
  /** 2026-10-18 전에 보관된 주는 비어 있어요. */
  answers: { model_id: string; asked: number; answers: number; cited_answers: number }[];
  types: { type: CitationSourceType; by_model: CitationByModel[] }[];
  domains: {
    domain: string;
    type: CitationSourceType;
    responses: number;
    questions: number;
    models: number;
    by_model: CitationByModel[];
    urls: { url: string; title: string; responses: number }[];
  }[];
}

export interface EntityDetailBody {
  meta: GenRankMeta;
  entity: {
    id: string;
    slug: string;
    name: string;
    type: string;
    aliases: string[];
    website: string;
    region_id: string;
    parent_entity_id: string;
    categories: CategoryRef[];
    description: string;
    /** 전국 지수에서는 null. */
    region: {
      id: string;
      slug: string;
      level: "sido" | "sigungu" | "district";
      parent_id: string;
      name_ko: string;
      name_en: string;
    } | null;
    parent: { id: string; slug: string; name: string } | null;
    score_summary: {
      inclusion_rate_4w: number;
      trials_4w: number;
      mentions_4w: number;
      questions: number;
    };
  };
  questions: {
    slug: string;
    text: string;
    status: "active" | "retired";
    from_week: string;
    to_week: string;
    inclusion_rate_4w: number;
    mean_rank: number;
    models: {
      model_id: string;
      trials: number;
      mentions: number;
      mean_rank: number;
      /** 인용을 개체에 잇기 전에는 null. */
      cited: number | null;
    }[];
  }[];
  peers: {
    id: string;
    slug: string;
    name: string;
    category_key: string;
    rank: number;
    inclusion_rate_4w: number;
  }[];
}

/** API 문서 2.13.1판(2026-12-22)에서 읽은 모양이에요. 실제 응답은 아직 받아 보지 않아서, 읽는 쪽이 모양을 다시 봐요. */
export interface QuestionResultsBody {
  meta: GenRankMeta;
  question: { id: string; slug: string; text: string; status: "active" | "retired" };
  week_start: string;
  methodology_version: string;
  models: { model_id: string; name: string; provider: string; weight: number }[];
  responses: {
    model_id: string;
    week_start: string;
    /** AI가 답한 글 그대로. */
    response_text: string;
    entities: { id: string; slug: string; name: string; rank: number; role: string }[];
    status: "ok" | "empty" | "failed";
  }[];
}

/** 오류 본문. 문서의 모든 오류는 이 모양이에요. */
export interface GenRankErrorBody {
  error: string;
  code: string;
  /** 429일 때만. */
  retry_after_seconds?: number;
  /** 429일 때만. ISO 8601 UTC. */
  retry_at?: string;
  remaining?: { day: number | null; month: number | null };
  [field: string]: unknown;
}

/** 301(합쳐진 개체) 본문. 문서는 redirected_to만 적었어요. */
export interface GenRankMovedBody {
  redirected_to?: { id: string; slug: string };
  [field: string]: unknown;
}

/**
 * 성공한 응답(fresh)의 `data`. 본문은 그대로 두고, 수집기가 함께 저장해야 하는 값을
 * 곁에 붙여요. 조건부 요청 값(ETag, Last-Modified)은 결과의 `validators`에 있어요.
 */
export interface GenRankPayload<Body> {
  /** API가 준 응답 본문 그대로. */
  body: Body;
  /**
   * X-GenRank-Stale 머리말 값. 색인이 제때 답하지 않아 예전에 계산한 답을 돌려줬을 때,
   * 그 답을 계산한 시각(ISO 8601 UTC)이에요. 이런 답의 측정 상태는 이미 끝난 주를
   * 아직 측정 중으로 보여 줄 수 있어요. 새로 계산한 답이면 null.
   */
  staleSince: string | null;
  /** 응답이 알려 준 측정 방법의 판. meta나 본문에 없으면 null. */
  methodologyVersion: string | null;
}
