import type { UnsureReason } from "@/lib/contracts";
import type { DispositionRecord, ProductReportRecord, RecallRecord } from "@/lib/external/foodsafety/records";
import { baseName, distinctiveKey, isGenericName, mentionsName, nameAt, nameKey, nameWords, recordNumber, splitCompany } from "./names";

/**
 * AI 답변에 나온 이름을 식품안전나라 기록과 이어요. 핵심 화면(9번)이 써요.
 *
 * 1. 이름 → 품목제조 신고(I0030). 둘 중 하나면 이어요. 이름 뒤에는 원료, 제형, 꾸미는 말만 올 수 있어요.
 *    - 품목명이 그 이름으로 시작하거나, 맨 앞의 회사 이름 바로 뒤에 그 이름이 나와요.
 *    - 이름의 앞이 업소명이고, 바로 그 업소가 신고한 품목명이 나머지 이름으로 시작해요.
 *    품목명에 브랜드가 없고 흔한 말뿐인 제품을 다른 회사가 신고했으면, 같은 제품인지 가릴 수 없다고 해요.
 *    업소명이 그 이름과 같은 것만으로는 잇지 않아요. 그 업소가 이 이름을 붙인 제품도 신고했을 때만
 *    같은 곳으로 봐요. 상호가 같은 남의 회사가 흔해서예요.
 * 2. 신고 → 신고한 회사: 신고에 적힌 업소와 인허가번호예요. 파는 회사나 실제로 만든 곳과 다를 수 있어요.
 * 3. 회사와 제품 → 회수(I0490), 행정처분(I0470): **번호가 같을 때만** 이어요. 이름이 비슷한
 *    것만으로는 잇지 않아요. 같은 이름의 다른 회사에 기록이 붙는 일을 막으려는 거예요.
 *
 * 찾은 것이 없는 이름은, 정말 없는지와 가릴 수 없어서 잇지 않았는지를 나눠 돌려줘요.
 */

/** AI 답변에 나온 이름 하나. */
export interface MatchTarget {
  id: string;
  name: string;
  /** 근거를 보고 확인한, 같은 것을 가리키는 다른 이름. */
  aliases?: readonly string[];
  /** 잇지 않기로 한 회사의 인허가번호. `"all"`이면 아무 데도 잇지 않아요. */
  blocked?: readonly string[] | "all";
  /** 이 이름의 제품으로 확인한 신고번호. 품목명이 흔한 말뿐이라 규칙으로 가릴 수 없어도 이어요. */
  filings?: readonly string[];
}

/** 이름에 이어진 회사 하나. */
export interface MatchedCompany {
  /** 인허가번호. 신고에 없거나 자리만 채운 값이면 null이고, 그러면 회사의 기록을 찾을 수 없어요. */
  licenseNo: string | null;
  name: string;
  /** 제품 이름이 맞아서 이은 회사예요. 그 가운데 회사 이름까지 같은 곳이 하나면 `company`예요. */
  by: "company" | "product";
  /** 화면에 적을 신고. `company`면 그 회사가 신고한 제품 모두, `product`면 이 이름의 제품이에요. */
  products: readonly ProductReportRecord[];
  /** 그 가운데 품목명으로 이 이름의 제품인 것을 확인한 신고. 비어 있지 않아요. */
  named: readonly ProductReportRecord[];
}

export interface NameMatch {
  id: string;
  /** 이름이 같은 회사, 그다음은 신고한 제품이 많은 회사 순서예요. */
  companies: readonly MatchedCompany[];
  /** 잇지 못한 까닭. 이었거나, 찾아봤는데 비슷한 것도 없으면 null이에요. */
  unsure: UnsureReason | null;
  /** 회수 기록의 제품 이름에 이 이름이 있는지 볼 때 쓰는 꼴. */
  keys: readonly string[];
}

export interface MatchOptions {
  /**
   * 제품 종류의 다른 이름들(예: 비타민D, 비타민디). 품목명이나 기능성 원재료에 하나라도 있는
   * 신고만 봐요.
   */
  topic?: readonly string[];
}

/** 이만큼 넘게 이어지면, 이름이 아니라 흔한 말일 수 있어서 잇지 않아요. */
export const MAX_COMPANIES = 12;

/** 이만큼의 회사가 기능성 원재료에 적은 말은 브랜드가 아니라 원료 이름으로 봐요. 짧은 말은 우연히 들어 있을 수 있어 보지 않아요. */
const INGREDIENT_COMPANIES = 3;
const INGREDIENT_MIN_LENGTH = 3;

/** 제품 이름 앞에서 회사 이름을 찾을 때 보는 낱말 수. */
const COMPANY_WORDS = 4;

function isAbout(report: ProductReportRecord, topic: readonly string[]): boolean {
  const text = nameKey(`${report.details.productName} ${report.details.functionalIngredients ?? ""}`);
  return topic.some((word) => text.includes(nameKey(word)));
}

/** 같은 회사인지 견주는 값. 신고에 쓸 수 있는 인허가번호가 없으면 업소명으로 견줘요. */
const companyId = ({ licenseNo, businessName }: ProductReportRecord["details"]) =>
  recordNumber(licenseNo) ?? `name:${nameKey(businessName ?? "")}`;

interface Company {
  id: string;
  licenseNo: string | null;
  name: string;
  products: ProductReportRecord[];
}

/** 신고를 회사마다 묶어요. 제품이 많은 회사가 앞에 와요. */
function groupByCompany(reports: readonly ProductReportRecord[]): Company[] {
  const groups = new Map<string, Company>();
  for (const report of reports) {
    const { licenseNo, businessName } = report.details;
    if (businessName === null) continue;
    const id = companyId(report.details);
    const group = groups.get(id);
    if (group) group.products.push(report);
    else groups.set(id, { id, licenseNo: recordNumber(licenseNo), name: businessName, products: [report] });
  }
  for (const group of groups.values()) {
    // 같은 인허가번호로 상호를 바꾼 회사는 가장 최근 신고의 이름을 써요.
    group.products.sort((a, b) => b.details.permittedOn.localeCompare(a.details.permittedOn));
    group.name = group.products[0].details.businessName ?? group.name;
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.products.length - a.products.length ||
      b.products[0].details.permittedOn.localeCompare(a.products[0].details.permittedOn) ||
      a.name.localeCompare(b.name, "ko"),
  );
}

/** 이름이 신고 자료에서 원료로 쓰이는 말인지 보는 함수. 낱말 목록에 빠진 원료를 걸러요. */
function ingredientCheck(companies: readonly Company[]): (name: string) => boolean {
  const perCompany = companies.map(({ products }) => products.map(({ details }) => nameKey(details.functionalIngredients ?? "")));
  return (name) => {
    const key = nameKey(name);
    if (key.length < INGREDIENT_MIN_LENGTH) return false;
    return perCompany.filter((texts) => texts.some((text) => text.includes(key))).length >= INGREDIENT_COMPANIES;
  };
}

/** 품목명에서 찾는 꼴 하나. */
interface Pattern {
  key: string;
  /** 있으면 그 이름의 업소가 신고한 것만 봐요. */
  company?: string;
  /** 흔한 말만 남은 이름. 품목명 전체가 이것과 똑같을 때만 이어요. */
  entire?: boolean;
}

/** 품목명이 그 이름의 것인지. `doubt`는 이름은 나오지만 같은 것인지 가릴 수 없는 거예요. */
type Verdict = "linked" | "doubt" | null;

/** 이름 여러 개를 한꺼번에 이어요. 회사 이름과 브랜드가 함께 적힌 제품은 두 이름 모두의 것이에요. */
export function matchNames(
  targets: readonly MatchTarget[],
  allReports: readonly ProductReportRecord[],
  { topic }: MatchOptions = {},
): Map<string, NameMatch> {
  const reports = topic ? allReports.filter((report) => isAbout(report, topic)) : allReports;
  // 회사마다 지금 쓰는 이름(가장 최근 신고의 업소명).
  const companies = groupByCompany(reports);
  const currentName = new Map(companies.map(({ id, name }) => [id, nameKey(name)]));
  const companyNames = new Set(companies.filter(({ name }) => !isGenericName(name)).map(({ name }) => nameKey(name)));
  const isIngredient = ingredientCheck(companies);

  const prepared = targets.map((target) => {
    const names = [baseName(target.name), ...(target.aliases ?? [])];
    const patterns: Pattern[] = [];
    const keys = new Set<string>();
    for (const name of names) {
      if (isGenericName(name) || isIngredient(name)) continue;
      patterns.push({ key: nameKey(name) });
      keys.add(distinctiveKey(name));
      const split = splitCompany(name, (key) => companyNames.has(key));
      if (!split) continue;
      const entire = isGenericName(split.product);
      patterns.push({ key: nameKey(split.product), company: split.company, entire });
      if (!entire) keys.add(distinctiveKey(split.product));
    }
    const filings = new Set((target.filings ?? []).map(recordNumber));
    return { target, patterns, filings, keys: [...keys], linked: [] as ProductReportRecord[], doubt: false };
  });

  /** 그 자리에서 더 긴 회사 이름이 시작되는지. `가나다`를 찾는데 글이 `가나다 건강`(회사)이면 그래요. */
  const isLongerCompany = (words: readonly string[], start: number, key: string) => {
    let joined = "";
    for (const word of words.slice(start, start + COMPANY_WORDS)) {
      joined += word;
      if (joined.length > key.length && companyNames.has(joined)) return true;
    }
    return false;
  };

  const judge = (words: readonly string[], afterCompany: number, filedBy: string | undefined, { key, entire }: Pattern): Verdict => {
    for (const start of new Set([0, afterCompany])) {
      if (entire) {
        if (words.slice(start).join("") === key) return "linked";
        continue;
      }
      const span = nameAt(words, start, key);
      if (!span || span.kind === "part" || isLongerCompany(words, start, key)) continue;
      // 자기 회사 이름을 앞에 적은 제품은 뒤에 어떤 이름이 와도 그 회사의 것이에요.
      if (span.kind === "clear" || (start === 0 && filedBy === key)) return "linked";
    }
    return !entire && mentionsName(words, key) ? "doubt" : null;
  };

  for (const report of reports) {
    const words = nameWords(report.details.productName);
    const filedBy = currentName.get(companyId(report.details));
    let afterCompany = 0;
    for (let count = Math.min(words.length - 1, COMPANY_WORDS); count > 0 && afterCompany === 0; count -= 1) {
      if (companyNames.has(words.slice(0, count).join(""))) afterCompany = count;
    }
    for (const item of prepared) {
      const verdicts = item.patterns
        .filter(({ company }) => company === undefined || company === filedBy)
        .map((pattern) => judge(words, afterCompany, filedBy, pattern));
      if (verdicts.includes("linked") || item.filings.has(recordNumber(report.details.reportNo) ?? "")) item.linked.push(report);
      else if (verdicts.includes("doubt") || item.patterns.some(({ entire, key }) => entire && key === words.join(""))) item.doubt = true;
    }
  }

  return new Map(
    prepared.map(({ target, patterns, keys, linked, doubt }) => {
      const { id, blocked = [] } = target;
      const fullNames = patterns.filter(({ company }) => company === undefined).map(({ key }) => key);
      if (blocked === "all") return [id, { id, companies: [], unsure: "blocked", keys }];

      const allowed = (company: Company) => company.licenseNo === null || !blocked.some((no) => recordNumber(no) === company.licenseNo);
      const everySameName = companies.filter((company) => fullNames.includes(nameKey(company.name)));
      const everyProduct = groupByCompany(linked);
      const sameName = everySameName.filter(allowed);
      const byProduct = everyProduct.filter(allowed);
      const isSame = (company: Company) => sameName.length === 1 && company.id === sameName[0].id;
      const found: MatchedCompany[] = [
        ...byProduct.filter(isSame).map(({ products }) => ({ ...sameName[0], by: "company" as const, named: products })),
        ...byProduct.filter((company) => !isSame(company)).map((company) => ({ ...company, by: "product" as const, named: company.products })),
      ];
      const reason = (): UnsureReason | null => {
        if (found.length > MAX_COMPANIES) return "many";
        if (found.length > 0) return null;
        if (patterns.length === 0) return "generic";
        if (sameName.length > 0) return "same-name";
        if (everySameName.length + everyProduct.length > 0) return "blocked";
        return doubt ? "similar" : null;
      };
      const unsure = reason();
      return [id, { id, companies: unsure ? [] : found, unsure, keys }];
    }),
  );
}

/**
 * 회수된 것이 이 이름의 제품인지. `unsure`는 제품이나 회사 이름에 이 이름이 나오지만 신고 번호로 확인하지 못한
 * 거예요. 이름이 브랜드 이름으로 시작하는 회사는 제품을 브랜드 이름 없이 신고하기도 해요. 회사 이름이 순위의 이름과
 * 똑같으면(`by: "company"`) 화면이 따로 말해서, 여기서는 그대로 `other`예요.
 */
export type RecallAbout = "name" | "other" | "unsure";

/** 이은 기록. null은 찾아보지 못했다는 뜻이고, 빈 목록은 찾아봤는데 없다는 뜻이에요. */
export interface LinkedRecords {
  recalls: ReadonlyArray<{ record: RecallRecord; about: RecallAbout }>;
  penalties: readonly DispositionRecord[];
  /** 회사의 번호로 찾아봤는지. 번호가 없으면 false이고, 못 찾은 기록이 있을 수 있어요. */
  searched: boolean;
}

/** 회사의 기록을 번호로 찾아요. `keys`는 `matchNames`가 돌려준 이름의 꼴이에요. */
export function linkRecords(
  { licenseNo, name, by, named }: MatchedCompany,
  keys: readonly string[],
  recalls: readonly RecallRecord[],
  dispositions: readonly DispositionRecord[],
): LinkedRecords {
  const reportNos = new Set(named.map((report) => recordNumber(report.details.reportNo)));
  const productNames = new Set(named.map((report) => nameKey(report.details.productName)));
  const ownBrand = by === "product" && keys.some((key) => nameKey(name).startsWith(key));
  const sameCompany = (no: string | null) => licenseNo !== null && recordNumber(no) === licenseNo;
  const about = ({ details }: RecallRecord): RecallAbout => {
    const reportNo = recordNumber(details.reportNo);
    if (reportNo !== null && reportNos.has(reportNo)) return "name";
    // 회수 기록에 신고번호가 비어 있으면, 같은 회사이고 제품 이름이 똑같을 때만 이 이름의 기록으로 봐요.
    if (productNames.has(nameKey(details.productName))) return reportNo === null ? "name" : "unsure";
    const words = nameWords(details.productName);
    return ownBrand || keys.some((key) => mentionsName(words, key)) ? "unsure" : "other";
  };
  return {
    recalls: recalls
      .filter(({ details }) => {
        const reportNo = recordNumber(details.reportNo);
        return sameCompany(details.licenseNo) || (reportNo !== null && reportNos.has(reportNo));
      })
      .map((record) => ({ record, about: about(record) })),
    penalties: dispositions.filter(({ details }) => sameCompany(details.licenseNo)),
    searched: licenseNo !== null,
  };
}
