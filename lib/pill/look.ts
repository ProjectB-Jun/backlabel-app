/**
 * 신고의 성상 문장("연한 노란색의 내용물을 함유한 투명한 타원형 연질캡슐")에서 알의 생김새를 읽어요.
 *
 * 색과 모양은 회사가 신고한 낱말에서만 골라요. 사진을 보고 고친 것이 없어서 실제 알과 조금 다를 수 있어요.
 * 읽지 못하면 null이고, 색만 못 읽었으면 `known`이 false예요.
 */

export const PILL_COLORS = {
  white: { o: "#7a858f", s: "#cbd4d9", b: "#f0f3f3", h: "#ffffff" },
  cream: { o: "#8c7d4c", s: "#dccd95", b: "#f4e9bf", h: "#fffae4" },
  yellow: { o: "#94630c", s: "#dfa427", b: "#f6cc52", h: "#fdea9f" },
  orange: { o: "#963f10", s: "#d96f21", b: "#f2953a", h: "#fcc37d" },
  red: { o: "#76191f", s: "#b42c30", b: "#d84742", h: "#f38d7c" },
  pink: { o: "#93435a", s: "#db8797", b: "#f1adb6", h: "#fcd9db" },
  brown: { o: "#573012", s: "#9f6128", b: "#c58440", h: "#ebbb7c" },
  dark: { o: "#1c100a", s: "#36211a", b: "#513427", h: "#835b46" },
  black: { o: "#121418", s: "#2a2e35", b: "#434953", h: "#747c87" },
  gray: { o: "#4c5660", s: "#95a0a9", b: "#bac3c9", h: "#e0e6e9" },
  green: { o: "#1c5233", s: "#3c8655", b: "#63aa75", h: "#a6d6ad" },
  blue: { o: "#1c3b72", s: "#3a68b0", b: "#6290d5", h: "#abc7f1" },
  purple: { o: "#472d63", s: "#7a55a2", b: "#9d7ac1", h: "#cdb6e3" },
} as const;

export type PillColor = keyof typeof PILL_COLORS;
/** 색의 네 단계: `o` 테두리, `s` 그늘, `b` 바탕, `h` 밝은 곳. */
export interface Tones {
  o: string;
  s: string;
  b: string;
  h: string;
}
export type Tone = "light" | "plain" | "deep";

/** 알의 모양. `oval` 타원형, `oblong` 긴 알, `round` 공 모양, `hard` 두 통을 끼운 캡슐. */
export const PILL_FORMS = ["oval", "oblong", "round", "hard", "tablet-round", "tablet-oblong"] as const;
export type PillForm = (typeof PILL_FORMS)[number];
/** 알로 삼키지 않는 것. */
export type OtherForm = "powder" | "liquid";

export interface Look {
  form: PillForm | OtherForm;
  color: PillColor;
  tone: Tone;
  /** 비치는 껍질인지. */
  clear: boolean;
  /** 색을 신고에서 읽었는지. false면 회색으로 그려요. */
  known: boolean;
  /** 두 통의 색이 다른 캡슐의 윗통 색. */
  cap: PillColor | null;
}

/** 앞에 있는 낱말부터 찾아요. 합친 이름이 먼저 와야 해요. */
const COLOR_WORDS: ReadonlyArray<readonly [RegExp, PillColor]> = [
  [/(?:갈흑|흑갈)색?/g, "dark"],
  [/(?:흰노랑|유백|미황|아이보리|크림|상아)색?/g, "cream"],
  [/(?:황갈|갈황|적갈)색?/g, "brown"],
  [/(?:노란|노랑|노르스름한)\s*분홍/g, "pink"],
  [/분홍|핑크/g, "pink"],
  [/보라|자주/g, "purple"],
  [/주황|오렌지/g, "orange"],
  [/빨강|빨간|붉은|적색/g, "red"],
  [/갈색/g, "brown"],
  [/초록|녹색|연두|녹갈/g, "green"],
  [/파랑|파란|청색|남색|하늘색/g, "blue"],
  [/노랑|노란|황색/g, "yellow"],
  [/회색/g, "gray"],
  [/흑색|검정|검은/g, "black"],
  [/흰|백색|하얀|하양/g, "white"],
];

interface Found {
  color: PillColor;
  tone: Tone;
}

/** 글에서 가장 뒤에 나온 색. "연한 노란 분홍색"처럼 겹치면 앞의 규칙이 이겨요. */
function colorIn(text: string): Found | null {
  let best: { color: PillColor; from: number; to: number } | null = null;
  for (const [pattern, color] of COLOR_WORDS) {
    const last = [...text.matchAll(pattern)].at(-1);
    if (!last) continue;
    const to = last.index + last[0].length;
    if (!best || to > best.to) best = { color, from: last.index, to };
  }
  if (!best) return null;
  const before = text.slice(Math.max(0, best.from - 6), best.from);
  const tone = /연한|옅은|밝은/.test(before) ? "light" : /진한|짙은|어두운/.test(before) ? "deep" : "plain";
  return { color: best.color, tone };
}

function formIn(text: string): Look["form"] | null {
  const long = /장방형|장타원|장원형|직사각|막대/.test(text);
  if (/경질\s*캡슐|경질\s*캅셀/.test(text)) return "hard";
  // 말랑한지 딱딱한지 적지 않았어도, 가루를 담은 캡슐은 딱딱한 캡슐이에요.
  if (/(?:분말|과립|가루)[^.]{0,12}(?:함유|충전|충진)[^.]{0,20}캡슐/.test(text) && !/연질/.test(text)) return "hard";
  if (/연질\s*캡슐|연질\s*캅셀|소프트\s*캡슐|젤라틴\s*캡슐/.test(text)) {
    if (long) return "oblong";
    return /구형|원형/.test(text.replace(/타원형/g, "")) ? "round" : "oval";
  }
  if (/정제|제피정|필름코팅|코팅정|나정|츄어블정|(?:형|색)의?\s*정(?:$|\s|\()/.test(text)) {
    return long || /타원|삼각|사각|마름모|육각/.test(text) ? "tablet-oblong" : "tablet-round";
  }
  if (/분말|과립|가루/.test(text)) return "powder";
  if (/액상|액체|시럽|겔|젤|페이스트|농축액|음료/.test(text)) return "liquid";
  return null;
}

/** 알의 겉이 아닌 것의 색이나, 색 낱말이 든 향의 이름. "오렌지향", "갈색 반점", "내부가 흰색". */
const NOT_THE_SHELL = [
  /\S*(?:향|맛)(?=[이을의으과와,.)\s]|$)\S*/g,
  /(?:(?:연한|옅은|밝은|진한|짙은|어두운)\s*)?[^\s,]*(?:색|노란|노랑|흰|검은|붉은)(?:의|을 띤|을 띠는)?\s*(?:작은\s*)?(?:반점|얼룩|무늬|점(?=[이을들]))\S*/g,
  /(?:내부|내핵|안쪽|속)(?:가|는|은|이|의)?\s*(?:(?:연한|옅은|밝은|진한|짙은|어두운)\s*)?[^\s,]*색\S*/g,
];

/** 성상 문장에서 생김새를 읽어요. 모양을 모르면 null이에요. */
export function readLook(sentence: string): Look | null {
  const text = NOT_THE_SHELL.reduce((left, pattern) => left.replace(pattern, " "), sentence).replace(/\s+/g, " ").trim();
  const form = formIn(text);
  if (form === null) return null;
  // 캡슐은 "…내용물을 함유한 [껍질] 캡슐"로 적혀요. 눈에 보이는 껍질의 색을 먼저 봐요.
  // "[껍질] 캡슐에 담긴 …내용물"이면 차례가 거꾸로예요.
  const packed = text.search(/(?<=캡슐)(?:\s*(?:안|속))?에\s*(?:충전|충진|담긴|든\s|들어)/);
  const cut = text.search(/함유한|함유하는|함유된|충전한|충전된|충진한/);
  const [inside, shell] = packed >= 0 ? [text.slice(packed), text.slice(0, packed)] : cut < 0 ? ["", text] : [text.slice(0, cut), text.slice(cut)];
  const clear = (form === "oval" || form === "oblong" || form === "round") && /(?<!불)투명/.test(shell);
  const found = colorIn(shell) ?? colorIn(inside);
  const look: Look = { form, color: found?.color ?? "gray", tone: found?.tone ?? "plain", clear, known: found !== null, cap: null };
  if (form !== "hard") return look;
  const cap = /상부\S*\s*(.*?)(?:하부|경질)/.exec(shell);
  const body = /하부\S*\s*(.*?)(?:상부|경질)/.exec(shell);
  const capColor = cap && colorIn(cap[1]);
  const bodyColor = body && !/인쇄/.test(body[1]) ? colorIn(body[1]) : null;
  return capColor && bodyColor ? { ...look, ...bodyColor, cap: capColor.color } : look;
}

const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
const mix = (a: string, b: string, share: number) =>
  `#${[1, 3, 5].map((at) => Math.round(channel(a, at) * (1 - share) + channel(b, at) * share).toString(16).padStart(2, "0")).join("")}`;

/** "연한", "진한"을 반영한 네 단계 색. 테두리는 옅은 알도 쟁반에서 보이게 그대로 둬요. */
export function tonesOf(color: PillColor, tone: Tone = "plain"): Tones {
  const { o, s, b, h } = PILL_COLORS[color];
  if (tone === "light") return { o, s: mix(s, b, 0.4), b: mix(b, h, 0.4), h: mix(h, "#ffffff", 0.3) };
  if (tone === "deep") return { o, s: mix(s, o, 0.35), b: mix(b, s, 0.5), h: mix(h, b, 0.4) };
  return { o, s, b, h };
}
