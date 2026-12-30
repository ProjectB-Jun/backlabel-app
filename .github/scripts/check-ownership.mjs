#!/usr/bin/env node
// 묶음 소유 경로 검사. 0번 묶음 소유예요.
//
// PR의 가지 이름이 `bundle-<번호>-...`이면, 바뀐 파일이 모두 그 묶음의 소유 경로 안인지 봐요.
// 다른 이름의 가지(여러 묶음에 걸친 의존성 정리 같은 것)는 검사하지 않고 경고를 남겨요.
// 남의 경로를 고쳐야 하면 고치지 말고, 그 경로의 주인 묶음에 넘겨 주세요.
//
// 쓰는 법: node .github/scripts/check-ownership.mjs --branch <가지 이름> --base <기준 커밋>

import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { OWNERSHIP, isOwnedBy, ownersOf } from "./ownership.mjs";

/** 가지 이름에서 묶음 번호를 읽어요. 묶음 가지가 아니면 null. */
export function bundleFromBranch(branch) {
  const match = /^bundle-(\d+)(-|$)/.exec(branch ?? "");
  if (!match) return null;
  const bundle = Number(match[1]);
  return bundle in OWNERSHIP ? bundle : null;
}

/** 묶음 가지가 아니어서 검사를 건너뛸 때 남기는 경고 문장. */
export function skipWarning(branch) {
  return (
    `가지 이름이 bundle-<번호>-로 시작하지 않아 소유 경로 검사를 건너뛰었어요(가지: ${branch || "(이름 없음)"}). ` +
    "묶음 작업이면 가지 이름을 bundle-<번호>-<짧은 이름>으로 바꿔 주세요."
  );
}

/** 바뀐 파일 가운데 그 묶음 것이 아닌 것을 모아요. */
export function findViolations(bundle, changedFiles, { firstPr = false } = {}) {
  return changedFiles
    .filter((file) => !isOwnedBy(bundle, file, { firstPr }))
    .map((file) => {
      const owners = ownersOf(file);
      const who = owners.length > 0 ? `${owners.join(", ")}번 묶음 경로` : "주인이 없는 경로";
      return `${file}: ${who}`;
    });
}

/**
 * 기준 커밋 뒤로 바뀐 파일. 이름을 바꾸거나 옮긴 파일은 옛 경로와 새 경로를 둘 다 세요.
 * 그러지 않으면 남의 파일을 제 경로로 옮겨도 새 경로만 보여서 검사를 지나가요.
 */
export function changedFiles(base, cwd = process.cwd()) {
  return execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", `${base}...HEAD`], { cwd, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

function readArg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function warn(text) {
  // GitHub Actions에서는 실행 요약에 경고로 보이게 남겨요.
  if (process.env.GITHUB_ACTIONS === "true") {
    console.log(`::warning title=소유 경로 검사 건너뜀::${text}`);
  } else {
    console.warn(`경고: ${text}`);
  }
}

function main(argv) {
  const branch = readArg(argv, "--branch") ?? process.env.HEAD_REF ?? "";
  const base = readArg(argv, "--base") ?? process.env.BASE_SHA;
  const bundle = bundleFromBranch(branch);
  if (bundle === null) {
    warn(skipWarning(branch));
    return;
  }
  if (!base) throw new Error("--base 기준 커밋이 필요해요");
  const changed = changedFiles(base);
  // 0번 묶음의 첫 PR(기준 가지에 뼈대가 아직 없을 때)만 임시 파일을 허용해요.
  const baseHasSkeleton =
    execFileSync("git", ["ls-tree", "--name-only", base, "lib/contracts/"], { encoding: "utf8" }).trim() !== "";
  const violations = findViolations(bundle, changed, { firstPr: bundle === 0 && !baseHasSkeleton });
  if (violations.length > 0) {
    console.error(
      `소유 경로 검사 실패: ${bundle}번 묶음(${OWNERSHIP[bundle].name}) 가지가 남의 경로 ${violations.length}곳을 고쳤어요`,
    );
    for (const v of violations) console.error(`  ${v}`);
    console.error("남의 경로를 고쳐야 하면 고치지 말고, 그 경로의 주인 묶음에 넘겨 주세요.");
    process.exit(1);
  }
  console.log(`소유 경로 검사 통과: ${bundle}번 묶음, 바뀐 파일 ${changed.length}개`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2));
}
