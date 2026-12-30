/**
 * 식품안전나라 공개 데이터 수집 상태. 7번 묶음(lib/external/foodsafety)이 받고, 2번 묶음이
 * 수집기에 이어 상태 경로(app/api/status)에 실어요.
 *
 * 이 값에는 키, 응답 원문, 응답 메시지를 싣지 않아요. 실패는 종류(`lastFailure`)와
 * 결과 코드(`lastCode`)만 남겨요. 상태 경로는 누구나 읽을 수 있어서예요.
 */

/** 받는 서비스 번호. 7번 묶음의 `FOODSAFETY_SERVICE_IDS`와 같은 값이에요. */
export type FoodSafetyServiceId = "I0030" | "I0490" | "I0470";

/**
 * 한 번 받기의 실패 종류. 7번 묶음 클라이언트의 실패 종류와 같은 이름이에요.
 * - `no_key`: 키가 없어 부르지 않음
 * - `insecure_base`: 기본 주소가 https가 아니어서 부르지 않음
 * - `budget_exhausted`: 이번 실행의 호출 수 상한에 닿음. 다음 실행이 이어받아요
 * - `bad_request`: 매개변수가 틀려 부르지 않음
 * - `not_applied`: 이 서비스를 활용신청하지 않은 키(INFO-110)
 * - `application_invalid`: 활용신청 상태가 유효하지 않음(INFO-120)
 * - `limited`: 호출 한도(INFO-300, INFO-320, INFO-330, ERROR-503)
 * - `request_error`: 요청이 틀림(ERROR-3xx)
 * - `server_error`: 그 밖의 ERROR-xxx
 * - `unknown_code`: 모르는 결과 코드
 * - `http_error`: HTTP 상태가 200이 아님
 * - `network`: 연결 실패나 시간 초과
 * - `bad_response`: 본문이나 정상 응답의 모양이 맞지 않음
 */
export type FoodSafetyFailureKind =
  | "no_key"
  | "insecure_base"
  | "budget_exhausted"
  | "bad_request"
  | "not_applied"
  | "application_invalid"
  | "limited"
  | "request_error"
  | "server_error"
  | "unknown_code"
  | "http_error"
  | "network"
  | "bad_response";

/**
 * 여러 쪽을 이어 받은 한 번의 결과.
 * - `complete`: 끝까지 받음
 * - `partial`: 쪽 수나 호출 수 상한에 닿아 멈춤. `nextStart`부터 이어받아요
 * - `failed`: 어느 쪽에서 실패함. `nextStart`가 실패한 쪽이에요
 */
export type FoodSafetyFetchResult = "complete" | "partial" | "failed";

/**
 * 수집기가 상태 경로에 적는 받기 결과. 외부 자료 접근의 결과(`FoodSafetyFetchResult`)에
 * 수집기만 아는 값 하나를 더했어요.
 * - `end_unconfirmed`: 응답이 전체 건수를 알려 주지 않은 채 빈 쪽에 닿아 받기를 끝냈어요.
 *   더 받을 것은 없어 보이지만, 끝까지 받았다고(`complete`) 확인할 수는 없어요.
 */
export type FoodSafetyCollectorResult = FoodSafetyFetchResult | "end_unconfirmed";

/**
 * 수집기가 상태 경로에 적는 실패 종류. 외부 자료 접근의 실패 종류(`FoodSafetyFailureKind`)에
 * 수집기만 아는 값 하나를 더했어요.
 * - `storage_cap`: 저장 상한에 닿아 받은 조각을 저장하지 않았어요.
 */
export type FoodSafetyCollectorFailure = FoodSafetyFailureKind | "storage_cap";

/**
 * 응답 칸 이름 맞춤 검사. 7번 묶음의 `FieldCheck`와 같은 모양이라 그대로 실을 수 있어요.
 * 칸 이름만 담고 칸 값은 담지 않아요.
 */
export interface FoodSafetyFieldCheck {
  /** 살펴본 줄 수. */
  rows: number;
  /** 줄이 하나 이상 있는데 어느 줄에도 없던 칸 이름. 비어 있지 않으면 칸 이름이 실제 응답과 다를 수 있어요. */
  neverSeen: string[];
  /** 칸 이름별로, 칸 이름 자체가 없던 줄 수. 없던 적이 없는 칸은 적지 않아요. */
  absent: Partial<Record<string, number>>;
}

/** 서비스 하나의 수집 상태. */
export interface FoodSafetyServiceStatus {
  /** `full`: 처음부터 전부 받는 중. `changes`: 전부 받은 뒤 바뀐 것만 받는 중. */
  phase: "full" | "changes";
  /** 다음 실행이 이어받을 시작 번호. 다 받았으면 null. */
  nextStart: number | null;
  /** 응답이 알려 준 전체 건수. 모르면 null. */
  totalCount: number | null;
  /** 지금 저장해 둔 기록 수. */
  recordCount: number;
  /** 마지막으로 이 서비스를 부른 시각, ISO 8601. 실패한 호출도 셈해요. 부른 적이 없으면 null. */
  lastFetchedAt: string | null;
  /** 마지막으로 정상 응답(INFO-000, INFO-200)을 받은 시각, ISO 8601. 없으면 null. */
  lastSuccessfulFetchAt: string | null;
  /** 마지막 받기의 결과. 부른 적이 없으면 null. */
  lastResult: FoodSafetyCollectorResult | null;
  /** 마지막 실패의 종류. 실패가 아니었으면 null. 응답 메시지는 싣지 않아요. */
  lastFailure: FoodSafetyCollectorFailure | null;
  /** 마지막 응답의 결과 코드(예: `INFO-000`). 응답을 받지 못했으면 null. */
  lastCode: string | null;
  /** 마지막으로 받은 줄들의 칸 이름 맞춤 검사. 줄을 받은 적이 없으면 null. */
  fieldCheck: FoodSafetyFieldCheck | null;
}

/** 식품안전나라 수집 실행을 부르지 않고 넘긴 까닭. */
export type FoodSafetySkippedReason =
  /** 키가 없어요. */
  | "no_key"
  /** 낮 시간대(한국 시각 6시부터 19시 전까지)라 호출 한도가 좁아서 넘겼어요. */
  | "daytime_window";

/** 상태 경로에 싣는 식품안전나라 수집 상태. */
export interface FoodSafetyCollectorStatus {
  /** 마지막 실행 시각, ISO 8601. 부르지 않고 넘긴 실행도 셈해요. */
  lastRunAt: string | null;
  /** 마지막 실행이 부르지 않고 넘겼으면 그 까닭. 불렀으면 null. */
  skippedReason: FoodSafetySkippedReason | null;
  /** 서비스별 상태. */
  services: Record<FoodSafetyServiceId, FoodSafetyServiceStatus>;
}
