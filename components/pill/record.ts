import { BOTTLE_COPY, TRAY_COPY } from "@/lib/copy";
import type { PillRecords } from "./types";

/**
 * 알 옆에 적는 회사의 기록 한 줄. 약통 화면과 같은 말을 써요. 누구의 기록인지 나눠 적어서, 같은 회사의 다른 제품이 회수된 것이
 * 이 알의 회수로 읽히지 않게 해요.
 */
export function pillRecordText(records: PillRecords): { text: string; found: boolean } {
  const { summary, none, unknown, waiting, beforeSearch } = BOTTLE_COPY;
  if (records === "waiting") return { text: waiting, found: false };
  if (records === "unsearched") return { text: beforeSearch, found: false };
  if (records === "unknown") return { text: unknown, found: false };
  const { own, company, otherProducts, penalties, recallsChecked, penaltiesChecked } = records;
  const ofCompany = otherProducts ? summary.ofOther : summary.ofCompany;
  const found = [
    ...(own > 0 ? [TRAY_COPY.list.ofPill(summary.recalls(own))] : []),
    ...(company > 0 ? [ofCompany(summary.recalls(company))] : []),
    ...(penalties > 0 ? [summary.ofCompany(summary.penalties(penalties))] : []),
  ];
  return found.length > 0 ? { text: found.join(", "), found: true } : { text: recallsChecked && penaltiesChecked ? none : unknown, found: false };
}

/**
 * 약국 카드에 적는 이 제품의 회수. 같은 회사의 다른 제품과 회사의 처분은 적지 않아요. 약국에서는 이 알의 일로 읽혀서예요. 이 제품의
 * 것인지 가릴 수 없는 회수가 있으면 null이에요. 카드에는 그 줄을 빼고, 없다고도 적지 않아요.
 */
export function ownRecallText(records: PillRecords): string | null {
  if (typeof records === "string") return pillRecordText(records).text;
  const { own, company, otherProducts, recallsChecked } = records;
  if (own > 0) return BOTTLE_COPY.summary.recalls(own);
  if (company > 0 && !otherProducts) return null;
  return recallsChecked ? BOTTLE_COPY.none : BOTTLE_COPY.unknown;
}

/** 이 제품의 회수를 찾아본 결과가 카드에 적히는지. 적히지 않는 카드에는 어디서 찾았는지도 적지 않아요. */
export const isRecallSearched = (records: PillRecords): boolean =>
  typeof records !== "string" && (records.own > 0 || (records.recallsChecked && (records.company === 0 || records.otherProducts)));
