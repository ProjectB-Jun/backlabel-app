import "server-only";

/**
 * 식품안전나라 Open API 받기의 서버 전용 진입점. 수집기만 불러요. 화면은 저장본만 읽어요.
 *
 * - `createFoodSafetyClient`: 키를 실어 서비스를 부르고 1,000건씩 이어 받기
 * - `toRecords`: 받은 줄을 외부 기록(`ExternalRecord`)으로 바꾸기
 * - `FOODSAFETY_LIMITS`: 호출 간격과 횟수 상한
 *
 * 키가 필요 없는 바꾸기 함수와 타입은 `lib/external/foodsafety/records`에서 따로 불러도 돼요.
 */
export * from "./client";
export * from "./dates";
export * from "./limits";
export * from "./records";
export * from "./response";
export * from "./services";
