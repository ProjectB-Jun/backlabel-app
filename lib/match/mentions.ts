/**
 * AI 답의 글에서 알의 크기나 하루 알 수, 회수와 처분을 말한 자리를 찾아요.
 *
 * 규칙으로만 세기 때문에 틀릴 수 있어요. 그래서 찾은 자리의 글을 짧게 함께 돌려줘서, 화면을 보는 사람이 맞는지 볼 수 있게
 * 해요. 넓게 찾는 쪽으로 정했어요. 크기를 말한 답을 놓치면 "말하지 않았다"는 틀린 문장이 되기 때문이에요.
 */

const PILL = "(?:연질\\s*|소프트\\s*)?(?:캡슐|캅셀|알약|정제|타블렛|태블릿|알|정)";

/** "삼키기"와 "삼킬 때", "삼켜요"처럼 바뀐 꼴까지. "홍삼키즈"와 "환절기를 넘기기"는 빼요. */
const SWALLOW_TEXT = String.raw`목\s*넘김|목\s*넘기|목에\s*걸|(?<!홍)삼[키킬킨킴켜켰]|(?<!(?:절기|시기|고비|겨울|하루|기한)[을를]?\s*)넘기기`;

/**
 * "제품은 크기가 작아서"처럼 알이라는 말 없이 크기만 말한 글. 앞 낱말이 꾸미면("포장 크기", "입자 크기", "시장 크기") 알의
 * 이야기가 아니라서 빼고, "크기가 작은 어종"처럼 다른 것을 꾸미는 글도 빼요.
 */
const BARE_SIZE = String.raw`(?<=^|[.,!?:;()·-]\s*|[은는이가도고며서로요다]\s+|지만\s+|(?:제품|제형)(?:의)?\s+)(?:크기|사이즈)[가는도]?\s*(?:비교적\s*|매우\s*|꽤\s*|너무\s*|조금\s*)?(?:작[아고습으다지]|작은\s*(?:편|제품|것)|크[고거지다]|큽|커|큰\s*(?:편|제품|것))`;

/** 알의 길이, 크기, 삼키기 쉬운지를 말한 글. */
const SIZE = new RegExp(
  [
    String.raw`\d+(?:\.\d+)?\s*(?:mm|㎜|밀리미터|cm)(?![A-Za-z])`,
    String.raw`${PILL}\s*(?:의\s*)?(?:크기|사이즈|길이)`,
    String.raw`(?:작은|작고|작아|작으|큰|커서|커요|미니|소형|초소형|한입|컴팩트)\s*(?:사이즈의?\s*)?${PILL}(?![가-힣]*(?:성분|함량))`,
    String.raw`${PILL}[이가은는]?\s*(?:비교적\s*|상당히\s*|매우\s*|꽤\s*|너무\s*|조금\s*)?(?:작|크[고거지다]|큽|커|큰\s*편)`,
    BARE_SIZE,
    SWALLOW_TEXT,
  ].join("|"),
  "i",
);

const UNIT = "(?:mm|㎜|밀리미터|cm|㎝|센티미터|센티)";
/** "12mm", "1.5cm"와 "20 x 10mm"처럼 이어 적은 치수. 키가 자란 것과 혈압은 빼요. */
const DIMENSION = new RegExp(
  String.raw`(?<![\d.,])(?:\d{1,3}(?:\.\d+)?\s*${UNIT}?\s*[x×*]\s*){0,2}\d{1,3}(?:\.\d+)?\s*${UNIT}(?![A-Za-z]|\s*Hg|\s*(?:더\s*)?(?:컸|커졌|자라|자랐|성장))`,
  "gi",
);
/** 치수 바로 앞에 있으면 알이 아니라 사람의 몸이나 담는 것의 크기예요. "보통 20mm"의 통은 담는 통이 아니에요. */
const NOT_PILL = new RegExp(
  String.raw`(?:(?<![가-힣])키|신장|허리|둘레|상자|박스|포장재?|패키지|용기|(?<![가-힣])[병통])(?:[는은가이도]|의?\s*(?:크기|사이즈|지름|높이)[는은가이]?)?\s*:?\s*(?:약\s*)?$`,
);
/** 알은 크게 잡아도 3cm를 넘지 않고, 3mm보다 작은 것은 알갱이예요. 적힌 치수 가운데 가장 큰 것이 이 사이일 때만 알의 길이로 봐요. */
const PILL_MM = { least: 3, most: 39 };

/** 알의 길이를 숫자로 적은 자리. */
function findLength(text: string): Found | null {
  for (const { 0: found, index } of text.matchAll(DIMENSION)) {
    // "2cm x 8mm"처럼 수마다 단위가 다를 수 있어요. 단위가 없는 수는 맨 뒤의 단위를 따라요.
    const sides = [...found.matchAll(/(\d+(?:\.\d+)?)\s*(mm|㎜|밀리미터|cm|㎝|센티)?/gi)];
    const last = sides.at(-1)?.[2] ?? "mm";
    const longest = Math.max(...sides.map(([, value, unit = last]) => Number(value) * (/^(?:cm|㎝|센티)/i.test(unit) ? 10 : 1)));
    if (longest >= PILL_MM.least && longest <= PILL_MM.most && !NOT_PILL.test(text.slice(Math.max(0, index - 24), index))) return { index, length: found.length };
  }
  return null;
}

const SWALLOW = new RegExp(SWALLOW_TEXT);

/** 회수나 행정처분을 말한 글. "섭취 회수"(횟수를 잘못 적은 것), "회수율", "조회수", "용매 회수"와 첨가물인 "글리콜"은 빼요. */
const RECORD = /(?<!(?:복용|섭취|투여|(?<!\d|월\s*)1일|하루|용매)\s*|조)회수(?!율)|(?<!글)리콜|판매\s*중지|행정\s*처분|영업\s*정지|부적합(?:으로|\s*판정)|과징금|시정\s*명령|적발/;

const NUMBER = "(?:\\d+|한|두|세|네)";
/** 하루에 몇 알인지 말한 글. */
const COUNT = new RegExp(
  [
    String.raw`(?:하루|1일|매일|일일)(?:에)?\s*(?:(?:섭취량|권장량|복용량)[은:]?\s*)?(?:단\s*)?(?:${NUMBER}\s*(?:회|번)[\s,]*)?(?:1회\s*)?${NUMBER}(?:\s*[~∼-]\s*\d+)?\s*(?:캡슐|캅셀|알|정|포|스틱|병)(?![가-힣]*보)`,
    String.raw`${NUMBER}\s*(?:캡슐|알|정|포)(?:로|에|씩)?\s*(?:하루|1일)`,
    String.raw`1회\s*(?:에\s*)?${NUMBER}\s*(?:캡슐|캅셀|알|정|포)(?:씩)?[\s,(]*(?:하루|1일)\s*(?:에\s*)?${NUMBER}\s*(?:회|번)`,
  ].join("|"),
  "i",
);

/** 찾은 자리. */
interface Found {
  index: number;
  length: number;
}
const findBy = (pattern: RegExp) => (text: string): Found | null => {
  const match = pattern.exec(text);
  return match && { index: match.index, length: match[0].length };
};

/** 앞뒤로 남기는 글자 수. */
const AROUND = 24;

/** 찾은 자리를 앞뒤 글과 함께 짧게 옮겨요. 꾸미는 표시와 주소는 빼요. */
function excerpt(text: string, find: (clean: string) => Found | null): string | null {
  const clean = text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_`#>|[\]]+/g, " ")
    .replace(/\s+/g, " ");
  const found = find(clean);
  if (!found) return null;
  const from = Math.max(0, found.index - AROUND);
  const to = Math.min(clean.length, found.index + found.length + AROUND);
  return `${from > 0 ? "…" : ""}${clean.slice(from, to).trim()}${to < clean.length ? "…" : ""}`;
}

export interface Mentions {
  size: string | null;
  count: string | null;
  length: string | null;
  swallow: string | null;
  record: string | null;
}

/** 넓은 것(`size`)은 길이를 적었거나 삼키기를 말한 답을 모두 품어요. 한 답에서는 종류마다 맨 앞의 한 자리만 옮겨요. */
export const mentionsIn = (text: string): Mentions => ({
  size: excerpt(text, findBy(SIZE)),
  count: excerpt(text, findBy(COUNT)),
  length: excerpt(text, findLength),
  swallow: excerpt(text, findBy(SWALLOW)),
  record: excerpt(text, findBy(RECORD)),
});
