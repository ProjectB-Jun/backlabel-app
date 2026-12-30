/**
 * 지난주와 달라진 것. 순위는 숫자가 작을수록 위예요.
 * 바뀐 것은 숫자와 방향으로만 적고, 좋고 나쁨으로 말하지 않아요(docs/design-rules.md).
 * 화살표 글자(▲, ▼)는 부품이 붙이고 화면 읽기 도구에는 들리지 않게 해요.
 */
export const CHANGE_COPY = {
  label: "지난주 대비",
  rank: (rank: number) => `${rank}위`,
  rankMove: (from: number, to: number) => `${from}위에서 ${to}위로`,
  rankSame: (rank: number) => `${rank}위 그대로`,
  valueUp: (amount: string) => `${amount} 늘어남`,
  valueDown: (amount: string) => `${amount} 줄어듦`,
  valueSame: "변화 없음",
  noPrevious: "지난주 자료 없음",
  /** 지난주에 순위에 없었거나 견줄 수 없음. API가 둘을 나눠 주지 않아요. */
  noPreviousRank: "견줄 순위 없음",
} as const;
