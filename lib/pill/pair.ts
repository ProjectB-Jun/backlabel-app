import type { DailyAmount } from "./read";

/** 하루 양이 같은데 알 하나의 무게가 가장 크게 다른 두 제품을 골라요. */

interface Weighed {
  mg: number;
  daily: readonly DailyAmount[];
}

export interface PillPair<T> {
  amount: DailyAmount;
  light: T;
  heavy: T;
  /** 무거운 것 나누기 가벼운 것. 소수 첫째 자리 아래는 버려요. */
  ratio: number;
}

/** 이보다 차이가 작으면 견줄 만한 짝이 없는 것으로 봐요. */
export const LEAST_RATIO = 1.5;

const bucketOf = ({ key, mg }: DailyAmount) => `${key} ${Math.round(mg * 1000)}`;

/** 오메가3을 먼저 보고, 없으면 차이가 가장 큰 짝을 골라요. 이름이 똑같은 신고만 넘겨요. */
export function widestPair<T extends Weighed>(pills: readonly T[]): PillPair<T> | null {
  const groups = new Map<string, { amount: DailyAmount; pills: T[] }>();
  for (const pill of pills) {
    for (const amount of pill.daily) {
      const group = groups.get(bucketOf(amount)) ?? { amount, pills: [] };
      group.pills.push(pill);
      groups.set(bucketOf(amount), group);
    }
  }
  const pairs = [...groups.values()].flatMap(({ amount, pills: group }): PillPair<T>[] => {
    const light = group.reduce((a, b) => (b.mg < a.mg ? b : a));
    const heavy = group.reduce((a, b) => (b.mg > a.mg ? b : a));
    const ratio = Math.floor((heavy.mg / light.mg) * 10 + 1e-9) / 10;
    return ratio >= LEAST_RATIO ? [{ amount, light, heavy, ratio }] : [];
  });
  const rank = (pair: PillPair<T>) => (pair.amount.key === "omega3" ? 100 : 0) + pair.ratio;
  return pairs.sort((a, b) => rank(b) - rank(a))[0] ?? null;
}
