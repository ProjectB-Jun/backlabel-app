#!/usr/bin/env node
// 구조 규칙 검사. 0번 묶음 소유예요. 구조 규칙 가운데 코드에서 기계로 볼 수 있는 것만 봐요.
//
// 1. 배포용 코드(app/, components/, lib/ 의 시험 아닌 파일)는 가짜 응답 폴더를 읽지 않아요.
//    (화면의 핵심 결과는 실제 API 응답으로 만들어요.)
// 2. 화면 코드(app/, components/)는 GenRank 접근 함수(lib/genrank)를 직접 부르지 않아요.
//    수집기 경로(app/api/collect)만 예외예요. 화면은 저장본만 읽어요.
// 3. 브라우저에서 도는 파일("use client")은 서버 환경 변수와 lib/genrank, lib/snapshot을
//    부르지 않아요.
// 4. NEXT_PUBLIC_ 이름에 KEY, SECRET, TOKEN, PASSWORD를 쓰지 않아요(브라우저로 나감).
// 5. 로그인과 DB 라이브러리를 의존성에 넣지 않아요(할 일 이어 하기는 주소와 브라우저 저장).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const TEST_FILE = /(\.test\.|\.spec\.|(^|\/)__tests__\/)/;

export const FORBIDDEN_PACKAGES = [
  // 로그인
  "next-auth",
  "@auth/core",
  "@auth/nextjs",
  "@clerk/nextjs",
  "lucia",
  "better-auth",
  "firebase",
  "firebase-admin",
  "@supabase/supabase-js",
  "@supabase/ssr",
  // DB
  "prisma",
  "@prisma/client",
  "drizzle-orm",
  "mongoose",
  "mongodb",
  "pg",
  "postgres",
  "mysql2",
  "better-sqlite3",
  "sqlite3",
  "@neondatabase/serverless",
  "@vercel/postgres",
  "@planetscale/database",
];

export function isProductionCode(path) {
  return /^(app|components|lib)\//.test(path) && CODE_FILE.test(path) && !TEST_FILE.test(path);
}

function isScreenCode(path) {
  return /^(app|components)\//.test(path) && !path.startsWith("app/api/collect/");
}

const GENRANK_IMPORT = /(from\s+|import\s*\(\s*|require\s*\(\s*)["'](@\/lib\/genrank|(\.\.?\/)+(lib\/)?genrank)(\/[^"']*)?["']/;
const SNAPSHOT_IMPORT = /(from\s+|import\s*\(\s*|require\s*\(\s*)["'](@\/lib\/snapshot|(\.\.?\/)+(lib\/)?snapshot)(\/[^"']*)?["']/;
const FIXTURES_REF = /["'`][^"'`]*\bfixtures\//;
const USE_CLIENT = /^\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/;
const SERVER_ENV_REF = /process\.env(\.(?!NEXT_PUBLIC_|NODE_ENV\b)[A-Z_]|\[)|GENRANK_API_KEY|CRON_SECRET|FOODSAFETY_API_KEY/;
const PUBLIC_SECRET_NAME = /NEXT_PUBLIC_[A-Z0-9_]*(KEY|SECRET|TOKEN|PASSWORD)/;

/** 파일 하나의 내용을 보고 어긴 규칙을 돌려줘요. */
export function checkFile(path, text) {
  const problems = [];
  if (isProductionCode(path) && FIXTURES_REF.test(text)) {
    problems.push(`${path}: 배포용 코드가 가짜 응답 폴더(fixtures/)를 가리켜요`);
  }
  if (isProductionCode(path) && isScreenCode(path) && GENRANK_IMPORT.test(text)) {
    problems.push(`${path}: 화면 코드가 GenRank 접근 함수를 직접 불러요. 저장본(lib/snapshot)을 읽어 주세요`);
  }
  if (CODE_FILE.test(path) && USE_CLIENT.test(text)) {
    if (SERVER_ENV_REF.test(text)) {
      problems.push(`${path}: 브라우저에서 도는 파일이 서버 환경 변수를 읽어요`);
    }
    if (GENRANK_IMPORT.test(text) || SNAPSHOT_IMPORT.test(text)) {
      problems.push(`${path}: 브라우저에서 도는 파일이 lib/genrank나 lib/snapshot을 불러요`);
    }
  }
  if (PUBLIC_SECRET_NAME.test(text)) {
    problems.push(`${path}: NEXT_PUBLIC_ 이름에 KEY, SECRET, TOKEN, PASSWORD가 있어요. 브라우저로 나가는 값이에요`);
  }
  return problems;
}

/** package.json에서 금지한 의존성을 찾아요. */
export function checkPackageJson(pkg) {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  return FORBIDDEN_PACKAGES.filter((name) => name in deps).map(
    (name) => `package.json: ${name}은(는) 로그인이나 DB 라이브러리예요. 이 작품은 로그인과 DB를 쓰지 않아요`,
  );
}

function main() {
  const cwd = process.cwd();
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  const problems = [];
  for (const file of files) {
    if (!CODE_FILE.test(file) && !file.endsWith(".example")) continue;
    let text;
    try {
      text = readFileSync(join(cwd, file), "utf8");
    } catch {
      continue;
    }
    problems.push(...checkFile(file, text));
  }
  problems.push(...checkPackageJson(JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"))));
  if (problems.length > 0) {
    console.error(`구조 규칙 검사 실패: ${problems.length}건`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`구조 규칙 검사 통과: 파일 ${files.length}개`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main();
}
