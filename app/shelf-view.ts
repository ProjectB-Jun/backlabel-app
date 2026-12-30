import {
  companyText,
  recordKey,
  recordSummary,
  type BottleItem,
  type BottleRecords,
  type CompanyCount,
  type Lookup,
  type NameLink,
  type RankedItem,
  type WatchItem,
  type WatchRecord,
} from "@/components";
import { HOME_COPY, companyLabelName } from "@/lib/copy";
import type { CheckedSource, ExternalEvidence, NonEmpty, Shelf, ShelfEntry, ShelfMaker, ShelfRecall } from "@/lib/contracts";
import { pagePath } from "@/lib/seo/routes";

/** 선반 파일을 화면 부품이 받는 값으로 바꾸는 순수 함수. 첫 화면과 브랜드 화면이 함께 써요. */

/** 약통으로 보여 주는 이름의 수. 한 줄에 3개씩 세 줄이에요. */
export const BOTTLE_COUNT = 9;

export const brandHref = (entry: Pick<ShelfEntry, "slug">) => pagePath({ unit: "brand", key: entry.slug });

/** 회사 이름을 견주는 열쇠. "(주)"와 "㈜", 띄어쓰기처럼 적는 법만 다르면 같은 이름으로 봐요. */
export const nameKey = (name: string) => companyLabelName(name).replace(/\s+/g, "");
const sameName = (a: string, b: string) => nameKey(a) === nameKey(b);

/** 이어진 회사 가운데 이 이름을 쓰는 곳의 수. 둘 이상이면 이름만으로는 어느 곳인지 가릴 수 없어요. */
export const countNamed = (makers: readonly ShelfMaker[], name: string) => makers.filter((maker) => sameName(maker.name, name)).length;

/**
 * 기록마다 받은 회사(`owners`)를 넘기면, 건수와 몇 곳의 기록인지를 함께 세요. 한 곳뿐이면 그 이름도 돌려줘요.
 * 이어진 회사(`makers`) 가운데 이름이 같은 곳이 또 있으면 어느 곳인지 가릴 수 없어서 이름을 돌려주지 않아요.
 */
function tally(owners: readonly ShelfMaker[], makers: readonly ShelfMaker[]): CompanyCount {
  const places = new Map(owners.map(({ id, name }) => [id, name]));
  const [only] = places.values();
  const named = places.size === 1 && countNamed(makers, only) === 1;
  return { count: owners.length, places: places.size, ...(named ? { only } : {}) };
}

/** 맞는 회사인지 확인한 곳을 먼저. 그 안에서는 선반의 순서(이름이 같은 곳, 신고가 많은 곳)를 지켜요. */
export function confirmedFirst(makers: readonly ShelfMaker[]): ShelfMaker[] {
  return [...makers.filter((maker) => maker.confirmed), ...makers.filter((maker) => !maker.confirmed)];
}

/** 같은 `id`는 앞의 것 하나만 남겨요. */
export function onceEach<T>(items: readonly T[], idOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(idOf(item)) && seen.add(idOf(item)));
}

/**
 * 회수된 것이 순위의 이름과 다른 제품인지. 회사 이름이 그대로 순위에 오른 곳은 어느 제품을 가리키는지 알 수
 * 없어서, 품목명에 그 이름이 없어도 다른 제품이라고 하지 않아요.
 */
export const isOtherProduct = ({ by }: Pick<ShelfMaker, "by">, { about }: Pick<ShelfRecall, "about">) => about === "other" && by !== "company";

/** 한 회수가 신고번호와 인허가번호로 두 회사에 함께 이어질 수 있어요. 한 번만 세고, 이 이름의 제품인 쪽을 남겨요. */
export function recordCounts(makers: readonly ShelfMaker[]): BottleRecords {
  const confirmed = makers.filter((maker) => maker.confirmed);
  const found = makers.flatMap((maker) => maker.recalls.found.map((recall) => ({ maker, recall })));
  const own = found.filter(({ recall }) => recall.about === "name");
  const once = onceEach([...own, ...found], ({ recall }) => recall.evidence.recordId);
  const ofCompany = once.filter(({ recall }) => recall.about !== "name");
  const ownIds = new Set(own.map(({ recall }) => recall.evidence.recordId));
  // 두 회사에 함께 이어진 회수는 한쪽에서라도 가릴 수 없으면 다른 제품이라고 하지 않아요.
  const rest = found.filter(({ recall }) => !ownIds.has(recall.evidence.recordId));
  return {
    nameRecalls: once.length - ofCompany.length,
    companyRecalls: tally(ofCompany.map(({ maker }) => maker), makers),
    otherProducts: rest.length > 0 && rest.every(({ maker, recall }) => isOtherProduct(maker, recall)),
    penalties: tally(makers.flatMap((maker) => maker.penalties.found.map(() => maker)), makers),
    confirmed: confirmed.length,
    recallsChecked: confirmed.length > 0 && confirmed.every((maker) => maker.recalls.complete),
    penaltiesChecked: confirmed.length > 0 && confirmed.every((maker) => maker.penalties.complete),
  };
}

/** 지켜보기가 지난번 본 뒤로 새로 찾은 것을 가리는 기록. 두 회사에 함께 이어진 것은 한 번만 넣고, 이 이름의 제품인 쪽을 남겨요. */
export function watchRecords({ makers }: Pick<ShelfEntry, "makers">): WatchRecord[] {
  const all = makers.flatMap(({ id, name, recalls, penalties }): WatchRecord[] => {
    const at = { place: id, placeName: countNamed(makers, name) === 1 ? name : null };
    return [
      ...recalls.found.map(({ about, evidence }) => ({ key: recordKey("recall", evidence.recordId), kind: "recall" as const, own: about === "name", ...at })),
      ...penalties.found.map(({ evidence }) => ({ key: recordKey("penalty", evidence.recordId), kind: "penalty" as const, own: false, ...at })),
    ];
  });
  return onceEach([...all.filter(({ own }) => own), ...all], ({ key }) => key);
}

function lookup({ makers, unsure }: ShelfEntry): Lookup {
  if (makers.length === 0) return unsure ? "unsure" : "none";
  const { confirmed, recallsChecked, penaltiesChecked } = recordCounts(makers);
  if (confirmed === 0) return "waiting";
  return confirmed === makers.length && recallsChecked && penaltiesChecked ? "all" : "part";
}

/** 첫 화면에서 지켜보는 이름을 고를 때 쓰는 값. */
export const toWatch = (entry: ShelfEntry): WatchItem => ({
  slug: entry.slug,
  name: entry.name,
  href: brandHref(entry),
  rank: entry.rank,
  previousRank: entry.previousRank,
  records: watchRecords(entry),
  companies: entry.makers.length,
  lookup: lookup(entry),
});

/** 회사가 여럿이면 맨 앞의 한 곳만 이름을 적어요. */
export function toBottle(entry: ShelfEntry): BottleItem {
  const [first, ...others] = confirmedFirst(entry.makers);
  return {
    id: entry.id,
    name: entry.name,
    href: brandHref(entry),
    company: first ? { id: first.id, name: first.name, others: others.length } : null,
    unsure: entry.unsure !== null,
    records: recordCounts(entry.makers),
  };
}

/** 통과 기록 화면을 만드는 이름. 인증 표시처럼 브랜드가 아닌 것은 순위 목록에만 있어요. */
export const namedEntries = ({ entries }: Shelf) => entries.filter((entry) => entry.kind === "name");

export function toRanked(entry: ShelfEntry): RankedItem {
  const { id, rank, name, previousRank } = entry;
  if (entry.kind === "mark") return { id, rank, name, previousRank, meta: HOME_COPY.list.mark };
  const bottle = toBottle(entry);
  const item = { id, rank, name, previousRank, href: bottle.href };
  // 회사를 찾지 못했으면 기록도 찾아볼 수 없어서, 줄마다 되풀이하지 않아요.
  if (!bottle.company) return { ...item, meta: companyText(bottle) };
  // 찾은 기록이 있으면 훑어볼 때 놓치지 않게 따로 한 줄로 적어요.
  const { nameRecalls, companyRecalls, penalties } = bottle.records;
  if (nameRecalls + companyRecalls.count + penalties.count > 0) return { ...item, meta: companyText(bottle), record: recordSummary(bottle) };
  return { ...item, meta: `${companyText(bottle)}, ${recordSummary(bottle)}` };
}

/** 지난주와 순위가 달라진 이름. 많이 달라진 것부터, 오른 것과 내린 것을 가리지 않아요. */
export function movedEntries(entries: readonly ShelfEntry[], limit: number): Array<ShelfEntry & { previousRank: number }> {
  const moved = entries.filter(
    (entry): entry is ShelfEntry & { previousRank: number } => entry.previousRank !== null && entry.previousRank !== entry.rank,
  );
  const distance = (entry: ShelfEntry & { previousRank: number }) => Math.abs(entry.previousRank - entry.rank);
  return moved.sort((a, b) => distance(b) - distance(a) || a.rank - b.rank).slice(0, limit);
}

/** 신고한 회사가 하나라도 같은 다른 이름. 순위 순서예요. */
export function siblings(shelf: Shelf, entry: ShelfEntry): NameLink[] {
  const ids = new Set(entry.makers.map((maker) => maker.id));
  return shelf.entries
    .filter((other) => other.id !== entry.id && other.makers.some((maker) => ids.has(maker.id)))
    .map((other) => ({ id: other.id, name: other.name, href: brandHref(other) }));
}

/** 선반 아래 근거 줄에 이어 적을 외부 자료. */
export function checkedSources({ checked }: Shelf): ExternalEvidence[] {
  return [checked.reports, checked.recalls, checked.penalties]
    .filter((source): source is CheckedSource => source !== null)
    .map((source) => ({ ...source, recordId: "dataset" }));
}

export function nonEmpty<T>(items: readonly T[]): NonEmpty<T> | null {
  return items.length > 0 ? (items as NonEmpty<T>) : null;
}
