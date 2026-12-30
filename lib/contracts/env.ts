/**
 * 서버 환경 변수의 이름. 값은 배포 서비스(Vercel)의 운영 환경 비밀 값에만 넣어요.
 * 미리보기 환경과 저장소에는 키를 두지 않아요.
 *
 * 이 파일에는 이름만 있어요. 값을 읽는 코드는 서버에서만 돌고(`import "server-only"`),
 * 화면 코드에서 읽지 않아요. `NEXT_PUBLIC_`으로 시작하는 이름은 브라우저로 나가므로
 * 키에 쓰지 않아요.
 */
export const SERVER_ENV = {
  /** GenRank.com API 키. 수집기만 읽어요. */
  genrankApiKey: "GENRANK_API_KEY",
  /** 수집기 예약 실행을 보호하는 값. */
  cronSecret: "CRON_SECRET",
  /** 식품안전나라 공개 데이터 인증키. 외부 자료 접근(lib/external/foodsafety)만 읽어요. */
  foodsafetyApiKey: "FOODSAFETY_API_KEY",
  /**
   * 키가 아니에요. 저장 공간 대신 읽을 폴더의 경로예요. 내 컴퓨터와 화면 시험에서 지어낸 자료로
   * 화면을 볼 때만 쓰고, 배포(Vercel)에서는 넣어도 읽지 않아요.
   */
  sampleDir: "SAMPLE_DATA_DIR",
} as const;
