#!/usr/bin/env node
// 키 머리글자 검색. 0번 묶음 소유예요. API 키와 저장본이 저장소나 빌드 결과에 섞이지 않게 막아요.
//
// 쓰는 법:
//   node .github/scripts/scan-key-prefix.mjs            저장소에 올라간 파일 전체(git ls-files)
//   node .github/scripts/scan-key-prefix.mjs --dir .next  빌드 결과 폴더
//
// GenRank API 키의 머리글자(grk 다음에 밑줄) 뒤에 영문이나 숫자가 붙은 문자열을 찾아요.
// 문서에서 머리글자만 말하는 경우(뒤에 공백, 따옴표, 한글이 오는 경우)는 걸리지 않아요.
// 시험용 가짜 키도 이 머리글자로 만들지 말아 주세요.
// 이 파일 자체가 걸리지 않도록 검색식은 조각을 이어 붙여 만들어요.
//
// 같이 보는 것: 올라간 파일 가운데 .env 파일(.env.example 제외)과 저장본 폴더.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

export const KEY_PATTERN = new RegExp(["g", "r", "k", "_", "[A-Za-z0-9]"].join(""));

const MAX_BYTES = 20 * 1024 * 1024;
const SKIP_DIRS = new Set(["node_modules", ".git", "cache"]);

/** 올라가면 안 되는 경로인지 봐요. 이유를 돌려주고, 괜찮으면 null. */
export function forbiddenPathReason(path) {
  const name = path.split("/").pop() ?? "";
  if (/^\.env($|\.)/.test(name) && name !== ".env.example") {
    return "비밀 값 파일(.env)은 저장소에 올리지 않아요";
  }
  if (/^(snapshots|genrank-results)\//.test(path)) {
    return "GenRank 저장본과 측정 결과는 공개 저장소에 넣지 않아요";
  }
  return null;
}

/** 글 한 덩이에서 키 머리글자가 나온 줄 번호를 찾아요. */
export function findKeyLines(text) {
  const lines = text.split(/\r?\n/);
  const hits = [];
  lines.forEach((line, index) => {
    if (KEY_PATTERN.test(line)) hits.push(index + 1);
  });
  return hits;
}

function trackedFiles(cwd) {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd, encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...walk(join(dir, entry.name)));
    } else if (entry.isFile()) {
      files.push(join(dir, entry.name));
    }
  }
  return files;
}

/** 파일 목록을 훑어 문제를 모아요. */
export function scanFiles(files, { root, checkPaths }) {
  const problems = [];
  for (const file of files) {
    const shown = relative(root, file) || file;
    if (checkPaths) {
      const reason = forbiddenPathReason(shown);
      if (reason) problems.push(`${shown}: ${reason}`);
    }
    let size;
    try {
      size = statSync(file).size;
    } catch {
      continue; // 지워진 파일
    }
    if (size > MAX_BYTES) continue;
    const buffer = readFileSync(file);
    const text = buffer.toString("utf8");
    for (const line of findKeyLines(text)) {
      problems.push(`${shown}:${line}: GenRank 키 머리글자가 있어요`);
    }
  }
  return problems;
}

function main(argv) {
  const cwd = process.cwd();
  const dirIndex = argv.indexOf("--dir");
  let files;
  let label;
  if (dirIndex >= 0) {
    const dir = argv[dirIndex + 1];
    if (!dir) throw new Error("--dir 다음에 폴더를 적어 주세요");
    files = walk(join(cwd, dir));
    label = `${dir} 폴더(cache 제외)`;
  } else {
    files = trackedFiles(cwd).map((f) => join(cwd, f));
    label = "저장소에 올라간 파일";
  }
  const problems = scanFiles(files, { root: cwd, checkPaths: dirIndex < 0 });
  if (problems.length > 0) {
    console.error(`키 검색 실패: ${label}에서 ${problems.length}건`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`키 검색 통과: ${label} ${files.length}개`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2));
}
