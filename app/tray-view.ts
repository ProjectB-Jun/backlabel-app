import type { CountedQuestion } from "@/components/pill/Answers";
import type { SentPill } from "@/components/pill/AskPills";
import type { MissingItem, PillItem, TrayPill } from "@/components/pill/types";
import type { Shelf, Tray } from "@/lib/contracts";
import { HOME_TOPIC } from "@/lib/contracts";
import { TRAY_COPY } from "@/lib/copy";
import { amountsOf } from "@/lib/match/amounts";
import { answerCounts, drawnFilings, readFiling, type DrawnFiling } from "@/lib/match/tray";
import { dailyAmounts, kindCounts, lookSentence, widestPair, type DailyAmount, type DrawnPill, type KindCount, type PillKind, type PillPair } from "@/lib/pill";
import { SINGLE_PAGES, pagePath } from "@/lib/seo/routes";
import { pillRecords, showsFiler } from "./pill-records";

/** 쟁반 파일을 화면 부품이 받는 값으로 바꾸는 순수 함수. */

const round = (value: number) => Math.round(value * 10) / 10;

function toItem({ said, filing, pill, kind }: DrawnFiling, shelf: Shelf | null): PillItem {
  const { length, width, min, max } = pill.size;
  return {
    reportNo: filing.reportNo,
    mg: pill.mg,
    perDay: pill.perDay,
    form: pill.look.form,
    color: pill.look.color,
    tone: pill.look.tone,
    clear: pill.look.clear,
    cap: pill.look.cap,
    name: filing.name,
    company: filing.company,
    kind,
    unit: pill.unit,
    daily: dailyAmounts(pill, filing.standards ? amountsOf(filing.standards) : null),
    known: pill.look.known,
    length: round(length),
    width: round(width),
    min: round(min),
    max: round(max),
    link: filing.link,
    said: said.name,
    entityUrl: said.sourceUrl,
    companyHref: showsFiler(filing, said.slug, shelf) ? pagePath({ unit: "brand", key: said.slug }) : null,
    records: pillRecords(filing, said.slug, shelf),
    models: [...new Set(said.said.flatMap(({ models }) => models))],
    questions: said.said.map(({ question }) => question),
    intake: filing.intake,
    look: lookSentence(filing.standards),
  };
}

/** 이 화면의 값이 나온 측정과 신고 자료. */
export const sourceOf = (tray: Tray) => ({
  weekStart: tray.weekStart,
  sourceUrl: tray.category.sourceUrl,
  kind: "category" as const,
  external: [{ ...tray.reports, recordId: "dataset" }],
});

/** 하루 양을 말할 때 쓰는 이름. */
export const amountName = ({ key, name }: DailyAmount): string => (key === "omega3" ? TRAY_COPY.kinds.omega3 : name);

/** 쟁반에 놓을 알. 선반을 넘기면 회사의 기록도 붙여요. */
export const pillItems = (tray: Tray, shelf: Shelf | null = null): PillItem[] => drawnFilings(tray).map((drawn) => toItem(drawn, shelf));

/** 쟁반의 칸에 넘기는 값만 남겨요. 신고한 글과 기록은 알 하나의 화면에서 봐요. */
export const toSpot = ({ reportNo, mg, perDay, form, color, tone, clear, cap, name, unit, length, width, link }: PillItem): TrayPill => ({ reportNo, mg, perDay, form, color, tone, clear, cap, name, unit, length, width, link });

/** 알 하나의 화면 주소. */
export const pillHref = ({ reportNo }: Pick<PillItem, "reportNo">) => pagePath({ unit: "pill", key: reportNo });

/** AI가 말한 이름마다, 이름이 가장 잘 맞는 알의 화면 주소. 약통에서 바로 가요. */
export function pillHrefs(tray: Tray): Map<string, string> {
  const items = pillItems(tray);
  // 뒤에서부터 넣어서, 이름이 잘 맞는 앞의 알이 남아요.
  return new Map(items.reverse().map((item) => [item.said, pillHref(item)]));
}

/** 쟁반 한 화면에 놓는 알의 수. 폭 390px, 높이 844px에서 내리지 않아도 다 보이는 만큼이에요. */
export const PER_TRAY = 6;

/** 쟁반의 주소: `/pills`, `/pills/omega3`, 다음 쪽은 `/pills/all/2`, `/pills/omega3/2`. */
export interface TrayAt {
  /** null이면 모든 종류. */
  kind: PillKind | null;
  /** 몇 번째 쪽인지. 1부터예요. */
  page: number;
}
const ALL = "all";

export function trayHref({ kind, page }: TrayAt): string {
  const first = kind === null ? SINGLE_PAGES.pills : pagePath({ unit: "kind", key: kind });
  if (page === 1) return first;
  return `${kind === null ? `${first}/${ALL}` : first}/${page}`;
}

/** 주소의 마디를 읽어요. 첫 쪽의 주소는 하나뿐이라, `/pills/all`이나 `/pills/omega3/1`은 없는 주소예요. */
export function readTrayAt(segments: readonly string[], kinds: readonly KindCount[]): TrayAt | null {
  const [first, second, ...rest] = segments;
  if (first === undefined) return { kind: null, page: 1 };
  if (rest.length > 0 || (second !== undefined && !/^[1-9]\d?$/.test(second))) return null;
  const page = second === undefined ? 1 : Number(second);
  const kind = kinds.find((option) => option.kind === first)?.kind ?? null;
  if (kind === null && first !== ALL) return null;
  return page === 1 && (kind === null || second !== undefined) ? null : { kind, page };
}

/** 한 종류는 짧은 알부터, 모두 볼 때는 맨 앞의 두 알 다음에 이름이 잘 맞는 것부터 놓아요. */
export function trayOrder(items: readonly PillItem[], kind: PillKind | null, opening: Opening): PillItem[] {
  if (kind !== null) return items.filter((item) => item.kind === kind).sort((a, b) => a.length - b.length || a.mg - b.mg);
  const first = [opening.light, opening.heavy].filter((item) => item !== null);
  return [...first, ...items.filter((item) => !first.includes(item))];
}

/** 알을 하나도 그리지 못한 이름과 까닭. */
export function missingItems(tray: Tray): MissingItem[] {
  return tray.names.flatMap((name): MissingItem[] => {
    const readings = name.filings.map(readFiling);
    if (readings.some(({ status }) => status === "ok")) return [];
    const [first] = readings;
    return [{ id: name.id, said: name.name, entityUrl: name.sourceUrl, reason: first?.status === "unread" ? first.reason : null }];
  });
}

/** 쟁반 맨 앞에 놓을 알. 보통 둘이고, 그릴 수 있는 알이 하나뿐이면 `light`가 없어요. */
export type Opening =
  | { kind: "pair"; pair: PillPair<PillItem>; light: PillItem; heavy: PillItem }
  /** `topic`이 null이면 한 종류로 두 알을 채우지 못해서 모든 종류에서 골랐어요. */
  | { kind: "pick"; topic: PillKind | null; loose: boolean; light: PillItem | null; heavy: PillItem };

/** 알이 하나라도 있으면 언제나 무언가를 골라요. 두 알을 못 골랐다고 목록까지 숨기지 않으려는 거예요. */
export function openingOf(items: readonly PillItem[], kinds: readonly KindCount[]): Opening | null {
  const pair = widestPair(items.filter(({ link }) => link === "same"));
  if (pair) return { kind: "pair", pair, light: pair.light, heavy: pair.heavy };
  const topic = kinds.find(({ kind }) => kind === "omega3")?.kind ?? kinds.find(({ kind }) => kind !== "other")?.kind ?? null;
  const group = items.filter(({ kind }) => topic === null || kind === topic).sort((a, b) => a.length - b.length);
  const heavy = group.at(-1);
  if (!heavy) return null;
  const light = group.length > 1 ? group[0] : null;
  return { kind: "pick", topic, loose: [light, heavy].some((item) => item !== null && item.link !== "same"), light, heavy };
}

/** 질문마다 이름과 원본 주소. */
export const questionLinks = (tray: Tray) =>
  tray.questions.map(({ slug, sourceUrl }) => ({
    slug,
    sourceUrl,
    label: HOME_TOPIC.questions.find((question) => question.slug === slug)?.label ?? slug,
  }));
export type QuestionLink = ReturnType<typeof questionLinks>[number];

/** 질문마다 답의 수와, 알 크기나 하루 알 수를 말한 답의 수. 답을 받은 질문만 있어요. */
export function countedQuestions(tray: Tray): CountedQuestion[] {
  const links = new Map(questionLinks(tray).map((link) => [link.slug, link]));
  return tray.questions
    .filter(({ answers }) => answers.length > 0)
    .map(({ slug, sourceUrl, answers }) => ({
      slug,
      sourceUrl,
      label: links.get(slug)?.label ?? slug,
      total: answers.length,
      size: answers.filter(({ size }) => size !== null).length,
      count: answers.filter(({ count }) => count !== null).length,
      // 크기를 말한 자리 다음에, 길이나 회수를 말한 자리가 따로 있으면 함께 보여요.
      quotes: answers.flatMap(({ modelName, size, length, record }) => [...new Set([size, length, record])].flatMap((text) => (text ? [{ model: modelName, text }] : []))),
    }));
}

/** 첫 화면에 적는 답의 통계. 제목은 길이를 적은 답이고, 그것을 세지 않은 예전 파일이면 크기를 말한 답이에요. 답이 없으면 null. */
export function answerFacts(tray: Tray) {
  const counts = answerCounts(tray);
  if (counts.answers === 0) return null;
  const { answers: copy } = TRAY_COPY;
  const items = pillItems(tray);
  const opening = openingOf(items, kindCounts(items));
  const rows = (["count", "size", "length", "record"] as const).flatMap((kind) => {
    const count = counts[kind];
    return count === null ? [] : [{ kind, label: copy.rows[kind], value: copy.value(count) }];
  });
  return {
    title: counts.length === null ? TRAY_COPY.counted.title(counts.size ?? 0, counts.answers) : copy.length(counts.answers, counts.length),
    body: copy.body(
      tray.questions.filter(({ answers }) => answers.length > 0).length,
      new Set(tray.questions.flatMap(({ answers }) => answers.map(({ modelName }) => modelName))).size,
    ),
    rows,
    pair: opening?.kind === "pair" ? copy.pair(amountName(opening.pair.amount), opening.pair.ratio, opening.light, opening.heavy) : null,
  };
}

/** 주소에 담긴 알에 이번 쟁반에서 찾은 이름을 붙여요. 쟁반에서 빠졌으면 이름 없이 그려요. */
export function sentPills(pills: readonly DrawnPill[], tray: Tray | null, shelf: Shelf | null = null): SentPill[] {
  const known = new Map((tray ? pillItems(tray, shelf) : []).map((item) => [item.reportNo, item]));
  return pills.map((pill) => {
    const item = known.get(pill.reportNo);
    if (item) {
      const { reportNo, mg, perDay, form, color, tone, clear, cap, name, company, unit, records } = item;
      return { reportNo, mg, perDay, form, color, tone, clear, cap, name, company, unit, records };
    }
    return { ...pill, name: null, company: null, unit: "알", records: "unsearched" };
  });
}
