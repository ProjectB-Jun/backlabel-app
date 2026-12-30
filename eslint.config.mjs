import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    // eslint-config-next의 기본 제외 목록
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 시험 결과물
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "e2e-screens/**",
  ]),
]);

export default eslintConfig;
