import type { WeekStart } from "@/lib/contracts";
import { readWeek } from "./endpoints";
import type { MeasurementStatusBody, RunRow } from "./types";

/**
 * 측정 상태 응답을 읽는 도움 함수. 문서는 측정 상태가 completed로 바뀐 뒤에 그 주의 값을
 * 확정값으로 다루라고 적고 있어요.
 *
 * 필드 이름은 API 문서 2.11.2판에서 읽었고, 실제 응답도 이 이름으로 읽고 있어요.
 */

/**
 * 끝난(completed) 측정 가운데 가장 늦은 주. 언어와 범위가 맞는 것만 봐요.
 * 없으면 null. language가 null인 측정(v4.0 전)은 고르지 않아요.
 */
export function latestCompletedWeek(
  body: Pick<MeasurementStatusBody, "runs">,
  { language = "ko", scope = "national" }: { language?: RunRow["language"]; scope?: RunRow["scope"] } = {},
): WeekStart | null {
  let latest: WeekStart | null = null;
  for (const run of Array.isArray(body.runs) ? body.runs : []) {
    if (!run || run.status !== "completed" || run.language !== language || run.scope !== scope) continue;
    const week = readWeek(run.week_start);
    if (week !== null && (latest === null || week > latest)) latest = week;
  }
  return latest;
}

/** 그 주의 측정이 끝났는지. 같은 주에 측정이 여러 번 있으면 하나라도 끝났으면 true. */
export function isWeekCompleted(
  body: Pick<MeasurementStatusBody, "runs">,
  week: WeekStart,
  { language = "ko", scope = "national" }: { language?: RunRow["language"]; scope?: RunRow["scope"] } = {},
): boolean {
  return (Array.isArray(body.runs) ? body.runs : []).some(
    (run) =>
      run?.status === "completed" &&
      run.language === language &&
      run.scope === scope &&
      readWeek(run.week_start) === week,
  );
}
