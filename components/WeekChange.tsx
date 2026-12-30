import { CHANGE_COPY, formatNumber } from "@/lib/copy";

export type ChangeDirection = "up" | "down" | "same" | "none";

export interface WeekChangeProps {
  /** rank는 숫자가 작을수록 위인 순위, value는 그대로 견주는 값. */
  kind: "rank" | "value";
  current: number;
  /** 지난주 값. 지난주 자료가 없거나 지난주에 순위에 없었으면 null. */
  previous: number | null;
  /** value일 때 숫자 뒤에 붙는 단위. */
  unit?: string;
}

/** 지난주와 견준 방향과 글을 만들어요. 화면 밖(공유 그림 등)에서도 같은 글을 쓰게 내보내요. */
export function describeWeekChange({ kind, current, previous, unit = "" }: WeekChangeProps): {
  direction: ChangeDirection;
  text: string;
} {
  if (previous === null) {
    return { direction: "none", text: kind === "rank" ? CHANGE_COPY.noPreviousRank : CHANGE_COPY.noPrevious };
  }
  if (kind === "rank") {
    if (current < previous) return { direction: "up", text: CHANGE_COPY.rankMove(previous, current) };
    if (current > previous) return { direction: "down", text: CHANGE_COPY.rankMove(previous, current) };
    return { direction: "same", text: CHANGE_COPY.rankSame(current) };
  }
  const diff = current - previous;
  const amount = `${formatNumber(Math.abs(diff))}${unit}`;
  if (diff > 0) return { direction: "up", text: CHANGE_COPY.valueUp(amount) };
  if (diff < 0) return { direction: "down", text: CHANGE_COPY.valueDown(amount) };
  return { direction: "same", text: CHANGE_COPY.valueSame };
}

const ARROWS: Partial<Record<ChangeDirection, string>> = { up: "▲", down: "▼" };

/**
 * 지난주 대비 칸. 오르고 내린 것을 다른 색으로 칠하지 않고,
 * 같은 굵은 먹색에 화살표 글자와 숫자로 적어요(docs/design-rules.md).
 */
export function WeekChange(props: WeekChangeProps) {
  const { direction, text } = describeWeekChange(props);
  const arrow = ARROWS[direction];
  return (
    <span className="bl-change" data-direction={direction}>
      <span className="bl-change__label">{CHANGE_COPY.label}</span>
      <span className="bl-change__text">
        {arrow ? (
          <span className="bl-change__arrow" aria-hidden="true">
            {arrow}
          </span>
        ) : null}
        {text}
      </span>
    </span>
  );
}
