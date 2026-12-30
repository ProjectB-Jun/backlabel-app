import type { WeekStart } from "@/lib/contracts";
import { formatWeek } from "@/lib/copy";

/** 측정 주 표시. 예: 2026년 12월 20일 주 */
export function WeekLabel({ weekStart }: { weekStart: WeekStart }) {
  return (
    <time className="bl-tabular" dateTime={weekStart} data-week-start={weekStart}>
      {formatWeek(weekStart)}
    </time>
  );
}
