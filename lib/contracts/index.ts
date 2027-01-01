/**
 * 묶음 사이 약속. 묶음끼리 주고받는 값의 모양을 여기 한곳에 둬요.
 *
 * 0번 묶음이 만들고, 바꿀 때는 이 폴더만 고치는 별도 PR로 바꿔요. 다른 묶음은 이 폴더를 고치지 않아요.
 *
 * GenRank 쪽 필드 이름은 API 문서 2.11.2판(2026-12-20)에서 읽은 것이에요. 실제 응답으로 확인한 경로는
 * `./genrank`에 적어요. 응답이 문서와 다르면 1번 묶음의 타입부터 맞추고 여기에 반영해요.
 */
export * from "./continuity";
export * from "./env";
export * from "./external";
export * from "./fact";
export * from "./foodsafety";
export * from "./genrank";
export * from "./screen";
export * from "./shelf";
export * from "./snapshot";
export * from "./source";
export * from "./topic";
export * from "./tray";
export * from "./week";
