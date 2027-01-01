import type {
  CheckedSource,
  ExternalEvidence,
  HomeTopic,
  NonEmpty,
  Shelf,
  ShelfEntry,
  ShelfMaker,
  ShelfPenalty,
  ShelfProduct,
  ShelfRecall,
  SourceUrlBuilder,
  WeekStart,
} from "@/lib/contracts";
import type {
  DispositionRecord,
  FoodSafetyRecord,
  ProductReportRecord,
  RecallRecord,
} from "@/lib/external/foodsafety/records";
import { amountsOf } from "./amounts";
import { CONFIRMED, type Confirmations } from "./confirmed";
import { CORRECTIONS, type Corrections } from "./corrections";
import { CHECKED_FILINGS, checkedNumbers, type CheckedFilings } from "./filings";
import { linkRecords, matchNames, type MatchedCompany, type NameMatch } from "./index";
import { nameKey } from "./names";

/**
 * 선반 만들기. 순위에 나온 이름마다 신고한 회사와 회수, 행정처분 기록을 이어요.
 * 저장본을 읽고 쓰는 일은 2번 묶음이 하고, 여기는 받은 값으로 계산만 해요.
 */

/** 순위 응답에서 쓰는 칸. */
export interface RankingInput {
  weekStart: WeekStart;
  fetchedAt: string;
  category: { key: string; name: string };
  rows: ReadonlyArray<{ id: string; slug: string; name: string; rank: number; previousRank: number | null }>;
}

/** 외부 자료 한 가지. `complete`가 false면 끝까지 받았는지 확인하지 못한 자료예요. */
export interface RecordInput<R extends FoodSafetyRecord> {
  records: readonly R[];
  checked: CheckedSource;
  complete: boolean;
}

export interface ShelfInput {
  topic: HomeTopic;
  ranking: RankingInput;
  reports: RecordInput<ProductReportRecord>;
  recalls: RecordInput<RecallRecord> | null;
  penalties: RecordInput<DispositionRecord> | null;
  sourceUrl: SourceUrlBuilder;
  builtAt: string;
  inputs: string;
  /** 근거를 보고 고친 것. 넘기지 않으면 `corrections.ts`의 것을 써요. */
  corrections?: Corrections;
  /** 신고 자료를 보고 확인한 목록. 넘기지 않으면 `confirmed.ts`의 것을 써요. */
  confirmations?: Confirmations;
  /** 신고 하나씩 확인한 목록. 넘기지 않으면 `filings.ts`의 것을 써요. */
  checked?: CheckedFilings;
}

/** 회사마다 담는 제품 수. 나머지는 수만 적어요. */
export const PRODUCTS_PER_MAKER = 5;

const evidence = ({ source, recordId, asOf, url }: FoodSafetyRecord): ExternalEvidence => ({ source, recordId, asOf, url });

/** 최근 것부터. 같은 날이면 기록 번호가 큰 것부터라 만들 때마다 순서가 같아요. */
function newestFirst<R extends FoodSafetyRecord>(records: readonly R[]): R[] {
  return [...records].sort((a, b) => b.asOf.localeCompare(a.asOf) || b.recordId.localeCompare(a.recordId));
}

/** 섭취방법과 기준규격은 옮기는 칸을 늘리기 전에 받은 기록에는 없어요. */
function toProduct(report: ProductReportRecord): ShelfProduct {
  const { productName, primaryFunction, functionalIngredients, intakeCaution, intakeMethod, standards } = report.details;
  return {
    name: productName,
    functions: primaryFunction,
    ingredients: functionalIngredients,
    caution: intakeCaution,
    intake: intakeMethod ?? null,
    amounts: standards ? amountsOf(standards) : null,
    standards: standards || null,
    evidence: evidence(report),
  };
}

const toRecall = (recall: RecallRecord, about: ShelfRecall["about"]): ShelfRecall => ({
  about,
  reportNo: recall.details.reportNo,
  productName: recall.details.productName,
  reason: recall.details.reason,
  grade: recall.details.grade,
  evidence: evidence(recall),
});

const toPenalty = (penalty: DispositionRecord): ShelfPenalty => ({
  type: penalty.details.dispositionType,
  violation: penalty.details.violation,
  agency: penalty.details.agency,
  publicUntil: penalty.details.publicUntil,
  evidence: evidence(penalty),
});

/** 확인하지 않은 회사의 기록. 있는지 없는지도 말하지 않아요. */
const NOT_ATTACHED = { found: [], complete: false } as const;

/** 이 이름의 제품으로 확인해 둔 신고가 이 회사의 것이면, 회사도 맞는 곳으로 봐요. */
function confirmedByFiling(name: string, { named }: MatchedCompany, checked: CheckedFilings) {
  const numbers = checkedNumbers(name, checked);
  const filed = named.find(({ details }) => numbers.includes(details.reportNo));
  return filed && { by: "ai" as const, product: filed.details.productName, checkedOn: checked[filed.details.reportNo].checkedOn };
}

function toMaker(entity: { id: string; name: string }, company: MatchedCompany, keys: NameMatch["keys"], input: ShelfInput): ShelfMaker {
  const { recalls, penalties, confirmations = CONFIRMED, checked = CHECKED_FILINGS } = input;
  const [first, ...rest] = company.products;
  const products: NonEmpty<ShelfProduct> = [toProduct(first), ...rest.slice(0, PRODUCTS_PER_MAKER - 1).map(toProduct)];
  const id = company.licenseNo ?? `name:${nameKey(company.name)}`;
  const base = { id, name: company.name, by: company.by, productCount: company.products.length, products };
  const confirmation = confirmations[entity.id]?.makers[id] ?? confirmedByFiling(entity.name, company, checked);
  // 근거로 본 신고가 지금 자료에 없으면(신고가 취소되거나 이름이 바뀌면) 확인하지 않은 것으로 돌아가요.
  const isFiled = confirmation && company.named.some(({ details }) => nameKey(details.productName) === nameKey(confirmation.product));
  if (!isFiled) return { ...base, confirmed: null, recalls: NOT_ATTACHED, penalties: NOT_ATTACHED };

  const linked = linkRecords(company, keys, recalls?.records ?? [], penalties?.records ?? []);
  const about = new Map(linked.recalls.map((recall) => [recall.record, recall.about]));
  const { by, product, checkedOn } = confirmation;
  return {
    ...base,
    confirmed: { by, product, checkedOn },
    recalls: {
      found: newestFirst([...about.keys()]).map((record) => toRecall(record, about.get(record) ?? "unsure")),
      complete: linked.searched && (recalls?.complete ?? false),
    },
    penalties: {
      found: newestFirst(linked.penalties).map(toPenalty),
      complete: linked.searched && (penalties?.complete ?? false),
    },
  };
}

export function buildShelf(input: ShelfInput): Shelf {
  const { topic, ranking, reports, recalls, penalties, sourceUrl, corrections = CORRECTIONS, checked = CHECKED_FILINGS } = input;
  const marks = new Set(topic.marks.map(nameKey));
  const isMark = (name: string) => marks.has(nameKey(name));
  const matches = matchNames(
    ranking.rows
      .filter((row) => !isMark(row.name))
      .map(({ id, name }) => ({ id, name, aliases: corrections[id]?.aliases, blocked: corrections[id]?.blocked, filings: checkedNumbers(name, checked) })),
    reports.records,
    topic.words ? { topic: topic.words } : {},
  );
  const entries: ShelfEntry[] = ranking.rows.map(({ id, slug, name, rank, previousRank }) => {
    const match = matches.get(id);
    const makers = (match?.companies ?? []).map((company) => toMaker({ id, name }, company, match?.keys ?? [], input));
    // 신고 자료를 끝까지 받았는지 모르면, 못 찾은 것을 없다고 하지 않아요.
    const missed = match && makers.length === 0 && !reports.complete ? "incomplete" : null;
    return {
      id,
      slug,
      name,
      rank,
      previousRank,
      sourceUrl: sourceUrl("entity", slug),
      kind: isMark(name) ? "mark" : "name",
      makers,
      unsure: match?.unsure ?? missed,
    };
  });
  return {
    version: 1,
    builtAt: input.builtAt,
    inputs: input.inputs,
    weekStart: ranking.weekStart,
    fetchedAt: ranking.fetchedAt,
    category: { ...ranking.category, sourceUrl: sourceUrl("category", ranking.category.key) },
    topicName: topic.name,
    checked: {
      reports: reports.checked,
      recalls: recalls && recalls.checked,
      penalties: penalties && penalties.checked,
    },
    entries: entries.sort((a, b) => a.rank - b.rank),
  };
}
