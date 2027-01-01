import { PILL_COLORS, type PillColor, type PillForm, type Tone } from "./look";

/**
 * 고른 알을 주소에 담는 글. 부모님께 보낸 링크는 다음 주에 쟁반이 바뀐 뒤에도 같은 알을 그려야 해서, 신고번호와 함께
 * 그림에 쓰는 값(알 하나의 무게, 하루 알 수, 모양, 색)을 담아요. 모두 공개된 신고에서 읽은 값이고, 보낸 사람이나 받는
 * 사람의 것은 담지 않아요.
 *
 * 모양: `신고번호_무게_하루알수_모양_색[_윗통색]`. 여러 알은 점으로 이어요.
 * 예: `20040020006729_800_1_b_brown-pc`(긴 알, 갈색, 보통 진하기, 비침)
 */
export interface DrawnPill {
  reportNo: string;
  mg: number;
  perDay: number;
  form: PillForm;
  color: PillColor;
  tone: Tone;
  clear: boolean;
  cap: PillColor | null;
}

/** 한 링크에 담는 알의 수. 받는 사람이 한 번에 답할 만큼만 보내요. */
export const MAX_SENT = 5;

/**
 * 신고번호의 모양: 인허가를 받은 해로 시작하는 숫자. 지금까지 본 것은 12~15자리예요(인허가번호 11자리 뒤에 일련번호). 주소는 누구나 고칠 수 있어서,
 * 부모님이 보는 화면에 전화번호나 다른 글이 신고번호인 것처럼 나오지 않게 막아요.
 */
export const isReportNo = (text: string) => /^(?:19|20)\d{10,14}$/.test(text);

const FORM_LETTER: Readonly<Record<PillForm, string>> = { oval: "o", oblong: "b", round: "r", hard: "h", "tablet-round": "t", "tablet-oblong": "l" };
const TONE_LETTER: Readonly<Record<Tone, string>> = { light: "l", plain: "p", deep: "d" };
const keyOf = <K extends string>(table: Readonly<Record<K, string>>, letter: string | undefined) =>
  (Object.keys(table) as K[]).find((key) => table[key] === letter) ?? null;
const isColor = (text: string | undefined): text is PillColor => text !== undefined && Object.hasOwn(PILL_COLORS, text);

export function pillCode({ reportNo, mg, perDay, form, color, tone, clear, cap }: DrawnPill): string {
  return [reportNo, Math.round(mg), perDay, FORM_LETTER[form], `${color}-${TONE_LETTER[tone]}${clear ? "c" : ""}`, ...(cap ? [cap] : [])].join("_");
}

export const pillsCode = (pills: readonly DrawnPill[]) => pills.map(pillCode).join(".");

function readCode(code: string): DrawnPill | null {
  const [reportNo, mgText, perDayText, letter, paint = "", cap, ...rest] = code.split("_");
  const mg = Number(mgText);
  const perDay = Number(perDayText);
  const form = keyOf(FORM_LETTER, letter);
  const [, color, toneLetter, clear] = /^([a-z]+)-([lpd])(c?)$/.exec(paint) ?? [];
  const tone = keyOf(TONE_LETTER, toneLetter);
  if (rest.length > 0 || !isReportNo(reportNo) || form === null || tone === null || !isColor(color)) return null;
  if (!/^\d{2,5}$/.test(mgText) || mg < 15 || mg > 10_000 || !/^\d{1,3}$/.test(perDayText) || perDay < 1 || perDay > 200) return null;
  if (cap !== undefined && !isColor(cap)) return null;
  return { reportNo, mg, perDay, form, color, tone, clear: clear === "c", cap: cap ?? null };
}

/** 주소에 담긴 알. 하나라도 읽지 못하면 null이에요. */
export function readPills(text: string): DrawnPill[] | null {
  const pills = text.split(".").map(readCode);
  if (pills.length > MAX_SENT || pills.some((pill) => pill === null)) return null;
  const found = pills as DrawnPill[];
  return new Set(found.map(({ reportNo }) => reportNo)).size === found.length ? found : null;
}

/** 답을 주소의 `#` 뒤에 담는 글. 알마다 한 자리예요: `y` 넘기겠다, `n` 크다. */
export const answersCode = (answers: readonly boolean[]) => answers.map((ok) => (ok ? "y" : "n")).join("");

export function readAnswers(hash: string, count: number): boolean[] | null {
  const text = hash.replace(/^#/, "");
  return text.length === count && /^[yn]+$/.test(text) ? [...text].map((letter) => letter === "y") : null;
}
