import type { ShelfAmount } from "@/lib/contracts";

/**
 * 신고된 기준규격 글에서 성분마다의 함량을 골라요.
 *
 * 기준규격은 "2) 비타민C: 표시량(100 mg/ 1560 mg)의 80 ~ 150%" 같은 항목이 이어진 글이에요. 표시량이 회사가
 * 넣었다고 신고한 양이라, 그 양만 옮겨요. 성상, 중금속, 대장균군처럼 함량이 아닌 항목은 빼요. 셈하거나 단위를
 * 바꾸지 않아요.
 *
 * 틀린 양을 적는 것이 못 읽는 것보다 나빠요. 양의 앞뒤가 잘린 것 같으면 고르지 않고 그 줄을 통째로 옮겨요.
 *
 * 회사마다 적는 꼴이 달라요. 2026년 12월 24일과 25일에 식품안전나라에서 본 꼴을 읽어요.
 * - 양이 표시량 뒤에 있음: "표시량(10 mg/500 mg)", "표시량 10 mg/500 mg", "표시량의 80~150% (표시량 : 10 mg/500 mg)"
 * - 양이 표시량 앞에 있음: "비타민C 10 mg/500 mg : 표시량의 80~150%", "10억 CFU/2 g (표시량 이상)"
 * - 표시량이라는 말이 없음: "16 mg/1000 mg의 80~120%", "10억 CFU/g 이상", "9 mg/130 ml"
 * - 단위와 무게가 이름에 있음: "비타민A (200 ug RE/130 g) : 160 ~ 300", "실리마린 (mg/130 g) : 100~150"
 * - 성분 이름이 윗줄에 있음: "비타민C" 다음 줄에 "표시량(10 mg/500 mg)의 80~150%"
 */

/** 표시량, 표시값. "표시랑", "포시량"으로 잘못 적은 글도 있어요. */
const LABEL = /[표포]시[량값랑]/g;

/** "1,025", "3.0 x 10^11", 점으로 끊은 "200.000.000". */
const PLAIN = String.raw`(?:\d{1,3}(?:\.\d{3}){2,}|\d[\d,]*(?:\.\d+)?)`;
const NUMBER = String.raw`(?:(?:${PLAIN}\s*[x×*]\s*)?10\s*(?:\^\s*\d{1,2}|[⁰¹²³⁴⁵⁶⁷⁸⁹]{1,2})|${PLAIN})`;
const MASS = "mg|㎎|㎍|[µμu]g|mcg|g";
const UNIT = String.raw`(?:${MASS}|IU|CFU)(?:\s*(?:[αa]-?TE|NE|RAE|RE|DFE))?(?![A-Za-z])`;
/** "10억 CFU", "1,000,000,000(10억) CFU", "5 mg α-TE" 같은 양. */
const AMOUNT = String.raw`${NUMBER}(?:\s*[십백천만억조]+)?(?:\s*\([^()]*\))?\s*${UNIT}`;
const WEIGHT = String.raw`(?:${MASS}|㎖|m[lℓ]|정|캡슐|포|병|환)(?![A-Za-z])`;
const QUANTITY = String.raw`(?<![\w.,])${AMOUNT}(?:\s*/\s*(?:${NUMBER}\s*)?${WEIGHT})?`;
const QUANTITIES = new RegExp(QUANTITY, "gi");
const LEADING_QUANTITY = new RegExp(`^${QUANTITY}`, "i");
/** 수와 단위만 있는 제품의 무게. "g"나 "1.0 g, 1회 섭취기준"은 아니에요. */
const WEIGHT_ONLY = new RegExp(`^${NUMBER}\\s*${WEIGHT}$`, "i");

/** 단위와 무게가 이름의 괄호에 있고 콜론 뒤에 수만 있는 줄. */
const UNIT_IN_NAME = new RegExp(String.raw`\(\s*${UNIT}\s*/\s*(?:${NUMBER}\s*)?${WEIGHT}\s*\)\s*[:：]\s*(?=\d)`, "i");

/**
 * 이 글 바로 뒤의 양은 다른 수의 뒷부분이에요. "500 ㎍ / 600 mg"의 600 mg, "3 x 10^11 CFU"의 11 CFU, "0.2-0.7 mg"의
 * 0.7 mg 같은 것. "비타민 B12 - 10 ㎍"의 12는 이름이에요.
 */
const CUT_BEFORE = new RegExp(
  String.raw`(?:[/^<>≤≥≦≧~∼～±]|\d\s*[x×*]|(?<!(?<![A-Za-z])[A-Za-z]\d?)\d\s*(?:${UNIT}|[%％])?\s*(?:[-–—]|내지|에서))\s*$`,
  "i",
);
/** 온전한 양 뒤에는 이런 글만 와요. 다른 글이 오면 뒷부분이 잘린 거예요. "500 mg GAE/600 mg"의 500 mg 같은 것. */
const CLEAN_AFTER = /^\s*(?:[.,;]?\s*$|[(){}[\]:：±]|의(?=[\s\d(])|이[상하]|미만|[표포]시|,?\s*\d[\d.,]*\s*[%％~∼～–-])/;

/** 양 바로 뒤에 붙은 기준의 폭("의 80 ~ 150%"). */
const RANGE = /^\s*(?:의\s*)?\(?\s*\d[\d.,]*\s*[%％~∼～–-]/;
const LIMIT = /^\s*(?:이하|미만)/;
const FLOOR = /^\s*이상/;
/** 양이 적혀 있어도 함량이 아닌 항목. */
const NOT_AMOUNT = new RegExp(
  [
    "음성|불검출|세균|대장균|진균|곰팡이|효모|살모넬라|포도상구균|호기성|총\\s*균|Salmonella|\\bcoli|aureus|TAMC|TYMC",
    "납(?!두)|비소|카드뮴|수은|중금속|\\b(?:lead|arsenic|cadmium|mercury)\\b",
    "잔류|용매|헥산|벤조피렌|이산화황|농약|톡신|다이옥신|멜라민|내용량|중량|비중|밀도|수분|회분",
  ].join("|"),
  "i",
);
/** 1 kg에 든 양은 중금속이나 잔류 물질의 기준이에요. */
const PER_KG = /^\s*\/\s*(?:kg|㎏)/i;

const HANGUL = "가나다라마바사아자차카타파하";
const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
const PARENTHESIZED = "⑴⑵⑶⑷⑸⑹⑺⑻⑼⑽⑾⑿⒀⒁⒂⒃⒄⒅⒆⒇";
const MARKER = new RegExp(
  String.raw`(?:^|(?<=\s))(?:\((\d{1,2})\)|(\d{1,2})\)|(\d{1,2})\.(?!\d)|([${CIRCLED}])|([${PARENTHESIZED}])|\(?([${HANGUL}])\)|([${HANGUL}])\.)`,
  "g",
);
/** 줄이나 이름 앞에 남은 번호와 표시. */
const BULLET = new RegExp(String.raw`^(?:[-•·*※○●▪∙ㆍ:：]|\(?\d{1,2}\)|\d{1,2}\.(?!\d)|[${CIRCLED}${PARENTHESIZED}]|\(?[${HANGUL}]\)|[${HANGUL}]\.)\s*`);
/** 성분이 아니라 재는 대상을 적은 이름. 윗줄의 성분 이름을 함께 적어요. */
const SUBJECT = /^[[({<]?\s*(?:(?:최종|완|원료성)?\s*제품|원료|원재료)\s*[\])}>]?$/;

const CLOSING: Readonly<Record<string, string>> = { "(": ")", "{": "}", "[": "]" };

const WIDE = "（）｛｝［］";
/** 전각 괄호를 보통 괄호로 바꾸고, 이어진 빈칸을 하나로 줄여요. */
const tidy = (text: string) =>
  text.replace(/[（）｛｝［］]/g, (mark) => "(){}[]"[WIDE.indexOf(mark)]).replace(/\s+/g, " ").trim();

function withoutBullet(text: string): string {
  const rest = text.replace(BULLET, "");
  return rest === text ? text : withoutBullet(rest);
}

const toName = (text: string) => withoutBullet(text.trim()).replace(/[\s:：({[–—-]+$/, "");

/* ── 항목 나누기 ── */

interface Marker {
  no: number;
  style: number;
  from: number;
  to: number;
}

function markersIn(text: string): Marker[] {
  return [...text.matchAll(MARKER)].map((match) => {
    const style = match.slice(1).findIndex((group) => group !== undefined);
    const mark = match[style + 1];
    const order = [CIRCLED, PARENTHESIZED, HANGUL].map((marks) => marks.indexOf(mark)).find((at) => at >= 0);
    return { no: order === undefined ? Number(mark) : order + 1, style, from: match.index, to: match.index + match[0].length };
  });
}

/** 번호가 1부터 차례로 이어지는 자리에서만 나눠요. 글 가운데의 "(5)" 같은 것에서 나누지 않으려고요. `head`는 첫 번호 앞의 글이에요. */
function splitItems(text: string): { head: string; items: string[] } {
  const markers = markersIn(text);
  const follow = (from: readonly Marker[]) => {
    const cuts: Marker[] = [];
    for (const marker of from) if (marker.no === cuts.length + 1) cuts.push(marker);
    return cuts;
  };
  // 항목 안에서 다른 꼴로 다시 매긴 번호와 섞지 않아요. 번호의 꼴이 들쭉날쭉한 글이면 꼴을 가리지 않아요.
  const first = markers.find(({ no }) => no === 1);
  const same = follow(markers.filter(({ style }) => style === first?.style));
  const cuts = same.length > 1 ? same : follow(markers);
  return { head: text.slice(0, cuts[0]?.from), items: cuts.map(({ to }, index) => text.slice(to, cuts[index + 1]?.from)) };
}

/** 괄호를 닫지 않고 끝난 줄은 다음 줄과 이어요. */
function linesOf(text: string): string[] {
  const lines: string[] = [];
  let open = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = tidy(`${open} ${raw}`);
    open = line.split("(").length > line.split(")").length && line.length < 200 ? line : "";
    if (!open && line) lines.push(line);
  }
  return open ? [...lines, open] : lines;
}

/* ── 양 고르기 ── */

interface Found {
  text: string;
  at: number;
}

/** 여는 괄호에서 시작해 짝이 맞는 괄호까지의 안쪽 글. 짝이 없으면 null. */
function insideBrackets(text: string): string | null {
  const close = CLOSING[text[0]];
  let depth = 0;
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === text[0]) depth += 1;
    if (text[at] === close) depth -= 1;
    if (depth === 0) return text.slice(1, at).trim();
  }
  return null;
}

const only = (found: readonly Found[]): Found | null =>
  found.length > 0 && found.every(({ text }) => text === found[0].text) ? found[0] : null;

interface Quantity extends Found {
  /** 양을 감싼 괄호를 닫은 다음의 글. */
  after: string;
  /** 앞이나 뒤가 잘려서 그대로 옮기면 틀리는 양. */
  cut: boolean;
}

function quantitiesIn(line: string): Quantity[] {
  return [...line.matchAll(QUANTITIES)].map(({ 0: text, index: at }) => {
    const after = line.slice(at + text.length);
    const cut = CUT_BEFORE.test(line.slice(0, at)) || !CLEAN_AFTER.test(after);
    return { text, at, after: after.replace(/^\s*[)}\]]/, ""), cut };
  });
}

const uncut = (found: readonly Quantity[]): Found | null => (found.some(({ cut }) => cut) ? null : only(found));

/** 표시량이라고 적힌 줄의 양. 없거나 어느 것인지 가릴 수 없으면 null. */
function labelled(line: string, labels: readonly RegExpExecArray[]): Found | null {
  const found: Found[] = [];
  for (const label of labels) {
    const body = line.slice(label.index + label[0].length).replace(/^\s*[:：]?\s*/, "");
    const at = line.length - body.length;
    if (body[0] in CLOSING) {
      const inside = insideBrackets(body);
      if (inside === null) return null;
      const quantity = LEADING_QUANTITY.exec(inside)?.[0];
      if (quantity && RANGE.test(inside.slice(quantity.length))) found.push({ text: quantity, at });
      // "표시량(mg)"이나 "표시량(80~150%)"은 양이 아니에요.
      else if (/\d/.test(inside) && !/^[\d\s.,%％~∼～–-]+$/.test(inside)) found.push({ text: inside, at });
    } else {
      const quantity = LEADING_QUANTITY.exec(body)?.[0];
      if (quantity && !CLEAN_AFTER.test(body.slice(quantity.length))) return null;
      if (quantity) found.push({ text: quantity, at });
    }
  }
  if (found.length > 0) return only(found);
  const outside = quantitiesIn(line).filter(({ after }) => !LIMIT.test(after));
  const weighed = outside.filter(({ text }) => text.includes("/"));
  return uncut(weighed.length > 0 && !outside.some(({ cut }) => cut) ? weighed : outside);
}

/**
 * 표시량이라는 말이 없는 줄의 양. 중금속이나 세균수를 함량으로 잘못 옮기지 않게, 제품의 무게까지 적힌 양만 골라요.
 * `beside`는 같은 글의 다른 줄에 표시량이 적혀 있다는 뜻이에요.
 */
function unlabelled(line: string, beside: boolean): Quantity[] {
  return quantitiesIn(line).flatMap((quantity) => {
    const { text, at, after, cut } = quantity;
    if (NOT_AMOUNT.test(line.slice(0, at)) || PER_KG.test(after)) return [];
    if (cut) {
      // 양을 온전히 읽지 못했어도 함량을 적은 줄로 보이면 골라 둬서, 줄이 통째로 나오게 해요.
      const about = /\d\s*[%％]/.test(after) || FLOOR.test(after) || beside;
      return about && line.includes("/") && !/이하|미만/.test(after) ? [quantity] : [];
    }
    if (!text.includes("/") || LIMIT.test(after)) return [];
    // "이상"은 표시량이 아니라 가장 적은 양이라는 뜻이라서 함께 옮겨요.
    return [{ ...quantity, text: `${text}${FLOOR.exec(after)?.[0] ?? ""}` }];
  });
}

/** 빗금 뒤가 제품의 무게일 때만 나눠요. 빗금이 여럿이면 어느 것이 무게인지 알 수 없어요. */
function weigh(text: string): Pick<ShelfAmount, "amount" | "per"> {
  const [amount, per, ...rest] = text.split("/").map((part) => part.trim());
  return rest.length === 0 && per && /\d/.test(amount) && WEIGHT_ONLY.test(per) ? { amount, per } : { amount: text.trim(), per: null };
}

interface Reading extends ShelfAmount {
  /** 양을 가려내지 못해 글을 통째로 옮겼는지. */
  whole: boolean;
}

function read(line: string, beside: boolean): Reading | null {
  const labels = [...line.matchAll(LABEL)];
  const bare = labels.length > 0 ? [] : unlabelled(line, beside);
  if (labels.length === 0 && bare.length === 0) {
    const unit = UNIT_IN_NAME.exec(line);
    if (!unit || NOT_AMOUNT.test(line) || /이하|미만/.test(line)) return null;
    return { name: toName(line.slice(0, unit.index + unit[0].length)), amount: line.slice(unit.index + unit[0].length), per: null, whole: true };
  }
  const found = labels.length > 0 ? labelled(line, labels) : uncut(bare);
  const from = Math.min(labels[0]?.index ?? Infinity, found?.at ?? bare[0]?.at ?? Infinity);
  if (found) return { name: toName(line.slice(0, from)), ...weigh(found.text), whole: false };
  const colon = line.search(/[:：]/);
  const to = colon < 0 ? from : Math.min(colon, from);
  return { name: toName(line.slice(0, to)), amount: line.slice(to).replace(/^[:：]\s*/, ""), per: null, whole: true };
}

interface Block {
  readings: Reading[];
  /** 마지막으로 본 이름뿐인 줄. 다음 줄이나 안쪽 항목의 성분 이름이에요. */
  above: string;
}

/** 줄마다 읽어요. 이름이 없는 줄에는 윗줄의 이름을 붙여요. */
function readLines(lines: readonly string[], beside: boolean, heading = ""): Block {
  const readings: Reading[] = [];
  let above = heading;
  for (const line of lines) {
    const reading = read(line, beside);
    if (!reading) {
      const name = toName(line);
      // "성상: 분말"처럼 값까지 적은 줄은 이름이 아니에요.
      if (name && !/[:：]/.test(name) && name.length <= 80) above = name;
    } else if (reading.name === "") {
      // 윗줄에서 양을 읽었고 이 줄은 그 양의 기준("(표시량의 80~150%)")일 뿐이면 넘어가요.
      if (above || !reading.whole || readings.length === 0) readings.push({ ...reading, name: above });
    } else if (SUBJECT.test(reading.name)) {
      readings.push({ ...reading, name: `${above} ${reading.name}`.trim() });
    } else {
      readings.push(reading);
      above = "";
    }
  }
  return { readings, above };
}

function readItem(item: string, beside: boolean, heading: string): Reading[] {
  const lines = linesOf(item);
  const { readings } = readLines(lines, beside, heading);
  if (readings.length > 1) return readings;
  // 성분 여럿을 줄을 바꾸지 않고 번호로만 나눈 글.
  const nested = readItems(item, beside, 2);
  if (nested.length > 1) return nested;
  // 이름, 양, 표시량이 여러 줄에 나뉘어 있는 글.
  if (lines.length > 1 && readings.some(({ name, whole }) => whole || name === "")) {
    const joined = read(lines.join(" "), beside);
    if (joined && !joined.whole && joined.name !== "") return [joined];
  }
  return readings;
}

/** 번호로 나눠 읽어요. 번호가 `least`개보다 적으면 읽지 않아요. 첫 번호 앞의 글도 빠뜨리지 않아요. */
function readItems(text: string, beside: boolean, least: number): Reading[] {
  const { head, items } = splitItems(text);
  if (items.length < least) return [];
  const { readings, above } = readLines(linesOf(head), beside);
  return [...readings, ...items.flatMap((item) => readItem(item, beside, above))];
}

export function amountsOf(standards: string): ShelfAmount[] {
  return readItems(standards, standards.search(LABEL) >= 0, 0)
    .filter(({ amount }) => /[\d십백천만억조]/.test(amount)) // "표시량 이상"처럼 수가 없는 줄은 함량이 아니에요.
    .map(({ name, amount, per }) => ({ name, amount, per }));
}
