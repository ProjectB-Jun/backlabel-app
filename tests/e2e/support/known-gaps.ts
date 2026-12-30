import type { TestInfo } from "@playwright/test";

/**
 * 알려진 구멍: 시험이 찾아내지만 다른 묶음이 고칠 차례인 문제.
 *
 * - 여기 적힌 문제는 실패로 세지 않고, 시험 결과에 "알려진 구멍" 표시와 고칠 곳을 남겨요.
 * - 여기 없는 문제는 실패예요.
 * - 고쳐져서 더는 나오지 않는 항목은 "고쳐진 구멍"이에요. PR 실행에서는 표시만 해요. 고친 묶음의
 *   PR은 이 폴더를 고칠 수 없어서예요. main 가지에 push된 실행(병합 뒤)에서는 실패로 세요.
 *   목록에 남은 구멍은 같은 문제가 다시 생겨도 실패로 세지 않으니, 병합 뒤에는 6번 묶음이 목록에서
 *   지우게 하려는 거예요. `E2E_STRICT_GAPS=1`을 주면 어디서든 실패로 세요.
 * - 열쇠는 다른 묶음이 쓴 검사 문장이 아니라 이 시험이 정한 값(쪽 경로와 칸, 쪽 경로와 글
 *   한 줄, README 경로)이에요. 다른 묶음이 검사 문장을 바꿔도 어긋나지 않게 하려는 거예요.
 */
export type GapCheck = "head" | "copy" | "readme-api-paths";

export interface KnownGap {
  check: GapCheck;
  /** 시험마다 정한 열쇠. head: `<경로> <칸>`, copy: `<경로> <화면 글 한 줄>`, readme-api-paths: `README에 없음: <메서드 경로>`. */
  key: string;
  /** 고칠 묶음과 고칠 곳. */
  owner: string;
}

export const KNOWN_GAPS: readonly KnownGap[] = [];

export function findKnownGap(check: GapCheck, key: string, gaps: readonly KnownGap[] = KNOWN_GAPS): KnownGap | undefined {
  return gaps.find((gap) => gap.check === check && gap.key === key);
}

export interface Finding {
  key: string;
  message: string;
}

function annotate(testInfo: TestInfo, type: string, description: string): void {
  if (testInfo.annotations.some((a) => a.type === type && a.description === description)) return;
  testInfo.annotations.push({ type, description });
  console.log(`[${type}] ${testInfo.project.name}: ${description}`);
}

/** 고쳐진 구멍을 실패로 세는 실행인지: main 가지에 push된 GitHub Actions 실행, 또는 E2E_STRICT_GAPS=1. */
export function failsOnResolvedGaps(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  if (env.E2E_STRICT_GAPS === "1") return true;
  return env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === "refs/heads/main";
}

/** 구멍 표시를 남기는 곳. 기본은 시험 결과 표시와 실행 로그예요. */
export type GapNote = (type: "알려진 구멍" | "고쳐진 구멍", description: string) => void;

export interface TriageOptions {
  /** 이번에 시험한 범위의 구멍인지. 범위 안인데 나오지 않은 구멍은 고쳐진 것으로 봐요. */
  inScope?: (gap: KnownGap) => boolean;
  gaps?: readonly KnownGap[];
  /** 고쳐진 구멍을 실패로 셀지. 기본은 `failsOnResolvedGaps()`. */
  strict?: boolean;
  /**
   * 표시를 받을 곳. 나누기 자체를 시험할 때는 표시를 모아 견주려고 바꿔 넣어요. 그러면 시험용
   * 가짜 구멍이 실행 로그에 찍혀 진짜 구멍처럼 읽히는 일이 없어요.
   */
  note?: GapNote;
}

/**
 * 찾은 문제를 알려진 구멍과 새 문제로 나눠요. 실패로 셀 문장 목록을 돌려줘요(시험은 이것이
 * 비었는지 봐요). 새 문제와, 고쳐진 구멍을 실패로 세는 실행에서의 고쳐진 구멍이 들어가요.
 */
export function triage(
  check: GapCheck,
  findings: readonly Finding[],
  testInfo: TestInfo,
  {
    inScope = () => true,
    gaps = KNOWN_GAPS,
    strict = failsOnResolvedGaps(),
    note = (type, description) => annotate(testInfo, type, description),
  }: TriageOptions = {},
): string[] {
  const failures: string[] = [];
  const stillOpen = new Set<string>();
  for (const finding of findings) {
    const gap = findKnownGap(check, finding.key, gaps);
    if (gap) {
      stillOpen.add(gap.key);
      note("알려진 구멍", `${finding.message} (고칠 곳: ${gap.owner})`);
    } else {
      failures.push(finding.message);
    }
  }
  for (const gap of gaps) {
    if (gap.check !== check || stillOpen.has(gap.key) || !inScope(gap)) continue;
    const text = `${gap.key}: 더는 나오지 않아요. tests/e2e/support/known-gaps.ts에서 지워 주세요`;
    if (strict) failures.push(`고쳐진 구멍 ${text}`);
    else note("고쳐진 구멍", text);
  }
  return failures;
}

/** 실패로 세지 않고 알리기만 하는 문제. */
export function warn(testInfo: TestInfo, description: string): void {
  annotate(testInfo, "경고", description);
}
