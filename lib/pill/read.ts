import type { ShelfAmount } from "@/lib/contracts";
import { readLook, type Look, type PillForm } from "./look";
import { sizeOf, type PillSize } from "./size";

/**
 * 품목제조 신고의 글에서 하루 알 수, 알 하나의 무게, 색과 모양을 읽어요.
 *
 * - 하루 알 수: 섭취방법("1일 1회, 1회 2캡슐(0.84g)")에서 읽어요.
 * - 알 하나의 무게: 섭취방법의 괄호 속 무게와, 기준규격의 표시량 빗금 뒤 무게("600 mg/0.84g")에서 읽어요.
 *   둘 다 있으면 견줘서, 어긋나면 읽지 못한 것으로 둬요.
 * - 색과 모양: 기준규격의 성상 문장에서 읽어요.
 *
 * 틀린 크기를 그리는 것이 못 그리는 것보다 나빠요. 양이 사람마다 다르거나("1~2정") 어느 것인지 가릴 수 없으면
 * 까닭을 붙여 돌려주고, 짐작해서 채우지 않아요.
 */

/** 읽을 신고. 선반 파일의 제품과 신고 기록에서 필요한 칸만 받아요. */
export interface PillSource {
  intake: string | null;
  standards: string | null;
  amounts: readonly ShelfAmount[] | null;
  /** 표시량의 무게가 하루에 먹는 알을 모두 더한 무게라는 것을 따로 확인했는지(lib/match/filings.ts). */
  dailyLabel?: boolean;
}

/**
 * 알로 그리지 못하는 까닭.
 * - `powder`, `liquid`: 가루나 액이에요.
 * - `soft`: 구미나 젤리예요.
 * - `pack`: 한 포에 무엇이 몇 알인지 신고에 없어요.
 * - `count`: 하루에 몇 알인지 읽지 못했어요.
 * - `range`: 하루에 먹는 양이 하나로 정해져 있지 않아요.
 * - `weight`: 알 하나의 무게를 읽지 못했어요.
 * - `split`: 하루에 여러 알인데 표시량의 무게만 있어요. 한 알의 무게인지 하루 무게인지 가릴 수 없어요.
 * - `clash`: 두 칸에서 읽은 무게가 서로 달라요.
 * - `look`: 모양을 읽지 못했어요.
 */
export const UNREAD_REASONS = ["powder", "liquid", "soft", "pack", "count", "range", "weight", "split", "clash", "look"] as const;
export type UnreadReason = (typeof UNREAD_REASONS)[number];

export interface Pill {
  /** 하루 알 수. */
  perDay: number;
  unit: string;
  /** 알 하나의 속 무게, mg. */
  mg: number;
  /**
   * 무게를 어디서 읽었는지. `both`는 섭취방법과 표시량이 서로 맞는 것, `intake`는 섭취방법에만 있는 것, `label`은
   * 표시량의 하루 무게를 하루 알 수로 나눈 것이에요.
   */
  from: "both" | "intake" | "label";
  /** 씹거나 녹여 먹는 알. */
  chew: boolean;
  look: Look & { form: PillForm };
  size: PillSize;
}

export type PillReading = { status: "ok"; pill: Pill } | { status: "unread"; reason: UnreadReason };

/* ── 하루 알 수 ── */

const PILL_UNITS = "캡슐|정|알|환|타블렛";
const SOFT_UNITS = "구미|젤리";
const PACK_UNITS = "포|스틱|병|팩|봉지|봉|앰플|앰풀|파우치|스푼|숟가락|티스푼|컵|매|ml|g(?!\\w)";
const ANY_UNIT = `${PILL_UNITS}|${SOFT_UNITS}|${PACK_UNITS}`;
const HANGUL_NUMBERS: Readonly<Record<string, string>> = { 한: "1", 두: "2", 세: "3", 네: "4", 다섯: "5", 여섯: "6" };

/** 전각, 쉼표, "캅셀", "한 알"처럼 적는 법만 다른 것을 맞춰요. */
function plain(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/캅셀|캅슐/g, "캡슐")
    .replace(/[∼～〜]/g, "~")
    .replace(/(한|두|세|네|다섯|여섯)\s*(번|알|정|캡슐|포|개)(?=[씩을를\s,.(]|$)/g, (_, number: string, unit: string) => `${HANGUL_NUMBERS[number]}${unit === "번" ? "회" : unit}`)
    .replace(/(\d)\s*번/g, "$1회")
    .replace(/\s+/g, " ");
}

const DAY = "(?:1일|하루|매일)(?:에)?";
const N = String.raw`(\d+(?:\.\d+)?)`;
/** "1일 2회, 1회 1정", "1일 1회 2캡슐". */
const TIMES_EACH = new RegExp(String.raw`${DAY}\s*${N}\s*회[\s,.:에]*(?:식[전후간][^\d]{0,12})?(?:(?:매\s*)?1\s*회(?:\s*섭취량)?[\s:]*(?:에|당)?\s*)?(?:각각?\s*)?${N}\s*(${ANY_UNIT})`, "g");
/** "1회 1정, 1일 2회". */
const EACH_TIMES = new RegExp(String.raw`(?<!\d\s*회[\s,]*)1\s*회(?:\s*섭취량)?[\s:]*(?:에|당)?\s*${N}\s*(${ANY_UNIT})[^.]{0,24}?${DAY}\s*${N}\s*회`, "g");
/** "1일 2캡슐", "1일 섭취량: 2캡슐". */
const PER_DAY = new RegExp(String.raw`${DAY}\s*(?:총\s*)?(?:섭취량|섭취\s*기준)?[\s:]*${N}\s*(${ANY_UNIT})`, "g");
const RANGE = new RegExp(String.raw`\d\s*(?:회|${ANY_UNIT})?\s*(?:~|-|내지|에서|또는)\s*\d+\s*(?:회|${ANY_UNIT})`);

interface Count {
  perDay: number;
  /** 한 번에 먹는 수. 모르면 하루 수와 같게 봐요. */
  each: number;
  unit: string;
}

function countsIn(text: string): Count[] {
  const found: Count[] = [];
  for (const [, times, each, unit] of text.matchAll(TIMES_EACH)) found.push({ perDay: Number(times) * Number(each), each: Number(each), unit });
  if (found.length === 0) for (const [, each, unit, times] of text.matchAll(EACH_TIMES)) found.push({ perDay: Number(times) * Number(each), each: Number(each), unit });
  if (found.length === 0) for (const [, day, unit] of text.matchAll(PER_DAY)) found.push({ perDay: Number(day), each: Number(day), unit });
  return found;
}

/** 적는 말만 다른 것은 같은 것으로 봐요. "알"은 무엇이든 될 수 있어요. */
const familyOf = (unit: string) => (unit === "타블렛" ? "정" : unit === "알" ? null : unit);
const OTHER_PILLS = new RegExp(String.raw`(\d+(?:\.\d+)?)\s*(${PILL_UNITS})(?!도|\s*(?:당|기준|=|중량))`, "g");

/** 읽은 하루 알 수에 들지 않는 알이 글에 더 있는지. "2정과 1캡슐"이면 함께 먹는 알이고, "1정(3~6세), 2정(7세 이상)"이면 사람마다 달라요. */
function otherPills(text: string, { perDay, each, unit }: Count): "count" | "range" | null {
  const times = [...text.matchAll(/(\d+)\s*회/g)].map(([, value]) => Number(value));
  for (const [, value, other] of text.replace(/[x×*]\s*\d+\s*\S*/g, " ").matchAll(OTHER_PILLS)) {
    const [mine, theirs] = [familyOf(unit), familyOf(other)];
    if (mine !== null && theirs !== null && mine !== theirs) return "count";
    const count = Number(value);
    if (count !== each && count !== perDay && !times.some((time) => time * count === perDay)) return "range";
  }
  return null;
}

/* ── 알 하나의 무게 ── */

const MASS = String.raw`${N}\s*(mg|㎎|g)(?![A-Za-z])`;
const toMg = (value: string, unit: string) => Number(value) * (unit === "g" ? 1000 : 1);
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.03;

/** 섭취방법에 적힌 무게. `each`는 한 알의 무게가 분명한 것, `serving`은 한 번에 먹는 양의 무게로 보이는 것. */
function weightIn(text: string, { unit, each }: Count): { each: number } | { serving: number } | null {
  // "1정당 800 mg", "2정 기준 1,600 mg".
  const perPill = new RegExp(String.raw`(?:(\d+)\s*)?${unit}\s*(?:당|기준|=|중량)[\s:]*${MASS}`).exec(text);
  if (perPill) return { each: toMg(perPill[2], perPill[3]) / (Number(perPill[1]) || 1) };
  const after = new RegExp(String.raw`${each}\s*${unit}\s*\(\s*(?:약|총|내용량)?\s*${MASS}\s*(?:/\s*${unit})?\s*(?:[x×*]\s*\d+[^)]*)?\)`).exec(text);
  if (!after) return null;
  const mg = toMg(after[1], after[2]);
  return /[x×*/]/.test(after[0]) ? { each: mg } : { serving: mg };
}

/** 표시량의 빗금 뒤 무게. 성분마다 다르면 가장 많이 나온 것을 써요. */
export function labelWeight(amounts: readonly ShelfAmount[] | null): number | null {
  const counts = new Map<number, number>();
  for (const { per } of amounts ?? []) {
    const match = per && new RegExp(`^${MASS}$`).exec(plain(per).trim());
    if (!match) continue;
    const mg = toMg(match[1], match[2]);
    counts.set(mg, (counts.get(mg) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** 알 하나의 무게로 볼 수 있는 폭. 넘으면 다른 수를 잘못 읽은 거예요. */
const plausible = (mg: number, unit: string) => (unit === "환" ? mg >= 15 && mg <= 10_000 : mg >= 40 && mg <= 3_000);

function pillWeight(text: string, count: Count, label: number | null): { mg: number; from: Pill["from"] } | UnreadReason {
  const { perDay, each } = count;
  const written = weightIn(text, count);
  if (!written) return label === null ? "weight" : { mg: label / perDay, from: "label" };
  if ("each" in written) {
    const { each: mg } = written;
    if (label === null) return { mg, from: "intake" };
    return near(mg * perDay, label) || near(mg, label) || near(mg * each, label) ? { mg, from: "both" } : "clash";
  }
  // 괄호 속 무게는 한 번에 먹는 양일 때가 많지만, 한 알의 무게를 적은 곳도 있어요. 표시량의 무게와 맞는 쪽을 골라요.
  const { serving } = written;
  if (label === null) return { mg: serving / each, from: "intake" };
  const times = perDay / each;
  if (near(serving * times, label) || (near(serving, label) && each === 1)) return { mg: serving / each, from: "both" };
  if (near(serving * perDay, label)) return { mg: serving, from: "both" };
  return near(serving, label) ? { mg: serving / each, from: "both" } : "clash";
}

/* ── 성상 ── */

const NEXT_ITEM = /\n|\s\(?(?:[2-9]|1\d)\s*[).](?!\d)|[②-⑳⑵-⒇]|\s\(?[나-힣]\)\s|\s나\.\s/;

/** 기준규격에서 성상 문장만 떼어 내요. */
export function lookSentence(standards: string | null): string | null {
  const start = standards && /성\s*상\s*[:：)\-]?\s*/.exec(standards);
  if (!standards || !start) return null;
  const rest = standards.slice(start.index + start[0].length).trimStart();
  const end = rest.search(NEXT_ITEM);
  const sentence = (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ").trim();
  return sentence === "" || sentence.length > 200 ? null : sentence;
}

const isPillLook = (look: Look): look is Look & { form: PillForm } => look.form !== "powder" && look.form !== "liquid";

/** 신고 하나를 읽어요. */
export function readPill({ intake, standards, amounts, dailyLabel = false }: PillSource): PillReading {
  const unread = (reason: UnreadReason): PillReading => ({ status: "unread", reason });
  const sentence = lookSentence(standards);
  const look = sentence === null ? null : readLook(sentence);
  if (sentence !== null && /구미|젤리/.test(sentence)) return unread("soft");
  if (look && !isPillLook(look)) return unread(look.form as "powder" | "liquid");

  const text = plain(intake ?? "");
  const counts = countsIn(text);
  if (counts.length === 0) return unread(RANGE.test(text) ? "range" : "count");
  if (counts.some(({ unit }) => new RegExp(`^(?:${SOFT_UNITS})$`).test(unit))) return unread("soft");
  if (counts.some(({ unit }) => !new RegExp(`^(?:${PILL_UNITS})$`).test(unit))) return unread("pack");
  if (RANGE.test(text) || new Set(counts.map(({ perDay }) => perDay)).size > 1) return unread("range");
  const [count] = counts;
  if (!Number.isInteger(count.perDay) || count.perDay < 1 || count.perDay > 200) return unread("count");
  const others = otherPills(text, count);
  if (others) return unread(others);

  const weight = pillWeight(text, count, labelWeight(amounts));
  if (typeof weight === "string") return unread(weight);
  if (!plausible(weight.mg, count.unit)) return unread("weight");
  if (weight.from === "label" && count.perDay > 1 && !dailyLabel) return unread("split");
  if (!look) return unread("look");
  return {
    status: "ok",
    pill: {
      perDay: count.perDay,
      unit: count.unit,
      mg: Math.round(weight.mg * 10) / 10,
      from: weight.from,
      chew: /씹어|녹여|츄어블/.test(text),
      look,
      size: sizeOf(look.form, weight.mg),
    },
  };
}

/** 하루에 여러 알인 신고에서, 표시량의 무게가 하루에 먹는 알을 모두 더한 무게인지. 두 칸에 모두 무게가 있을 때만 알 수 있어요. */
export function labelIsDaily(pill: Pill, amounts: readonly ShelfAmount[] | null): boolean | null {
  const label = labelWeight(amounts);
  return pill.from !== "both" || pill.perDay === 1 || label === null ? null : near(label, pill.mg * pill.perDay);
}

/* ── 성분의 하루 양 ── */

/** 하루 양을 견줄 수 있는 성분. 적는 이름이 회사마다 거의 같은 것만 넣어요. */
export const COMPARED = [
  { key: "omega3", name: "EPA와 DHA", pattern: /EPA.*DHA|DHA.*EPA/i },
  { key: "vitamin-c", name: "비타민C", pattern: /^비타민\s*C$/i },
  { key: "vitamin-d", name: "비타민D", pattern: /^비타민\s*D3?$/i },
  { key: "calcium", name: "칼슘", pattern: /^칼슘$/ },
  { key: "magnesium", name: "마그네슘", pattern: /^마그네슘$/ },
] as const;
export type ComparedKey = (typeof COMPARED)[number]["key"];

export interface DailyAmount {
  key: ComparedKey;
  name: string;
  /** 하루 양, mg. */
  mg: number;
}

/** 표시량의 무게가 하루에 먹는 무게와 같을 때만, 그 표시량을 하루 양으로 봐요. */
export function dailyAmounts(pill: Pill, amounts: readonly ShelfAmount[] | null): DailyAmount[] {
  const label = labelWeight(amounts);
  if (label === null || !near(label, pill.mg * pill.perDay)) return [];
  return COMPARED.flatMap(({ key, name, pattern }) => {
    const amount = amounts?.find((item) => pattern.test(item.name.trim()))?.amount;
    const match = amount && /^([\d.]+)\s*(mg|㎎|g|㎍|µg|μg|ug|mcg)(?![A-Za-z])/i.exec(plain(amount));
    if (!match) return [];
    const scale = /^(mg|㎎)$/i.test(match[2]) ? 1 : match[2].toLowerCase() === "g" ? 1000 : 0.001;
    return [{ key, name, mg: Number(match[1]) * scale }];
  });
}
