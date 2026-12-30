import { defineConfig, devices } from "@playwright/test";

// 끝에서 끝 시험 설정. 설정 파일은 0번 묶음, tests/e2e/ 안의 시험은 6번 묶음 소유예요.
//
// 휴대폰 폭 360과 390 두 화면으로 같은 시험을 돌려요.
// 시험은 빌드된 앱을 `next start`로 띄워 확인하므로, 먼저 `npm run build`가 필요해요.
// 화면은 지어낸 예시 자료(tests/e2e/data/)로 그려요. 저장 공간과 키가 없어도 같은 화면이 나와요.
// 화면 사진은 e2e-screens/에 남기고, GitHub Actions가 PR마다 올려 둬요.
const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;

const phone = (width: number, height: number) => ({
  ...devices["Desktop Chrome"],
  viewport: { width, height },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"]],
  use: {
    baseURL,
    // 자취를 늘 남기면 시험이 느려져요. CI에서는 실패해 다시 돌릴 때만 남겨요.
    trace: process.env.CI ? "on-first-retry" : "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
  },
  projects: [
    { name: "phone-360", use: phone(360, 780) },
    { name: "phone-390", use: phone(390, 844) },
  ],
  webServer: {
    command: `npm run start -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { SAMPLE_DATA_DIR: "tests/e2e/data" },
  },
});
