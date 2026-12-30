import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// 단위 시험 실행기 설정. 0번 묶음 소유예요.
//
// - 단위 시험은 각 묶음이 자기 폴더 안에 `*.test.ts(x)`로 둬요.
// - tests/e2e/는 Playwright 몫이라 여기서 빼요(6번 묶음 소유).
// - 화면 부품 시험은 파일 맨 위에 `// @vitest-environment jsdom`을 적어 jsdom에서 돌려요.
// - `server-only`는 Next.js 밖에서 불러오면 오류를 내므로, 시험에서는 빈 모듈로 바꿔요.
const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@/": root,
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    include: ["**/*.test.{ts,tsx,mts,mjs}", ".github/scripts/**/*.test.mjs"],
    exclude: [
      "**/node_modules/**",
      ".next/**",
      "tests/e2e/**",
      "playwright-report/**",
      "test-results/**",
      "e2e-screens/**",
    ],
    environment: "node",
    passWithNoTests: true,
  },
});
