import { BOTTLE_COPY, companyLabelName } from "@/lib/copy";

/** 회사가 받은 기록의 수. */
export interface CompanyCount {
  count: number;
  /** 그런 기록이 있는 회사의 수. 이어진 회사가 여럿이면 몇 곳의 기록인지 함께 적어요. */
  places: number;
  /** 그런 기록이 있는 회사가 한 곳뿐이면 그 이름. 앞에 적힌 회사의 기록으로 읽히지 않게 이름을 적어요. */
  only?: string;
}

/** 통에 적는 기록. 찾아보고 없는 것과 확인하지 못한 것은 다른 말로 적어요. */
export interface BottleRecords {
  /** 이 이름의 제품인 것을 번호로 확인한 회수. */
  nameRecalls: number;
  /** 회사가 받은 나머지 회수. 이 이름의 제품인지 가릴 수 없는 것도 들어가요. */
  companyRecalls: CompanyCount;
  /** 회사가 받은 나머지 회수가 모두 이 이름과 다른 제품의 것인지. 가릴 수 없는 것이 섞였으면 false예요. */
  otherProducts: boolean;
  /** 회사가 받은 행정처분. */
  penalties: CompanyCount;
  /** 맞는 회사인지 확인한 곳의 수. 기록은 이곳들에서만 찾아봐요. */
  confirmed: number;
  /** 확인한 회사 모두의 회수와 처분을 끝까지 찾아봤는지. 아니면 비어 있어도 "없음"이 아니에요. */
  recallsChecked: boolean;
  penaltiesChecked: boolean;
}

export interface BottleCompany {
  id: string;
  name: string;
  /** 같은 이름의 제품을 신고한 다른 회사의 수. 없으면 0. */
  others?: number;
}

export interface BottleItem {
  /** 목록 안에서 겹치지 않는 값. 통의 모양과 색도 이 값으로 정해요. 보통 GenRank 개체 ID. */
  id: string;
  name: string;
  /** 이 이름의 기록 화면 주소. */
  href: string;
  /** 신고한 회사. 찾지 못했거나 가릴 수 없으면 null. */
  company: BottleCompany | null;
  /** 비슷한 이름은 있지만 회사를 가릴 수 없으면 true. */
  unsure?: boolean;
  /** 이 이름의 알을 대 보는 화면. 알을 찾지 못했으면 비워 둬요. */
  pillHref?: string;
  records: BottleRecords;
}

/** 함께 도는 통의 묶음. 회사를 찾지 못한 통은 서로 묶지 않고 혼자 돌아요. */
export function familyOf(item: BottleItem): string {
  return item.company ? `company:${item.company.id}` : `item:${item.id}`;
}

/** 이어진 회사의 수. */
const companies = ({ company }: Pick<BottleItem, "company">) => (company ? (company.others ?? 0) + 1 : 0);

/**
 * 기록 한 줄. 누구의 기록인지 나눠 적고, 회사가 여럿이면 몇 곳의 기록인지 적어요. 작은 통에는 바로
 * 위에 "회사 2곳"이 있고 자리도 좁아서 짧게 적어요(`small`). 작은 통에 "회수 1건"이라고만 있으면 이
 * 이름의 회수예요. 몇 곳만 확인했으면 기록이 있든 없든 몇 곳을 확인했는지 함께 적어요. 기록이 있는 회사가
 * 한 곳이면 그 이름을 적어요.
 */
export function recordSummary(item: Pick<BottleItem, "company" | "records">, small = false): string {
  const { nameRecalls, companyRecalls, penalties, recallsChecked, penaltiesChecked, confirmed, otherProducts } = item.records;
  const { summary } = BOTTLE_COPY;
  const total = companies(item);
  const ofCompany = (kind: "recalls" | "penalties", { count, places, only }: CompanyCount) => {
    const record = summary[kind](count);
    if (total < 2) return summary.ofCompany(record);
    if (!small) {
      // 회사 이름이 여럿이면 "회사 회수"라고 적을 수 없어서, 순위에 오른 이름의 회수로 읽히지 않게 다른 제품이라고 적어요.
      const whose = kind === "recalls" && otherProducts ? summary.ofOther(record) : record;
      const found = only ? summary.atCompany(only, whose) : summary.atPlaces(places, whose);
      return confirmed < total ? summary.partly(BOTTLE_COPY.rows.partly(total, confirmed), found) : summary.amongPlaces(total, found);
    }
    return places < 10 ? summary.ofPlaces(places, record) : summary.manyPlaces[kind];
  };
  if (nameRecalls > 0) return small ? summary.recalls(nameRecalls) : summary.ofName(summary.recalls(nameRecalls));
  if (companyRecalls.count > 0) return ofCompany("recalls", companyRecalls);
  if (penalties.count > 0) return ofCompany("penalties", penalties);
  if (total === 0) return BOTTLE_COPY.notSearched;
  if (confirmed === 0) return small ? BOTTLE_COPY.waitingShort : BOTTLE_COPY.waiting;
  const result = recallsChecked && penaltiesChecked ? BOTTLE_COPY.none : BOTTLE_COPY.unknown;
  if (confirmed >= total) return result;
  return small ? summary.placesSearched(confirmed) : summary.partly(BOTTLE_COPY.rows.partly(total, confirmed), result);
}

/** 큰 통 뒷면의 이름과 값 줄. 첫 줄은 회사 확인이나 찾아본 곳의 수이고, 회사를 찾지 못했으면 없어요. */
export function recordRows(item: BottleItem): ReadonlyArray<readonly [string, string]> {
  const { nameRecalls, companyRecalls, penalties, recallsChecked, penaltiesChecked, confirmed } = item.records;
  const { rows, summary } = BOTTLE_COPY;
  const total = companies(item);
  const value = ({ count, places }: CompanyCount, checked: boolean) => {
    if (count > 0) return total < 2 ? rows.company(count) : summary.ofPlaces(places, rows.count(count));
    if (total > 0 && confirmed === 0) return rows.notSearched;
    return checked ? BOTTLE_COPY.none : rows.unknown;
  };
  const check = confirmed === 0 ? rows.notYet : total < 2 ? rows.confirmed : rows.partly(total, confirmed);
  const checkLabel = total > 1 && confirmed > 0 ? rows.searched : rows.check;
  const checkRow: ReadonlyArray<readonly [string, string]> = total > 0 ? [[checkLabel, check]] : [];
  return [
    ...checkRow,
    [rows.recall, nameRecalls > 0 ? rows.thisProduct(nameRecalls) : value(companyRecalls, recallsChecked)],
    [rows.penalty, value(penalties, penaltiesChecked)],
  ];
}

export function companyText({ company, unsure }: BottleItem): string {
  if (!company) return unsure ? BOTTLE_COPY.unsureCompany : BOTTLE_COPY.noCompany;
  return company.others ? BOTTLE_COPY.withOthers(company.name, company.others) : company.name;
}

/** 작은 통 뒷면에 적는 회사. 여럿이면 몇 곳인지만 적고, 이름은 통 밖의 글자와 브랜드 화면에 있어요. */
export function smallCompanyText(item: BottleItem): string {
  const { company } = item;
  return company?.others ? BOTTLE_COPY.companies(company.others + 1) : companyLabelName(companyText(item));
}
