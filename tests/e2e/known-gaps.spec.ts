import { expect, test } from "@playwright/test";
import { KNOWN_GAPS, failsOnResolvedGaps, triage, type GapNote, type KnownGap } from "./support/known-gaps";

// 알려진 구멍 나누기 자체의 시험. 띄운 서버를 쓰지 않아요.
// 여기서 쓰는 구멍은 지어낸 것이라, 표시를 실행 로그로 보내지 않고 모아서 견줘요.

const GAPS: readonly KnownGap[] = [
  { check: "copy", key: "/ 남은 문제", owner: "고칠 묶음" },
  { check: "copy", key: "/ 고쳐진 문제", owner: "고칠 묶음" },
  { check: "head", key: "/ description", owner: "다른 시험" },
];

const FINDINGS = [
  { key: "/ 남은 문제", message: "남은 문제" },
  { key: "/ 새 문제", message: "새 문제" },
];

function collector(): { note: GapNote; notes: Array<[string, string]> } {
  const notes: Array<[string, string]> = [];
  return { note: (type, description) => notes.push([type, description]), notes };
}

test("알려진 구멍은 표시만 하고, 새 문제는 실패로 세요", () => {
  const { note, notes } = collector();
  expect(triage("copy", FINDINGS, test.info(), { gaps: GAPS, strict: false, note })).toEqual(["새 문제"]);
  expect(notes).toContainEqual(["알려진 구멍", "남은 문제 (고칠 곳: 고칠 묶음)"]);
  expect(notes.some(([, d]) => d.includes("새 문제"))).toBe(false);
});

test("고쳐진 구멍은 PR 실행에서는 표시만, main 실행에서는 실패로 세요", () => {
  const pr = collector();
  expect(triage("copy", FINDINGS, test.info(), { gaps: GAPS, strict: false, note: pr.note })).toEqual(["새 문제"]);
  expect(pr.notes.filter(([type]) => type === "고쳐진 구멍").map(([, d]) => d.split(":")[0])).toEqual(["/ 고쳐진 문제"]);

  const main = collector();
  const failures = triage("copy", FINDINGS, test.info(), { gaps: GAPS, strict: true, note: main.note });
  expect(failures).toHaveLength(2);
  expect(failures[0]).toBe("새 문제");
  expect(failures[1]).toContain("/ 고쳐진 문제");
  expect(main.notes.some(([type]) => type === "고쳐진 구멍")).toBe(false);

  // 이번에 시험하지 않은 범위의 구멍은 고쳐진 것으로 보지 않아요.
  const outOfScope = collector();
  expect(
    triage("copy", FINDINGS, test.info(), { gaps: GAPS, strict: true, inScope: () => false, note: outOfScope.note }),
  ).toEqual(["새 문제"]);
  expect(outOfScope.notes.some(([type]) => type === "고쳐진 구멍")).toBe(false);
});

test("표시를 받을 곳을 주지 않으면 시험 결과 표시로 남겨요", () => {
  const before = test.info().annotations.length;
  const gap = KNOWN_GAPS[0];
  if (!gap) return; // 알려진 구멍이 하나도 없으면 볼 것이 없어요.
  // 실제 목록의 구멍 하나를 그대로 찾은 것으로 넘겨요. 지어낸 구멍이 아니라 로그에 찍혀도 사실이에요.
  triage(gap.check, [{ key: gap.key, message: gap.key }], test.info(), { strict: false, inScope: (g) => g.key === gap.key });
  const added = test.info().annotations.slice(before);
  expect(added).toContainEqual({ type: "알려진 구멍", description: `${gap.key} (고칠 곳: ${gap.owner})` });
});

test("main 가지에 push된 Actions 실행에서만 고쳐진 구멍을 실패로 세요", () => {
  expect(failsOnResolvedGaps({ GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/main" })).toBe(true);
  expect(failsOnResolvedGaps({ GITHUB_EVENT_NAME: "pull_request", GITHUB_REF: "refs/pull/12/merge" })).toBe(false);
  expect(failsOnResolvedGaps({ GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/bundle-6-e2e" })).toBe(false);
  expect(failsOnResolvedGaps({})).toBe(false);
  expect(failsOnResolvedGaps({ E2E_STRICT_GAPS: "1" })).toBe(true);
});
