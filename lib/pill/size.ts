import type { PillForm } from "./look";

/**
 * 알 하나의 속 무게에서 길이와 두께를 어림해요. 재지 않은 값이라 화면에는 언제나 "약"을 붙여요.
 *
 * 신고의 무게에는 캡슐 껍질이 빠져 있어요. 그래서 기름의 밀도, 껍질의 두께, 모양마다 흔한 길이와 두께의 비율을
 * 넣어 계산하고, 그 값들이 달라질 때의 범위(`min`, `max`)를 함께 돌려줘요.
 */
export interface PillSize {
  /** 길이, mm. */
  length: number;
  /** 두께(짧은 쪽), mm. */
  width: number;
  /** 어림한 길이의 범위, mm. */
  min: number;
  max: number;
}

/** 연질캡슐의 길이 나누기 두께. 짧은 것, 가운데, 긴 것. */
const SOFT_RATIO = { oval: [1.75, 1.86, 2.07], oblong: [2.4, 2.6, 3.0], round: [1, 1, 1] } as const;
/** 말린 껍질의 두께(mm)와 속 기름의 밀도(g/ml). */
const SHELL = [0.4, 0.6, 0.8] as const;
const OIL = [0.92, 0.95, 1] as const;

/** 경질캡슐의 규격: 담는 부피(ml), 닫은 길이, 바깥지름(mm). */
const HARD_SIZES = [
  { volume: 0.21, length: 14.3, width: 5.3 },
  { volume: 0.3, length: 15.9, width: 5.8 },
  { volume: 0.37, length: 18.0, width: 6.4 },
  { volume: 0.5, length: 19.4, width: 6.9 },
  { volume: 0.68, length: 21.7, width: 7.7 },
  { volume: 0.95, length: 23.3, width: 8.5 },
] as const;
/** 가루를 캡슐에 담을 때의 밀도(g/ml). */
const POWDER = 0.65;

/** 속 부피가 맞을 때까지 바깥 두께를 좁혀 가요. */
function softShell(mg: number, capsule: boolean, ratio: number, shell: number, oil: number) {
  const volume = mg / oil;
  let low = 2;
  let high = 30;
  for (let step = 0; step < 50; step += 1) {
    const width = (low + high) / 2;
    const inner = width - 2 * shell;
    const innerLength = ratio * width - 2 * shell;
    const held = inner <= 0 ? 0 : capsule ? (Math.PI / 4) * inner ** 2 * (innerLength - inner) + (Math.PI / 6) * inner ** 3 : (Math.PI / 6) * innerLength * inner ** 2;
    if (held < volume) low = width;
    else high = width;
  }
  return { length: ratio * low, width: low };
}

export function sizeOf(form: PillForm, mg: number): PillSize {
  if (form === "oval" || form === "oblong" || form === "round") {
    const ratios = SOFT_RATIO[form];
    const capsule = form === "oblong";
    const middle = softShell(mg, capsule, ratios[1], SHELL[1], OIL[1]);
    const lengths = ratios.flatMap((ratio) => SHELL.flatMap((shell) => OIL.map((oil) => softShell(mg, capsule, ratio, shell, oil).length)));
    return { ...middle, min: Math.min(...lengths), max: Math.max(...lengths) };
  }
  if (form === "tablet-round") {
    // 두께는 지름의 0.45배, 깎인 모서리를 빼고 0.9.
    const diameter = (density: number, thickness: number) => Math.cbrt(mg / density / ((Math.PI / 4) * thickness * 0.9));
    const middle = diameter(1.25, 0.45);
    return { length: middle, width: middle, min: diameter(1.4, 0.55), max: diameter(1.15, 0.38) };
  }
  if (form === "tablet-oblong") {
    // 길이는 폭의 2.1배, 두께는 폭의 0.75배, 깎인 모서리를 빼고 0.75.
    const width = (density: number, ratio: number) => Math.cbrt(mg / density / (ratio * 0.75 * 0.75));
    const middle = width(1.25, 2.1);
    return { length: 2.1 * middle, width: middle, min: 1.9 * width(1.4, 1.9), max: 2.6 * width(1.15, 2.6) };
  }
  // 경질캡슐은 속 가루가 담기는 가장 작은 규격으로 봐요.
  const needed = mg / 1000 / POWDER;
  const fits = HARD_SIZES.findIndex(({ volume }) => volume >= needed);
  const at = fits < 0 ? HARD_SIZES.length - 1 : fits;
  const { length, width } = HARD_SIZES[at];
  return { length, width, min: HARD_SIZES[Math.max(0, at - 1)].length, max: HARD_SIZES[Math.min(HARD_SIZES.length - 1, at + 1)].length };
}
