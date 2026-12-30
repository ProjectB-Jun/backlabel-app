import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KEY_PATTERN, findKeyLines, forbiddenPathReason } from "./scan-key-prefix.mjs";
import { checkFile, checkPackageJson, isProductionCode } from "./check-boundaries.mjs";
import { bundleFromBranch, changedFiles, findViolations, skipWarning } from "./check-ownership.mjs";
import { ownersOf, patternToRegExp } from "./ownership.mjs";

// 시험 글에 키 머리글자를 그대로 적으면 저장소 키 검색에 걸리므로 조각을 이어 붙여요.
const PREFIX = ["g", "r", "k", "_"].join("");

describe("키 머리글자 검색", () => {
  it("머리글자 뒤에 영문이나 숫자가 붙으면 걸려요", () => {
    expect(KEY_PATTERN.test(`${PREFIX}abc123`)).toBe(true);
    expect(findKeyLines(`첫 줄\nconst k = "${PREFIX}Z9";\n셋째 줄`)).toEqual([2]);
  });

  it("머리글자만 말하는 문서는 걸리지 않아요", () => {
    expect(findKeyLines(`키는 \`${PREFIX}\`로 시작해요`)).toEqual([]);
    expect(findKeyLines(`${PREFIX} 머리글자`)).toEqual([]);
    expect(findKeyLines("grk-abc, grkabc")).toEqual([]);
  });

  it(".env 파일과 저장본 폴더는 올리면 안 돼요", () => {
    expect(forbiddenPathReason(".env")).not.toBeNull();
    expect(forbiddenPathReason(".env.local")).not.toBeNull();
    expect(forbiddenPathReason("app/.env.production")).not.toBeNull();
    expect(forbiddenPathReason(".env.example")).toBeNull();
    expect(forbiddenPathReason("snapshots/2026-12-20/a.json")).not.toBeNull();
    expect(forbiddenPathReason("lib/snapshot/read.ts")).toBeNull();
  });
});

describe("구조 규칙", () => {
  it("시험 파일과 설정 파일은 배포용 코드가 아니에요", () => {
    expect(isProductionCode("lib/genrank/client.ts")).toBe(true);
    expect(isProductionCode("lib/genrank/client.test.ts")).toBe(false);
    expect(isProductionCode("vitest.config.mts")).toBe(false);
    expect(isProductionCode("components/Source.tsx")).toBe(true);
  });

  it("배포용 코드가 가짜 응답 폴더를 가리키면 걸려요", () => {
    const text = 'import sample from "@/fixtures/genrank/ranking.json";';
    expect(checkFile("lib/snapshot/read.ts", text)).toHaveLength(1);
    expect(checkFile("lib/genrank/client.test.ts", text)).toHaveLength(0);
  });

  it("화면 코드가 GenRank 접근 함수를 직접 부르면 걸려요. 수집기는 예외예요", () => {
    const text = 'import { categoryRanking } from "@/lib/genrank";';
    expect(checkFile("app/page.tsx", text)).toHaveLength(1);
    expect(checkFile("components/Rank.tsx", 'import x from "../lib/genrank/client";')).toHaveLength(1);
    expect(checkFile("app/api/collect/route.ts", text)).toHaveLength(0);
    expect(checkFile("lib/snapshot/collect.ts", text)).toHaveLength(0);
    expect(checkFile("app/page.tsx", 'import { readLatestPair } from "@/lib/snapshot";')).toHaveLength(0);
  });

  it("브라우저 파일은 서버 환경 변수를 읽지 않아요. NODE_ENV는 괜찮아요", () => {
    const client = (body) => `"use client";\n${body}`;
    expect(checkFile("components/A.tsx", client("const k = process.env.GENRANK_API_KEY;"))).toHaveLength(1);
    expect(checkFile("components/A.tsx", client('const name = "FOODSAFETY_API_KEY";'))).toHaveLength(1);
    expect(checkFile("components/A.tsx", client('const d = process.env.NODE_ENV === "development";'))).toHaveLength(0);
    expect(checkFile("components/A.tsx", client('import { x } from "@/lib/snapshot";'))).toHaveLength(1);
    expect(checkFile("lib/genrank/env.ts", 'const k = process.env.GENRANK_API_KEY;')).toHaveLength(0);
  });

  it("NEXT_PUBLIC_ 이름에 키를 담으면 걸려요", () => {
    const name = ["NEXT", "PUBLIC", "GENRANK", "KEY"].join("_");
    expect(checkFile("lib/a.ts", `process.env.${name}`)).toHaveLength(1);
    expect(checkFile("lib/a.ts", "process.env.NEXT_PUBLIC_SITE_URL")).toHaveLength(0);
  });

  it("로그인과 DB 라이브러리는 의존성에 넣지 않아요", () => {
    expect(checkPackageJson({ dependencies: { next: "16.5.3", "next-auth": "5" } })).toHaveLength(1);
    expect(checkPackageJson({ devDependencies: { prisma: "6" } })).toHaveLength(1);
    expect(checkPackageJson({ dependencies: { next: "16.5.3", "@vercel/blob": "3" } })).toHaveLength(0);
  });
});

describe("소유 경로", () => {
  it("무늬를 정규식으로 바꿔요", () => {
    expect(patternToRegExp("*").test("package.json")).toBe(true);
    expect(patternToRegExp("*").test("lib/a.ts")).toBe(false);
    expect(patternToRegExp("app/sitemap.*").test("app/sitemap.ts")).toBe(true);
    expect(patternToRegExp("lib/genrank/**").test("lib/genrank/a/b.ts")).toBe(true);
  });

  it("경로마다 주인이 하나예요", () => {
    expect(ownersOf("package.json")).toEqual([0]);
    expect(ownersOf(".github/workflows/ci.yml")).toEqual([0]);
    expect(ownersOf("lib/contracts/fact.ts")).toEqual([0]);
    expect(ownersOf("README.md")).toEqual([5]);
    expect(ownersOf("vercel.json")).toEqual([2]);
    expect(ownersOf("app/layout.tsx")).toEqual([3]);
    expect(ownersOf("app/sitemap.ts")).toEqual([4]);
    expect(ownersOf("app/api/status/route.ts")).toEqual([2]);
    expect(ownersOf("app/c/[slug]/page.tsx")).toEqual([9]);
    expect(ownersOf("app/page.tsx")).toEqual([9]);
    expect(ownersOf("tests/e2e/home.spec.ts")).toEqual([6]);
    expect(ownersOf("public/icon.png")).toEqual([3]);
    expect(ownersOf("misc/notes.txt")).toEqual([]);
  });

  it("가지 이름에서 묶음 번호를 읽어요", () => {
    expect(bundleFromBranch("bundle-0-skeleton")).toBe(0);
    expect(bundleFromBranch("bundle-3")).toBe(3);
    expect(bundleFromBranch("bundle-12-x")).toBeNull();
    expect(bundleFromBranch("deps-add-date-lib")).toBeNull();
  });

  it("묶음 가지가 아니면 조용히 넘어가지 않고 경고 문장을 남겨요", () => {
    expect(skipWarning("deps-add-date-lib")).toContain("deps-add-date-lib");
    expect(skipWarning("deps-add-date-lib")).toContain("건너뛰었어요");
    expect(skipWarning("")).toContain("(이름 없음)");
  });

  it("남의 경로를 고치면 걸려요", () => {
    expect(findViolations(1, ["lib/genrank/a.ts", "fixtures/genrank/x.json"])).toEqual([]);
    expect(findViolations(1, ["lib/genrank/a.ts", "package.json"])).toEqual(["package.json: 0번 묶음 경로"]);
    expect(findViolations(3, ["public/font.woff2", "components/Source.tsx"])).toEqual([]);
    expect(findViolations(4, ["public/og.png"])).toEqual(["public/og.png: 3번 묶음 경로"]);
    expect(findViolations(3, ["misc/notes.txt"])).toEqual(["misc/notes.txt: 주인이 없는 경로"]);
  });

  it("0번 첫 PR만 임시 화면과 시험 파일을 둘 수 있어요", () => {
    const files = ["package.json", "app/page.tsx", "app/layout.tsx", "tests/e2e/phone-width.spec.ts"];
    expect(findViolations(0, files, { firstPr: true })).toEqual([]);
    expect(findViolations(0, files)).toHaveLength(3);
  });
});

describe("바뀐 파일 찾기", () => {
  it("남의 파일을 제 경로로 옮기면 옛 경로도 세요", () => {
    const dir = mkdtempSync(join(tmpdir(), "ownership-"));
    const git = (...args) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
    try {
      git("init", "-q");
      git("config", "diff.renames", "true");
      mkdirSync(join(dir, "lib/match"), { recursive: true });
      mkdirSync(join(dir, "lib/seo"), { recursive: true });
      writeFileSync(join(dir, "lib/match/a.ts"), "export const a = 1;\n".repeat(20));
      git("add", ".");
      git("commit", "-q", "-m", "base");
      const base = git("rev-parse", "HEAD");
      git("mv", "lib/match/a.ts", "lib/seo/a.ts");
      git("commit", "-q", "-m", "move");
      const changed = changedFiles(base, dir);
      expect(changed.sort()).toEqual(["lib/match/a.ts", "lib/seo/a.ts"]);
      expect(findViolations(4, changed)).toEqual(["lib/match/a.ts: 8번 묶음 경로"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
