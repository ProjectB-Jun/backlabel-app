/**
 * 화면 문구 규칙(docs/design-rules.md "문구"). 이 폴더의 문구는 시험에서 모두
 * `findCopyProblems()`를 통과해야 해요. 다른 폴더의 문구도 이 함수로 시험할 수 있어요.
 */

/** 내용 없이 어디에나 붙는 말. */
export const EMPTY_PHRASES = [
  "AI 기반",
  "AI기반",
  "한눈에",
  "인사이트",
  "스마트한",
  "스마트하게",
  "혁신적",
  "차세대",
  "올인원",
  "최적의",
  "손쉽게",
] as const;

/** 영어로 쓴 빈말. 대소문자를 가리지 않아요. */
export const EMPTY_PHRASES_EN: readonly RegExp[] = [
  /\bAI[- ]?(powered|driven|based)\b/i,
  /\binsights?\b/i,
  /\bsmart(er|est)?\b/i,
  /\bseamless(ly)?\b/i,
  /\bnext[- ]?gen(eration)?\b/i,
  /\ball[- ]in[- ]one\b/i,
  /\brevolutionary\b/i,
  /\bcutting[- ]edge\b/i,
  /\bat a glance\b/i,
  /\bunlock\b/i,
  /\bempower(s|ing)?\b/i,
];

/** 채우지 않은 자리. */
export const PLACEHOLDER_PATTERNS: readonly RegExp[] = [
  /예시/,
  /샘플/,
  /입력하세요/,
  /lorem|ipsum/i,
  /\b(TODO|TBD|FIXME)\b/,
  /○○|OO|XXX/,
  /[{}]/,
  /\b(undefined|null|NaN)\b/,
  /준비 중/,
];

/**
 * AI 추천 순위를 품질이나 판매 순위처럼 말하거나, GenRank.com이 보증한 것처럼 보이는 표현
 * (docs/design-rules.md의 "순위를 말하는 법").
 */
export const RANK_CLAIM_PHRASES = [
  "판매 1위",
  "판매량 1위",
  "품질 1위",
  "1등 제품",
  "베스트셀러",
  "가장 좋은",
  "가장 잘 팔리는",
  "많이 팔린",
  "가장 믿을 만한",
  "최고",
  "인기 순위",
  "만족도",
  "AI가 인정한",
  "AI 공인",
  "공식",
  "제휴",
] as const;

/** GenRank.com을 부르는 이름. 한글로 적은 것도 봐요. */
const GENRANK_NAME = String.raw`(?:GenRank(?:\.com)?|젠\s?랭크)`;

/**
 * GenRank.com이 인증, 공인, 인정한 것처럼 읽히는 표현. 대소문자와 띄어쓰기, 조사를 가리지 않아요.
 * 예: "GenRank.com 인증", "GenRank.com의 인증을 받은", "젠랭크 공인", "GenRank가 1위로 인정한"
 *
 * 사이에 다른 낱말이 있으면 뒤가 동사일 때만 봐요. "순위를 인증 기록과 함께"는 인증했다는 말이 아니에요.
 */
export const ENDORSEMENT_PATTERNS: readonly RegExp[] = [
  new RegExp(String.raw`${GENRANK_NAME}\S{0,20}\s{0,5}(?:인증|공인|인정)`, "i"),
  new RegExp(
    String.raw`${GENRANK_NAME}\S{0,20}\s{1,5}\S{1,20}(?:로|을|를)\s{1,5}(?:인증|공인|인정)(?:하|한|했|받|된|됐|돼)`,
    "i",
  ),
];

/** GenRank.com이 보증한 것처럼 읽히는 문장. */
const ENDORSE_GUARANTEE = new RegExp(`${GENRANK_NAME}.*보증`, "i");

const ENDORSE_WORD = "(?:보증|인증|공인|인정)";
/**
 * 잘라 말하는 끝만 부정으로 봐요. 조건("아니면", "않으면"), 꾸밈("아닌", "않은", "없는"),
 * 물음("아닌가요", "않았나요", "아니에요?")은 부정이 아니에요.
 */
const FINAL = String.raw`(?![가-힣])(?!\s*\?)`;
const IS_NOT = String.raw`아(?:니에요|니예요|녜요|닙니다|니다|니며|니지만|니라서|니고|니라)${FINAL}`;
const DOES_NOT = String.raw`않(?:아요|았어요|습니다|았습니다|는다|았다|으며|았으며|고|았고|지만|았지만)${FINAL}`;
const HAS_NOT = String.raw`없(?:어요|었어요|습니다|었습니다|다|었다|으며|었으며|고|었고|지만|었지만)${FINAL}`;

/**
 * 보증이나 인증을 부정하는 말. 보증받지 않았다는 안내라서 빼고 봐요. 부정하는 말이 다른 것에
 * 붙은 문장("보증하니 걱정 없어요", "인증한 브랜드, 광고가 아니에요")은 그대로 걸려요.
 */
const DENIALS: readonly RegExp[] = [
  // 보증한 서비스가 아니에요, 보증한다는 뜻은 아니에요, 보증한 서비스나 제품이 아니에요, 보증한 게 아니에요
  new RegExp(
    String.raw`${ENDORSE_WORD}(?:한|하는|된|받은|한다는|했다는|하거나\s+\S+)\s+(?:\S+나\s+)?(?:\S+(?:이|가|은|는)|게|건)\s+${IS_NOT}`,
    "g",
  ),
  // 보증이 아니에요
  new RegExp(String.raw`${ENDORSE_WORD}(?:이|은)\s+${IS_NOT}`, "g"),
  // 보증하지 않아요, 보증을 받지 않았어요, 보증하거나 추천하지 않아요, 보증한 적이 없어요
  new RegExp(String.raw`${ENDORSE_WORD}(?:을|은|를)?\s?(?:하거나\s+\S+)?(?:하지|받지|되지)(?:는|도)?\s+${DOES_NOT}`, "g"),
  new RegExp(String.raw`${ENDORSE_WORD}(?:을|은|를)?\s?(?:한|받은|된)\s+(?:적|것|바)(?:이|은|도)?\s+${HAS_NOT}`, "g"),
];

/** 문장으로 나누고, 문장마다 부정하는 말을 자리 표시로 바꿔요. */
function sentencesWithoutDenials(text: string): string[] {
  return text
    .split(/(?<=[.!?。])\s+/)
    .map((sentence) => DENIALS.reduce((left, pattern) => left.replace(pattern, " ~ "), sentence));
}

/** 순위 변화를 깎아 말하거나 브랜드를 깎아내리는 표현. */
export const DISPARAGING_PHRASES = [
  "추락",
  "폭락",
  "몰락",
  "밀려난",
  "실패",
  "최악",
  "형편없",
  "쓰레기",
  "피해야 할",
  "속지 마",
] as const;

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F/u;

/** 문구 하나를 보고 규칙에 어긋난 점을 돌려줘요. 문제가 없으면 빈 배열이에요. */
export function findCopyProblems(text: string): string[] {
  const problems: string[] = [];
  if (text.trim() === "") problems.push("빈 문구");
  for (const phrase of EMPTY_PHRASES) {
    if (text.includes(phrase)) problems.push(`빈말 "${phrase}"`);
  }
  for (const pattern of EMPTY_PHRASES_EN) {
    if (pattern.test(text)) problems.push(`영어 빈말 ${pattern}`);
  }
  for (const pattern of PLACEHOLDER_PATTERNS) {
    if (pattern.test(text)) problems.push(`채우지 않은 자리 ${pattern}`);
  }
  for (const phrase of RANK_CLAIM_PHRASES) {
    if (text.includes(phrase)) problems.push(`순위를 품질이나 판매처럼 말함 "${phrase}"`);
  }
  const sentences = sentencesWithoutDenials(text);
  for (const pattern of ENDORSEMENT_PATTERNS) {
    if (sentences.some((sentence) => pattern.test(sentence))) problems.push(`GenRank.com의 인증처럼 보임 ${pattern}`);
  }
  if (sentences.some((sentence) => ENDORSE_GUARANTEE.test(sentence))) problems.push("GenRank.com의 보증처럼 보임");
  for (const phrase of DISPARAGING_PHRASES) {
    if (text.includes(phrase)) problems.push(`깎아내리는 표현 "${phrase}"`);
  }
  if (EMOJI.test(text)) problems.push("이모지");
  return problems;
}
