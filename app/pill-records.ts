import { onceEach } from "./shelf-view";
import type { PillRecords } from "@/components/pill/types";
import type { Shelf, ShelfMaker, ShelfRecall, TrayFiling } from "@/lib/contracts";
import { nameKey, recordNumber } from "@/lib/match/names";

type Filed = Pick<TrayFiling, "reportNo" | "name" | "company">;

/**
 * 이 신고를 한 회사인지. 신고번호는 업체의 인허가번호 11자리 뒤에 일련번호를 붙인 것이라, 앞자리가 같고 업소명도 같을 때만
 * 같은 회사로 봐요. 이름이 비슷한 것만으로는 잇지 않아요.
 */
const filedBy = ({ reportNo, company }: Filed) => ({ id, name }: ShelfMaker) =>
  /^\d{11}$/.test(id) && reportNo.startsWith(id) && company !== null && nameKey(company) === nameKey(name);

/** 이 이름의 회사 화면에 이 알을 신고한 회사가 나오는지. */
export const showsFiler = (filed: Filed, slug: string, shelf: Shelf | null): boolean =>
  shelf?.entries.some((entry) => entry.slug === slug && entry.makers.some(filedBy(filed))) ?? false;

/**
 * 회수된 것이 이 알의 제품인지. 신고번호로 견주고, 번호로 가릴 수 없으면 다른 제품이라고도 하지 않아요. `sameEntry`는 이 이름의 회사
 * 화면에 있는 회수예요. 그 화면이 이 이름의 제품이라고 적은 회수는, 번호가 달라도 여기서 다른 제품이라고 하지 않아요.
 */
function aboutPill({ about, reportNo, productName }: ShelfRecall, filed: Filed, sameEntry: boolean): "own" | "other" | "unsure" {
  // 번호가 없으면 품목명이 똑같아도 가리지 않아요. 맡겨 만드는 회사는 여러 브랜드의 제품을 같은 이름으로 신고할 수 있어요. 번호 칸이 없던
  // 때의 선반 파일도 여기로 와요.
  const no = recordNumber(reportNo ?? null);
  if (no === null) return "unsure";
  if (no === recordNumber(filed.reportNo)) return "own";
  return nameKey(productName) === nameKey(filed.name) || (sameEntry && about === "name") ? "unsure" : "other";
}

/**
 * 알을 신고한 회사의 회수와 행정처분. 선반에서 이미 찾아본 회사의 것만 옮겨요.
 *
 * 먼저 그 이름의 회사 화면에 있는 회사를 봐서, 알 옆의 글과 회사 화면이 다른 말을 하지 않게 해요. 거기에 없으면(순위에 없는
 * 이름이면) 다른 이름으로 찾아본 같은 회사의 기록을 써요. 회사는 신고에 적힌 곳이라 어느 이름으로 찾았든 같아요.
 */
export function pillRecords(filed: Filed, slug: string, shelf: Shelf | null): PillRecords {
  if (!shelf) return "unknown";
  const isFiler = filedBy(filed);
  const here = shelf.entries.filter((entry) => entry.slug === slug).flatMap(({ makers }) => makers).filter(isFiler);
  const makers = here.length > 0 ? here : shelf.entries.flatMap((entry) => entry.makers).filter(isFiler);
  const confirmed = makers.filter((maker) => maker.confirmed);
  if (confirmed.length === 0) return here.length > 0 ? "waiting" : "unsearched";
  const idOf = ({ evidence }: { evidence: { recordId: string } }) => evidence.recordId;
  const recalls = onceEach(confirmed.flatMap((maker) => maker.recalls.found), idOf).map((recall) => aboutPill(recall, filed, here.length > 0));
  const company = recalls.filter((about) => about !== "own");
  return {
    own: recalls.length - company.length,
    company: company.length,
    otherProducts: company.length > 0 && company.every((about) => about === "other"),
    penalties: onceEach(confirmed.flatMap((maker) => maker.penalties.found), idOf).length,
    recallsChecked: confirmed.every((maker) => maker.recalls.complete),
    penaltiesChecked: confirmed.every((maker) => maker.penalties.complete),
  };
}
