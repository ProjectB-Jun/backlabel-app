import type { GenRankValidators, RateRemaining } from "./genrank";
import type { FoodSafetyCollectorStatus } from "./foodsafety";
import type { SourceUrl } from "./source";
import type { TrayCoverage } from "./tray";
import type { WeekStart } from "./week";

/**
 * 저장본의 약속. 2번 묶음(lib/snapshot/)이 만들고 화면(9번)과 검색 노출(4번)이 써요.
 *
 * 화면은 GenRank API를 직접 부르지 않고 수집기가 써 둔 저장본만 읽어요. 그래서 방문이
 * 많아도 API 호출 수가 늘지 않아요.
 * 저장본은 배포 서비스의 저장 기능에 두고 공개 저장소에는 넣지 않아요.
 *
 * `methodologyVersion`은 API 문서에서 읽은 이름이에요. 응답에 없으면 null로 둬요.
 */

/** 요청 매개변수. 같은 매개변수면 같은 저장본을 가리키도록 2번 묶음이 정렬해 저장해요. */
export type SnapshotParams = Readonly<Record<string, string | number | boolean>>;

/** 저장본 하나를 찾는 열쇠. 측정 주는 따로 받아요. */
export interface SnapshotKey {
  /** 자료의 출처. GenRank 응답은 "genrank", 외부 공개 자료는 7번 묶음이 정한 이름. */
  source: string;
  /** API 경로. 예: GenRank 문서의 경로 문자열. */
  path: string;
  params: SnapshotParams;
}

/** 저장본 한 건: `{ source, path, params, weekStart, fetchedAt, methodologyVersion, body }`. */
export interface SnapshotRecord<Body = unknown> extends SnapshotKey {
  weekStart: WeekStart;
  /** 받은 시각, ISO 8601. */
  fetchedAt: string;
  /** 응답이 알려 준 측정 방법의 판. 없으면 null. */
  methodologyVersion: string | null;
  /** API가 준 응답 본문. 값을 바꾸지 않고 그대로 둬요(이용약관). */
  body: Body;
  /**
   * 이 응답의 조건부 요청 값(ETag, Last-Modified). 다음 수집 때 `GenRankCallOptions.conditional`로
   * 넘겨요. 응답에 없었거나 외부 자료처럼 쓰지 않으면 비워 둬요. 무엇이 304를 만드는지는 확인 전이에요.
   */
  validators?: GenRankValidators;
  /**
   * GenRank 응답 저장본이면 그 데이터가 나온 GenRank.com 페이지 주소(1번 묶음의 `sourceUrl()`로
   * 만든 값). 수집기가 저장할 때 채우고, 화면은 이 값을 근거의 `GenRankEvidence.sourceUrl`로
   * 넘겨요. 화면이 원본 주소를 만들려고 lib/genrank를 부르지 않게 하려는 거예요.
   * 외부 공개 자료나 원본 페이지가 없는 경로(측정 상태 같은 것)는 비워 둬요.
   */
  sourceUrl?: SourceUrl;
}

/**
 * 이번 주와 직전 주 두 주치. 첫 화면의 "지난주와 달라진 것" 칸이 써요.
 *
 * - `current`는 저장된 가장 최근 측정 주의 저장본이에요.
 * - `previous`는 정확히 `current`의 7일 앞 주의 저장본이에요. 그 주가 비어 있으면
 *   두 주 전 것으로 채우지 않고 null로 둬요. 지난주 대비라고 적어 놓고 다른 주와
 *   견주지 않으려는 거예요.
 */
export interface SnapshotPair<Body = unknown> {
  current: SnapshotRecord<Body> | null;
  previous: SnapshotRecord<Body> | null;
}

export interface SnapshotReader {
  /** 정해진 측정 주의 저장본. 없으면 null. */
  read<Body = unknown>(key: SnapshotKey, weekStart: WeekStart): Promise<SnapshotRecord<Body> | null>;
  /** 가장 최근 측정 주와 그 직전 주의 저장본. */
  readLatestPair<Body = unknown>(key: SnapshotKey): Promise<SnapshotPair<Body>>;
}

export interface SnapshotWriter {
  /** 같은 열쇠와 측정 주의 저장본이 있으면 바꿔 써요. */
  write<Body = unknown>(record: SnapshotRecord<Body>): Promise<void>;
}

/**
 * 상태 경로(app/api/status)가 내보내는 값. 2번 묶음이 만들어요. 키 없이도 운영 환경의
 * 실제 연결 상태를 확인하는 창구예요. 키와 원자료는 내보내지 않아요.
 */
export interface CollectorStatus {
  /**
   * 끝난 가장 최근 측정 주. 측정 상태 경로가 끝났다고 알린 주 가운데 가장 최근 주예요.
   * 진행 중인 주는 넣지 않아요. 아직 없으면 null.
   */
  weekStart: WeekStart | null;
  /** 마지막으로 수집한 시각, ISO 8601. 실패한 호출도 셈해요. */
  lastFetchedAt: string | null;
  /**
   * 마지막으로 성공한 수집 시각, ISO 8601. 새 응답(fresh)이나 바뀌지 않음(not_modified)을
   * 받은 때예요. 마지막 호출이 실패해도 언제까지는 제대로 받았는지 알 수 있게 해요.
   */
  lastSuccessfulFetchAt: string | null;
  /** 마지막 응답 코드. */
  lastHttpStatus: number | null;
  /** 마지막 응답이 알려 준 남은 호출 수. */
  remaining: RateRemaining | null;
  /**
   * 식품안전나라 수집 상태. null은 한 번도 돌지 않았거나 상태 파일을 읽지 못했다는 뜻이에요.
   * 키, 응답 원문, 응답 메시지는 싣지 않아요.
   */
  foodsafety: FoodSafetyCollectorStatus | null;
  /** 쟁반 파일의 요약. 아직 만들지 않았거나 읽지 못했으면 null. 답의 글은 싣지 않아요. */
  tray: TrayStatus | null;
}

/** 쟁반에 무엇이 담겼는지 센 것. */
export interface TrayStatus {
  builtAt: string;
  weekStart: WeekStart;
  /** AI가 말한 이름의 수와, 그 가운데 신고를 찾은 수, 이름이 똑같은 신고를 찾은 수. */
  names: number;
  namesWithFiling: number;
  namesWithSameFiling: number;
  /** 답을 받은 질문의 수, 답의 수, 그 가운데 알의 크기와 하루 알 수를 말한 답의 수. */
  questions: number;
  /** 이번 주 답을 읽지 못한 질문의 수. 세지 않았으면 null. */
  unreadQuestions: number | null;
  answers: number;
  answersWithSize: number | null;
  answersWithCount: number | null;
  /** 길이를 숫자로 적은 답, 삼키기를 말한 답, 회수나 행정처분을 말한 답의 수. 예전에 만든 파일이라 세지 않았으면 null. */
  answersWithLength: number | null;
  answersWithSwallow: number | null;
  answersWithRecord: number | null;
  coverage: TrayCoverage | null;
}
