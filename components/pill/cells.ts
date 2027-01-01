import type { CSSProperties } from "react";

/**
 * 쟁반의 칸 수를 스타일에 넘기는 값. 한 칸이 1mm이고, 1mm가 화면에서 몇 픽셀인지는 `--mm`이 정해요.
 * 크기를 픽셀로 적지 않고 칸으로만 넘겨서, 카드로 크기를 맞추면 모든 그림이 함께 달라져요.
 */
export interface Cells {
  /** 가로와 세로 칸 수. */
  l?: number;
  w?: number;
  /** 왼쪽, 오른쪽, 위에서 떨어진 칸 수. */
  x?: number;
  r?: number;
  y?: number;
  /** 몇 번째로 떨어지는지. */
  at?: number;
}

export const cells = (values: Cells) =>
  Object.fromEntries(Object.entries(values).flatMap(([name, value]) => (value === undefined ? [] : [[`--${name}`, value]]))) as CSSProperties;
