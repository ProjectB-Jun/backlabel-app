/**
 * AI 답의 글에서 알의 크기나 하루 알 수를 말한 자리를 찾아요.
 *
 * 규칙으로만 세기 때문에 틀릴 수 있어요. 그래서 찾은 자리의 글을 짧게 함께 돌려줘서, 화면을 보는 사람이 맞는지 볼 수 있게
 * 해요. 넓게 찾는 쪽으로 정했어요. 크기를 말한 답을 놓치면 "말하지 않았다"는 틀린 문장이 되기 때문이에요.
 */

const PILL = "(?:연질\\s*|소프트\\s*)?(?:캡슐|캅셀|알약|정제|알|정)";

/** 알의 길이, 크기, 삼키기 쉬운지를 말한 글. */
const SIZE = new RegExp(
  [
    String.raw`\d+(?:\.\d+)?\s*(?:mm|㎜|밀리미터|cm)(?![A-Za-z])`,
    String.raw`${PILL}\s*(?:의\s*)?(?:크기|사이즈|길이)`,
    String.raw`(?:작은|작고|작아|작으|큰|커서|커요|미니|소형|초소형|한입|컴팩트)\s*(?:사이즈의?\s*)?${PILL}(?![가-힣]*(?:성분|함량))`,
    String.raw`${PILL}[이가은는]?\s*(?:비교적\s*|상당히\s*|매우\s*|꽤\s*|너무\s*|조금\s*)?(?:작|크[고거지다]|커|큰\s*편)`,
    String.raw`목\s*넘김|목\s*넘기|삼키|넘기기`,
  ].join("|"),
  "i",
);

const NUMBER = "(?:\\d+|한|두|세|네)";
/** 하루에 몇 알인지 말한 글. */
const COUNT = new RegExp(
  [
    String.raw`(?:하루|1일|매일|일일)(?:에)?\s*(?:단\s*)?(?:${NUMBER}\s*(?:회|번)[\s,]*)?(?:1회\s*)?${NUMBER}(?:\s*[~∼-]\s*\d+)?\s*(?:캡슐|캅셀|알|정|포|스틱|병)(?![가-힣]*보)`,
    String.raw`${NUMBER}\s*(?:캡슐|알|정|포)(?:로|에|씩)?\s*(?:하루|1일)`,
  ].join("|"),
  "i",
);

/** 앞뒤로 남기는 글자 수. */
const AROUND = 24;

/** 찾은 자리를 앞뒤 글과 함께 짧게 옮겨요. 꾸미는 표시와 주소는 빼요. */
function excerpt(text: string, pattern: RegExp): string | null {
  const clean = text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_`#>|[\]]+/g, " ")
    .replace(/\s+/g, " ");
  const match = pattern.exec(clean);
  if (!match) return null;
  const from = Math.max(0, match.index - AROUND);
  const to = Math.min(clean.length, match.index + match[0].length + AROUND);
  return `${from > 0 ? "…" : ""}${clean.slice(from, to).trim()}${to < clean.length ? "…" : ""}`;
}

export interface Mentions {
  size: string | null;
  count: string | null;
}

export const mentionsIn = (text: string): Mentions => ({ size: excerpt(text, SIZE), count: excerpt(text, COUNT) });
