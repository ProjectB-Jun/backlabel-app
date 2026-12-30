import { FORM_WORDS, GENERIC_WORDS, MODIFIER_WORDS, PRODUCT_WORDS, SUFFIX_WORDS } from "./vocabulary";

/**
 * 이름을 견주는 규칙. 순수 함수라 자료 없이 시험해요.
 *
 * 틀리게 이으면 남의 기록이 엉뚱한 이름에 붙어요. 그래서 애매하면 잇지 않고, 잇지 않은 까닭을 남겨요.
 */

/** 법인 표시. 이름의 일부로 보지 않아요. */
const CORPORATE = /\((주|유|합|재|사)\)|주식회사|유한회사|유한책임회사|농업회사법인|영농조합법인/g;

/** 견주는 데 쓰는 꼴: 전각과 대문자를 맞추고 법인 표시를 빼요. 낱말 사이는 그대로 둬요. */
function plain(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(CORPORATE, " ");
}

/** 글자와 숫자만 남긴 꼴. 띄어쓰기와 문장 부호가 달라도 같은 이름이면 같아요. */
export function nameKey(text: string): string {
  return plain(text).replace(/[^\p{L}\p{N}]+/gu, "");
}

/** 낱말 단위로 나눈 꼴. */
export function nameWords(text: string): string[] {
  return plain(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
}

/** 함량과 개수. `500mg`, `90정`, `100억`처럼 숫자에 단위가 붙은 것이에요. */
const AMOUNT = /^\d+(\.\d+)?(mg|mcg|ug|μg|g|ml|iu|cfu|billion|정|캡슐|포|억마리|억|만|매|병|알|환|구미|일분|주분|개월분|개월|회분)/;
/** 비타민의 기호만 적은 것. `d3`, `b12`, `c1000`. */
const VITAMIN_CODE = /^(b\d{1,2}|d[23]|k[12]|c\d{3,4})(?![a-z0-9])/;
/** 원료 이름 뒤에 붙는 기호와 숫자. `비타민c`의 `c`, `오메가3`의 `3`. */
const CODE = /^([a-z]?\d+|[a-z](?![a-z]))/;

/** 낱말 하나를 주어진 말과 기호로 빈틈없이 나눌 수 있는지. 처음에 올 수 있는 기호와 그 뒤의 것이 달라요. */
function covers(word: string, vocabulary: readonly string[], first: readonly RegExp[], later: readonly RegExp[], suffixes: readonly string[] = []): boolean {
  const reach = new Array<boolean>(word.length + 1).fill(false);
  reach[0] = true;
  for (let from = 0; from < word.length; from += 1) {
    if (!reach[from]) continue;
    const rest = word.slice(from);
    for (const pattern of from === 0 ? first : later) {
      const code = pattern.exec(rest)?.[0];
      if (code) reach[from + code.length] = true;
    }
    for (const known of vocabulary) if (rest.startsWith(known)) reach[from + known.length] = true;
    if (from > 0) for (const suffix of suffixes) if (rest.startsWith(suffix)) reach[from + suffix.length] = true;
  }
  return reach[word.length];
}

/** 이름 뒤에 와도 더 긴 이름이 되지 않는 말. */
const TAIL_WORDS: readonly string[] = [...PRODUCT_WORDS, ...FORM_WORDS, ...MODIFIER_WORDS];

/** 꾸미는 말로만 된 낱말. `골드`, `고함량`. */
const isModifier = (word: string) => covers(word, MODIFIER_WORDS, [], []);

/** 원료, 제형, 함량, 꾸미는 말로만 된 낱말. 숫자나 글자 하나만 있는 것은 이름의 일부일 수 있어서 아니에요. */
const isTailWord = (word: string) => covers(word, TAIL_WORDS, [AMOUNT, VITAMIN_CODE], [AMOUNT, CODE], SUFFIX_WORDS);

/** 낱말이 붙어 있어도(`가나다비타민D`) 이름으로 보는 가장 짧은 길이. */
const GLUED_MIN_LENGTH = 3;

/** 이름 뒤에 붙여 쓴 말이 원료, 제형, 함량으로 시작하고 끝까지 흔한 말이면 이름은 그 앞에서 끝난 거예요. */
function isProductTail(rest: string): boolean {
  const starts = AMOUNT.test(rest) || [...PRODUCT_WORDS, ...FORM_WORDS].some((word) => rest.startsWith(word));
  return starts && isTailWord(rest);
}

/**
 * 이름이 끝난 자리 뒤에 오는 말로 보아 이름이 정말 거기서 끝났는지. 꾸미는 말은 건너뛰고, 원료나 제형이
 * 나오거나 글이 끝나면 그래요. `가나다 골드 루테인`은 그렇고, `가나다 초이스 루테인`은 `가나다 초이스`라는
 * 다른 브랜드일 수 있어서 아니에요.
 */
function endsClearly(words: readonly string[], end: number): boolean {
  // 이름이 원료로 끝나면 바로 뒤의 숫자는 함량이에요(`가나다 비타민C` 뒤의 `1000`).
  const last = words[end - 1];
  if (isTailWord(last) && !isModifier(last) && /^\d+$/.test(words[end] ?? "")) return true;
  for (const word of words.slice(end)) {
    if (!isTailWord(word)) return false;
    if (!isModifier(word)) return true;
  }
  return true;
}

export interface NameSpan {
  /**
   * `clear`는 이름이 낱말 끝에서 끝나고 뒤에 원료, 제형, 꾸미는 말만 이어지는 것, `whole`은 낱말 끝에서
   * 끝나지만 뒤에 모르는 말이 오는 것, `part`는 더 긴 낱말의 앞부분과만 같은 것이에요. `가나다`는
   * `가나다 루테인`과 `가나다루테인`에서 clear, `가나다 초이스`에서 whole, `가나다원 루테인`에서 part예요.
   */
  kind: "clear" | "whole" | "part";
  /** 이름이 끝난 자리 다음 낱말의 번호. */
  end: number;
}

/** 글의 `start`번째 낱말부터 그 이름이 나오는지. */
export function nameAt(words: readonly string[], start: number, key: string): NameSpan | null {
  let joined = "";
  for (let index = start; index < words.length && joined.length < key.length; index += 1) {
    joined += words[index];
    const end = index + 1;
    if (joined === key) return { kind: endsClearly(words, end) ? "clear" : "whole", end };
    if (joined.startsWith(key)) {
      const glued = key.length >= GLUED_MIN_LENGTH && isProductTail(joined.slice(key.length));
      return { kind: glued && endsClearly(words, end) ? "clear" : "part", end };
    }
    if (!key.startsWith(joined)) return null;
  }
  return null;
}

/** 글 어딘가에 이 이름이 들어 있는지. 짧은 이름은 다른 낱말에도 흔히 들어 있어서 낱말의 처음에서만 봐요. */
export function mentionsName(words: readonly string[], key: string): boolean {
  if (key.length >= GLUED_MIN_LENGTH) return words.join("").includes(key);
  return words.some((_, start) => nameAt(words, start, key) !== null);
}

/** 낱말 하나가 흔한 말만으로 이루어졌는지. `비타민c`, `오메가3`, `1000`, `고함량비타민d3`이 그래요. */
const isGenericWord = (word: string) => covers(word, GENERIC_WORDS, [AMOUNT, CODE], [AMOUNT, CODE], SUFFIX_WORDS);

/** 원료, 제형, 나라, 인증 표시 같은 말만으로 된 이름. 어느 회사의 것인지 가릴 수 없어요. */
export function isGenericName(name: string): boolean {
  return nameWords(name).every(isGenericWord);
}

/**
 * 이름에서 흔한 말을 뺀 나머지. `가나다 식물성 오메가3`은 `가나다`. 흔한 말만 있거나 남은 것이 너무 짧으면
 * 이름 전체를 써요. 회수 기록에 이 이름의 제품이 있는지 넓게 볼 때 써요.
 */
export function distinctiveKey(name: string): string {
  const key = nameWords(name)
    .filter((word) => !isGenericWord(word))
    .join("");
  return key.length >= GLUED_MIN_LENGTH ? key : nameKey(name);
}

/** 이름 뒤에 붙는 설명. 품목명에는 나오지 않아서 견줄 때 빼요. */
const TRAILING = /(\s+(시리즈|제품|라인|브랜드))+$/;

/**
 * 괄호 안의 설명과 끝에 붙은 설명을 뺀 이름. `가나다 (라마 브랜드)`와 `가나다 시리즈`는 `가나다`.
 * 괄호 안의 말은 회사 이름이나 제품군일 수 있어서 다른 이름으로 쓰지 않아요.
 */
export function baseName(name: string): string {
  const base = name.replace(/\s*[(\[（][^()\[\]（）]*[)\]）]/g, " ").replace(/\s+/g, " ").trim().replace(TRAILING, "");
  return nameKey(base) === "" ? name : base;
}

/** 앞이 회사 이름인 이름을 회사와 제품 이름으로 나눠요. 앞이 회사 이름이 아니면 null. */
export function splitCompany(name: string, isCompany: (key: string) => boolean): { company: string; product: string } | null {
  const words = nameWords(name);
  for (let count = words.length - 1; count > 0; count -= 1) {
    const company = words.slice(0, count).join("");
    if (isCompany(company)) return { company, product: words.slice(count).join(" ") };
  }
  return null;
}

/**
 * 인허가번호와 신고번호를 견주는 꼴. 번호가 아니거나 자리만 채운 값(`0`, `-`, `000000`, `해당없음`)이면
 * null이에요. 그런 값으로 이으면 서로 다른 회사가 한 회사가 돼요.
 */
export function recordNumber(text: string | null): string | null {
  const number = (text ?? "").normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "").toUpperCase();
  return number.length > 1 && /\d/.test(number) && !/^(.)\1*$/u.test(number) ? number : null;
}
