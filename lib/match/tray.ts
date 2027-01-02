import type {
  CheckedSource,
  HomeTopic,
  Shelf,
  SourceUrl,
  SourceUrlBuilder,
  Tray,
  TrayCoverage,
  TrayFiling,
  TrayName,
  TrayQuestion,
  WeekStart,
} from "@/lib/contracts";
import type { ProductReportRecord } from "@/lib/external/foodsafety/records";
import { kindOf, labelIsDaily, readPill, type PillKind } from "@/lib/pill";
import { amountsOf } from "./amounts";
import { CORRECTIONS, type Corrections } from "./corrections";
import { CHECKED_FILINGS, type CheckedFilings } from "./filings";
import { matchNames, type MatchTarget } from "./index";
import { mentionsIn, type Mentions } from "./mentions";
import { baseName, isGenericName, nameKey, nameWords, recordNumber } from "./names";
import type { RankingInput, RecordInput } from "./shelf";
import { PRODUCT_WORDS } from "./vocabulary";

/**
 * 쟁반 만들기. AI 답변에 나온 이름마다 신고를 찾아, 얼마나 맞는 이름인지와 함께 담아요.
 *
 * 이름이 똑같은 신고와 비슷한 신고를 섞지 않아요. 크기를 보여 주는 화면이라, 다른 제품의 알을 그리면 틀린 말이 돼요.
 */

/** 이름마다 담는 신고 수. */
export const FILINGS_PER_NAME = 6;

/** 질문의 답에서 쓰는 칸. */
export interface QuestionInput {
  weekStart: WeekStart;
  sourceUrl: SourceUrl;
  slug: string;
  text: string;
  models: ReadonlyArray<{ id: string; name: string }>;
  answers: ReadonlyArray<{ model: string; text: string; names: ReadonlyArray<{ id: string; slug: string; name: string }> }>;
}

export interface TrayInput {
  topic: HomeTopic;
  ranking: RankingInput;
  questions: readonly QuestionInput[];
  /** 답을 읽지 못한 질문의 수. */
  unreadQuestions?: number;
  reports: RecordInput<ProductReportRecord>;
  sourceUrl: SourceUrlBuilder;
  builtAt: string;
  inputs: string;
  corrections?: Corrections;
  checked?: CheckedFilings;
}

/** 이름에서 찾는 신고의 품목명. "가나다 오메가3 (듀얼 / 트리플)"이면 괄호 속 하위 제품도 하나씩 붙여 봐요. */
export function wantedNames(name: string): string[] {
  const base = baseName(name);
  const inside = /[([（]([^()[\]（）]+)[)\]）]/.exec(name)?.[1] ?? "";
  const variants = inside.includes("/") || inside.includes(",") ? inside.split(/[/,]/).map((part) => part.trim()) : [];
  return [base, ...variants.filter((part) => part !== "").map((part) => `${base} ${part}`)];
}

/** 원료나 제품군까지 적은 이름인지. "고려은단"은 브랜드만, "고려은단 비타민C"는 제품까지 적은 이름이에요. */
const namesProduct = (name: string) => nameWords(baseName(name)).some((word) => PRODUCT_WORDS.some((known) => word.includes(known)));

const toFiling = ({ details }: ProductReportRecord, link: TrayFiling["link"]): TrayFiling => ({
  reportNo: details.reportNo,
  name: details.productName,
  company: details.businessName,
  filedOn: details.permittedOn,
  link,
  intake: details.intakeMethod ?? null,
  standards: details.standards ?? null,
});

export const readFiling = ({ reportNo, intake, standards }: Pick<TrayFiling, "reportNo" | "intake" | "standards">) =>
  readPill({ intake, standards, amounts: standards ? amountsOf(standards) : null, dailyLabel: CHECKED_FILINGS[reportNo]?.dailyLabel });

type ReadPill = Extract<ReturnType<typeof readFiling>, { status: "ok" }>["pill"];

/** 화면에 그리는 알 하나: 어느 이름의 어느 신고에서 무엇을 읽었는지. */
export interface DrawnFiling {
  said: TrayName;
  filing: TrayFiling;
  pill: ReadPill;
  kind: PillKind;
}

/** AI가 브랜드만 말했거나 이름이 비슷하기만 한 신고는 이름마다 이만큼만 보여 줘요. */
const LOOSE_PER_NAME = 2;
const LINK_ORDER = { same: 0, similar: 1, brand: 2 } as const;

/**
 * 화면에 그릴 알. 이름이 잘 맞는 것부터예요. 한 신고가 여러 이름에 이어지면 이름이 가장 잘 맞는 쪽 하나만 남겨요.
 * 화면, 사이트맵, 공유 그림이 같은 목록을 봐요.
 */
export function drawnFilings(tray: Pick<Tray, "names">): DrawnFiling[] {
  const best = new Map<string, DrawnFiling>();
  for (const said of tray.names) {
    let loose = 0;
    for (const filing of said.filings) {
      const reading = readFiling(filing);
      if (reading.status !== "ok") continue;
      if (filing.link !== "same" && (loose += 1) > LOOSE_PER_NAME) continue;
      const known = best.get(filing.reportNo);
      if (known && LINK_ORDER[known.filing.link] <= LINK_ORDER[filing.link]) continue;
      best.set(filing.reportNo, { said, filing, pill: reading.pill, kind: kindOf(filing.name) });
    }
  }
  return [...best.values()].sort((a, b) => LINK_ORDER[a.filing.link] - LINK_ORDER[b.filing.link]);
}

/** 이름이 똑같은 것, 알을 그릴 수 있는 것, 최근 것 순서로 골라요. */
function pick(filings: readonly TrayFiling[]): TrayFiling[] {
  const readable = new Map(filings.map((filing) => [filing, readFiling(filing).status === "ok"]));
  const seen = new Set<string>();
  return [...filings]
    .sort(
      (a, b) =>
        Number(b.link === "same") - Number(a.link === "same") ||
        Number(readable.get(b)) - Number(readable.get(a)) ||
        b.filedOn.localeCompare(a.filedOn) ||
        b.reportNo.localeCompare(a.reportNo),
    )
    .filter(({ reportNo }) => !seen.has(reportNo) && seen.add(reportNo))
    .slice(0, FILINGS_PER_NAME);
}

interface Target {
  id: string;
  slug: string;
  name: string;
  rank: number | null;
}

/** 이름마다 신고를 찾아요. */
function filingsOf(targets: readonly Target[], reports: readonly ProductReportRecord[], topic: HomeTopic, corrections: Corrections, checked: CheckedFilings): Map<string, TrayFiling[]> {
  const matches = matchNames(
    targets.map(({ id, name }): MatchTarget => ({ id, name, aliases: corrections[id]?.aliases, blocked: corrections[id]?.blocked })),
    reports,
    topic.words ? { topic: topic.words } : {},
  );
  // 브랜드만 적은 이름과, 그 브랜드의 제품을 신고한 회사들. "가나다 식물성 오메가3"을 "식물성 오메가3"으로 신고한 곳이 "가나다"의
  // 제품을 신고해 온 회사일 때만 같은 이름으로 봐요.
  const brands = targets.flatMap(({ id, name }) => {
    const companies = matches.get(id)?.companies ?? [];
    if (companies.length === 0 || namesProduct(name)) return [];
    const licenses = new Set(companies.map(({ licenseNo }) => licenseNo).filter((no) => no !== null));
    let filed: ProductReportRecord[] | null = null;
    const reportsOf = () => (filed ??= reports.filter(({ details }) => licenses.has(recordNumber(details.licenseNo) ?? "")));
    return [{ key: nameKey(baseName(name)), licenses, reports: reportsOf }];
  });
  const byName = new Map<string, ProductReportRecord[]>();
  for (const report of reports) {
    const key = nameKey(report.details.productName);
    const same = byName.get(key);
    if (same) same.push(report);
    else byName.set(key, [report]);
  }

  return new Map(
    targets.map(({ id, name }) => {
      if (corrections[id]?.blocked === "all") return [id, []];
      const same: ProductReportRecord[] = [];
      const similar: ProductReportRecord[] = [];
      for (const wanted of wantedNames(name)) {
        const key = nameKey(wanted);
        if (!isGenericName(wanted)) same.push(...(byName.get(key) ?? []));
        for (const brand of brands) {
          if (!key.startsWith(brand.key) || key.length === brand.key.length) continue;
          const rest = key.slice(brand.key.length);
          const filed = (byName.get(rest) ?? []).filter(({ details }) => brand.licenses.has(recordNumber(details.licenseNo) ?? ""));
          // 나머지가 "식물성 오메가3"처럼 흔한 말뿐이면, 여러 브랜드를 만드는 회사가 다른 브랜드의 제품으로 신고한 것일 수 있어요.
          // 확인해 둔 신고만 같은 이름으로 보고, 나머지는 비슷한 이름으로 둬요.
          const sure = ({ details }: ProductReportRecord) => !isGenericName(rest) || nameKey(checked[details.reportNo]?.product ?? "") === key;
          same.push(...filed.filter(sure));
          similar.push(...filed.filter((report) => !sure(report)));
          // "가나다 식물성 오메가3"을 말했으면 "식물성 오메가3 미니"도 비슷한 이름으로 함께 보여 줘요.
          similar.push(...brand.reports().filter(({ details }) => nameKey(details.productName).startsWith(rest)));
        }
      }
      const named = (matches.get(id)?.companies ?? []).flatMap((company) => company.named);
      // 브랜드 이름만 빼고 신고하는 회사가 있어서, 제품까지 적은 이름은 "가나다 오메가3" 뒤에 말이 더 붙은 신고도 비슷한 것으로 봐요.
      const rest = namesProduct(name) ? "similar" : "brand";
      return [
        id,
        pick([
          ...same.map((report) => toFiling(report, "same")),
          ...similar.map((report) => toFiling(report, "similar")),
          ...named.map((report) => toFiling(report, rest)),
        ]),
      ];
    }),
  );
}

/** 저장해 둔 신고 전체에서 알을 몇 건이나 읽는지 세요. */
export function coverageOf(reports: readonly ProductReportRecord[]): TrayCoverage {
  const unread: Record<string, number> = {};
  let read = 0;
  let matched = 0;
  const label = { daily: 0, other: 0 };
  for (const { details } of reports) {
    const standards = details.standards ?? null;
    const reading = readFiling({ reportNo: details.reportNo, intake: details.intakeMethod ?? null, standards });
    if (reading.status === "ok") {
      read += 1;
      if (reading.pill.from === "both") matched += 1;
      const daily = labelIsDaily(reading.pill, standards ? amountsOf(standards) : null);
      if (daily !== null) label[daily ? "daily" : "other"] += 1;
    } else {
      unread[reading.reason] = (unread[reading.reason] ?? 0) + 1;
    }
  }
  return { total: reports.length, read, matched, label, unread };
}

function toQuestion({ slug, text, sourceUrl, weekStart, models, answers }: QuestionInput): TrayQuestion {
  const modelName = new Map(models.map(({ id, name }) => [id, name]));
  return {
    slug,
    text,
    sourceUrl,
    weekStart,
    answers: answers.map((answer) => ({
      model: answer.model,
      modelName: modelName.get(answer.model) ?? answer.model,
      names: answer.names.length,
      ...mentionsIn(answer.text),
    })),
  };
}

export type AnswerCounts = { answers: number } & Record<keyof Mentions, number | null>;

/** 답의 수와, 종류마다 그것을 말한 답의 수. 한 답이라도 세지 않은 종류(예전에 만든 파일)는 0이 아니라 null이에요. */
export function answerCounts({ questions }: Pick<Tray, "questions">): AnswerCounts {
  const answers = questions.flatMap((question) => question.answers);
  const count = (kind: keyof Mentions) => (answers.some((answer) => answer[kind] === undefined) ? null : answers.filter((answer) => answer[kind] !== null).length);
  return { answers: answers.length, size: count("size"), count: count("count"), length: count("length"), swallow: count("swallow"), record: count("record") };
}

export function buildTray(input: TrayInput): Tray {
  const { topic, ranking, questions, reports, sourceUrl, corrections = CORRECTIONS, checked = CHECKED_FILINGS } = input;
  const marks = new Set(topic.marks.map(nameKey));
  const targets = new Map<string, Target>();
  for (const { id, slug, name, rank } of ranking.rows) if (!marks.has(nameKey(name))) targets.set(id, { id, slug, name, rank });
  const said = new Map<string, Map<string, string[]>>();
  for (const question of questions) {
    const modelName = new Map(question.models.map(({ id, name }) => [id, name]));
    for (const answer of question.answers) {
      for (const { id, slug, name } of answer.names) {
        if (marks.has(nameKey(name))) continue;
        if (!targets.has(id)) targets.set(id, { id, slug, name, rank: null });
        const byQuestion = said.get(id) ?? new Map<string, string[]>();
        const models = byQuestion.get(question.slug) ?? [];
        const model = modelName.get(answer.model) ?? answer.model;
        if (!models.includes(model)) byQuestion.set(question.slug, [...models, model]);
        said.set(id, byQuestion);
      }
    }
  }
  const filings = filingsOf([...targets.values()], reports.records, topic, corrections, checked);
  const names: TrayName[] = [...targets.values()].map(({ id, slug, name, rank }) => ({
    id,
    slug,
    name,
    sourceUrl: sourceUrl("entity", slug),
    rank,
    said: [...(said.get(id) ?? [])].map(([question, models]) => ({ question, models })),
    filings: filings.get(id) ?? [],
  }));
  return {
    version: 1,
    builtAt: input.builtAt,
    inputs: input.inputs,
    weekStart: ranking.weekStart,
    fetchedAt: ranking.fetchedAt,
    category: { ...ranking.category, sourceUrl: sourceUrl("category", ranking.category.key) },
    reports: reports.checked,
    questions: questions.map(toQuestion),
    unreadQuestions: input.unreadQuestions ?? null,
    names,
    coverage: coverageOf(reports.records),
  };
}

/**
 * 쟁반 파일을 아직 만들지 않았을 때, 선반 파일에 담긴 신고만으로 만든 쟁반. 이름마다 최근 신고 몇 개뿐이라 빠진 이름이
 * 많고, 질문의 답은 없어요.
 */
export function trayFromShelf(shelf: Shelf, reports: CheckedSource = shelf.checked.reports): Tray {
  const names = shelf.entries
    .filter(({ kind }) => kind === "name")
    .map(({ id, slug, name, sourceUrl, rank, makers }): TrayName => {
      const wanted = new Set(wantedNames(name).map(nameKey));
      const rest = namesProduct(name) ? "similar" : "brand";
      const filings = makers.flatMap((maker) =>
        maker.products.map(
          (product): TrayFiling => ({
            reportNo: product.evidence.recordId,
            name: product.name,
            company: maker.name,
            filedOn: product.evidence.asOf,
            link: isSame(product.name, maker.name, wanted) ? "same" : rest,
            intake: product.intake,
            standards: product.standards,
          }),
        ),
      );
      return { id, slug, name, sourceUrl, rank, said: [], filings: pick(filings) };
    });
  const { builtAt, inputs, weekStart, fetchedAt, category } = shelf;
  return { version: 1, builtAt, inputs, weekStart, fetchedAt, category, reports, questions: [], unreadQuestions: null, names, coverage: null };
}

/** 신고한 회사의 이름을 앞에 붙이거나 뗀 이름까지 견줘요. */
function isSame(product: string, company: string, wanted: ReadonlySet<string>): boolean {
  const key = nameKey(product);
  return wanted.has(key) || wanted.has(`${nameKey(company)}${key}`);
}
