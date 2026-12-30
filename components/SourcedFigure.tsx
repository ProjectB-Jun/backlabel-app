import { SOURCE_COPY, formatNumber } from "@/lib/copy";
import { SourceAttribution, type SourceProps } from "./SourceAttribution";
import { WeekChange, type WeekChangeProps } from "./WeekChange";

export interface SourcedFigureProps {
  label: string;
  value: number | string;
  unit?: string;
  /** 지난주 대비. current를 빼면 value(숫자일 때)를 써요. */
  change?: Omit<WeekChangeProps, "current"> & { current?: number };
  /** API가 준 값을 그대로 쓰지 않고 계산했으면 true. "자체 집계"를 붙여요. */
  derived?: boolean;
  /** 출처. 없으면 그릴 수 없어요. */
  source: SourceProps;
}

export function DerivedTag() {
  return (
    <span className="bl-tag">
      {SOURCE_COPY.derived}
      <span className="bl-visually-hidden"> {SOURCE_COPY.derivedNote}</span>
    </span>
  );
}

/**
 * 핵심 숫자 하나. 이름은 왼쪽, 값은 오른쪽 한 줄에 두고(좁으면 값이 아래로 내려가도
 * 오른쪽 정렬), 그 아래 지난주 대비, 끝에 근거 줄을 둬요(docs/design-rules.md).
 */
export function SourcedFigure({ label, value, unit, change, derived = false, source }: SourcedFigureProps) {
  const shown = typeof value === "number" ? formatNumber(value) : value;
  const changeCurrent = change?.current ?? (typeof value === "number" ? value : null);
  const showChange = change !== undefined && changeCurrent !== null;
  return (
    <figure className="bl-figure" data-derived={derived ? "" : undefined}>
      <figcaption className="bl-figure__label">{label}</figcaption>
      <p className="bl-figure__value">
        {shown}
        {unit ? <span className="bl-figure__unit">{unit}</span> : null}
      </p>
      {showChange || derived ? (
        <p className="bl-figure__meta">
          {showChange ? (
            <WeekChange kind={change.kind} current={changeCurrent} previous={change.previous} unit={change.unit ?? unit} />
          ) : null}
          {derived ? <DerivedTag /> : null}
        </p>
      ) : null}
      <SourceAttribution {...source} />
    </figure>
  );
}
