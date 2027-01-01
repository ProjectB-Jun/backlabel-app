import type { MyPill } from "./stored";

/** 이만큼(mm) 다르면 다르다고 적어요. 어림한 값의 폭보다 작은 차이는 말하지 않아요. */
const SAME = { length: 1.5, width: 1 } as const;

/** 지금 드시는 알과의 차이(mm). 0이면 비슷해요. */
export type SizeDiff = MyPill;

const beyond = (diff: number, same: number) => (Math.abs(diff) < same ? 0 : diff);

export const compare = (pill: MyPill, mine: MyPill): SizeDiff => ({
  length: beyond(pill.length - mine.length, SAME.length),
  width: beyond(pill.width - mine.width, SAME.width),
});

/** 길이와 폭이 모두 비슷하거나 작은지. 짧아도 더 넓은 알은 지금 알만 하다고 하지 않아요. */
export const isNoBigger = ({ length, width }: SizeDiff) => length <= 0 && width <= 0;
