/**
 * 라벨 글자 맞추기. 그리는 도구 없이 계산만 해요. 길이 단위는 부르는 쪽이 정하고,
 * `measure`는 글자 크기 1일 때의 글 너비를 돌려줘요.
 */
export type Measure = (text: string) => number;

export interface FittedText {
  lines: string[];
  size: number;
}

export interface FitOptions {
  maxWidth: number;
  /** 가장 크게 쓸 때와 가장 작게 쓸 때의 글자 크기. */
  maxSize: number;
  minSize: number;
  maxLines: number;
  /** 이 크기 이상이면 줄을 더 나누지 않아요. 빼면 `minSize`예요. */
  goodSize?: number;
  /** 여러 줄일 때 글 덩어리가 차지할 수 있는 높이. */
  maxHeight?: number;
  /** 다 안 들어갈 때 마지막 낱말을 남기고 그 앞을 줄여요. 제품 이름은 "오메가3"처럼 끝 낱말이 무엇인지 알려 줘요. */
  keepLast?: boolean;
}

/** 줄 사이 간격은 글자 크기의 이만큼이에요. */
export const LINE_STEP = 1.14;

/** 띄어쓰기 없는 이름도 이 글자 수까지는 가운데를 나누지 않아요. */
const SHORT_WORD = 4;

/** 이만큼까지는 같은 너비로 봐요. 글꼴마다 글자 너비가 조금씩 달라서예요. */
const SAME_WIDTH = 1.04;

/**
 * 글을 `count`줄로 나눠요. 띄어쓰기를 먼저 쓰고, 안 되면 글자 사이에서 고르게 나눠요. 고르기가 비슷하면
 * 앞줄을 길게 해요. "종근 / 당건강"보다 "종근당 / 건강"이 잘 읽혀요.
 */
function splitLines(text: string, count: number, measure: Measure): string[] {
  if (count === 1) return [text];
  const words = text.split(" ");
  const pieces = words.length >= count ? words : Array.from(text);
  const glue = words.length >= count ? " " : "";
  // 앞줄부터 하나씩 줄을 채우며, 가장 긴 줄이 가장 짧아지는 자리를 골라요.
  const splits: Array<{ lines: string[]; width: number }> = [];
  let bestWidth = Infinity;
  const place = (from: number, left: number, lines: string[]) => {
    if (left === 1) {
      const all = [...lines, pieces.slice(from).join(glue).trim()];
      const width = Math.max(...all.map(measure));
      splits.push({ lines: all, width });
      bestWidth = Math.min(bestWidth, width);
      return;
    }
    for (let to = from + 1; to <= pieces.length - left + 1; to += 1) {
      const line = pieces.slice(from, to).join(glue).trim();
      if (measure(line) > bestWidth * SAME_WIDTH) break;
      place(to, left - 1, [...lines, line]);
    }
  };
  place(0, count, []);
  return splits.findLast(({ width }) => width <= bestWidth * SAME_WIDTH)?.lines ?? [text];
}

/** 끝을 줄이고 말줄임표를 붙여 한 줄에 넣어요. */
function clip(line: string, width: number, measure: Measure): string {
  if (measure(line) <= width) return line;
  const chars = Array.from(line);
  while (chars.length > 1 && measure(`${chars.join("")}…`) > width) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/**
 * 글을 맞춰요. 넉넉한 크기(`goodSize`)가 되는 가장 적은 줄 수를 쓰고, 없으면 글자가 가장 커지는
 * 줄 수를 골라요. 띄어쓰기가 있거나 라틴 글자이거나 네 글자 이하인 이름은 읽을 수 있는 크기만 되면 낱말 가운데를
 * 나누지 않아요. `maxLines`로도 `minSize`가 안 되면 뒤쪽 낱말(`keepLast`면 마지막 낱말의 앞)을 빼고 그 자리에만 말줄임표를 붙이고, 그래도 안 되면
 * 가장 작은 크기로 두고 넘치는 줄 끝을 줄여요. 줄인 이름은 통 밖의 글자(칸의 글, 아래 막대)에 그대로 있어요.
 */
export function fitText(text: string, measure: Measure, options: FitOptions): FittedText {
  const clean = text.replace(/\s+/g, " ").trim();
  const whole = fitWhole(clean, measure, options);
  if (whole.fits) return { lines: whole.lines, size: whole.size };
  const words = clean.split(" ");
  for (let count = words.length - 2; options.keepLast && count > 0; count -= 1) {
    const short = fitWhole(`${words.slice(0, count).join(" ")}… ${words.at(-1)}`, measure, options);
    if (short.fits) return { lines: short.lines, size: short.size };
  }
  for (let count = words.length - 1; count > 0; count -= 1) {
    const short = fitWhole(`${words.slice(0, count).join(" ")}…`, measure, options);
    if (short.fits) return { lines: short.lines, size: short.size };
  }
  const { maxWidth, minSize } = options;
  return { lines: whole.lines.map((line) => clip(line, maxWidth / minSize, measure)), size: minSize };
}

/** 줄이지 않고 맞춰 봐요. 읽을 수 있는 크기로 안 들어가면 `fits`가 false예요. */
function fitWhole(clean: string, measure: Measure, options: FitOptions): FittedText & { fits: boolean } {
  const { maxWidth, maxSize, minSize, maxLines, goodSize = minSize, maxHeight = Infinity } = options;
  const most = Math.min(maxLines, Math.max(1, Array.from(clean).length));
  const words = clean.split(" ").length;
  const keepWords = words > 1 || Array.from(clean).length <= SHORT_WORD || /\p{Script=Latin}/u.test(clean);
  let best: FittedText | null = null;
  let lines = [clean];
  for (let count = 1; count <= most; count += 1) {
    const tallest = maxHeight / (1 + (count - 1) * LINE_STEP);
    if (count > 1 && tallest < minSize) break;
    if (count > words && keepWords && best) break;
    lines = splitLines(clean, count, measure);
    const size = Math.min(maxSize, tallest, maxWidth / Math.max(...lines.map(measure)));
    if (size >= goodSize) return { lines, size, fits: true };
    if (size >= minSize && size > (best?.size ?? 0)) best = { lines, size };
  }
  return best ? { ...best, fits: true } : { lines, size: minSize, fits: false };
}
