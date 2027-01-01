import { asWeekStart, type CheckedSource, type Shelf, type SourceUrl } from "@/lib/contracts";
import type { DispositionRecord, ProductReportRecord, RecallRecord } from "@/lib/external/foodsafety/records";
import { SERVICE_SPECS, sourceName, type FoodSafetyServiceId } from "@/lib/external/foodsafety/services";
import type { Confirmations } from "@/lib/match/confirmed";
import { buildShelf } from "@/lib/match/shelf";

/**
 * 화면 시험과 내 컴퓨터에서 쓰는 예시 자료. 브랜드, 회사, 제품, 기록, 번호는 모두 지어낸 것이에요.
 * 실제 회사 이름이나 기록을 넣지 않아요. 화면 맨 위에는 "예시 자료"라고 나와요.
 *
 * 여기 값을 바꾸면 `UPDATE_SAMPLE=1 npx playwright test sample-data`로 옆의 파일을 다시 만들어요.
 */

const COMPANIES = {
  bom: { name: "봄눈재팜", license: "20990000001" },
  seo: { name: "서릿골바이오", license: "20990000002" },
  neo: { name: "너울목헬스", license: "20990000003" },
  du: { name: "두메찬식품", license: "20990000004" },
  /** 신고 자료에 인허가번호가 없는 회사. 회수와 처분을 찾아볼 수 없어요. */
  noLicense: { name: "살구골식품", license: null },
} as const;
type CompanyKey = keyof typeof COMPANIES;

/** 브랜드가 아니라 인증 표시라서 통을 만들지 않는 이름. */
const MARK = "Moonmark Verified";

interface SampleName {
  slug: string;
  name: string;
  /** 지난주 순위. 없으면 null. */
  previous: number | null;
  /** 제품을 신고한 회사마다 제품 이름 뒤에 붙는 말. */
  products?: Partial<Record<CompanyKey, string[]>>;
  /** 품목명에 적힌 이름. 순위의 이름과 다를 때만. */
  printed?: string;
  /** 맞는 회사인지 아직 확인하지 않은 이름. 회수와 처분을 붙이지 않아요. */
  waiting?: boolean;
}

/**
 * 순서가 이번 주 순위예요. 실제 순위에 나오는 이름의 모양을 골고루 넣었어요: 브랜드, 긴 제품 이름,
 * 괄호가 붙은 이름, 회사 이름, 앞이 회사 이름인 제품, 외국 이름, 인증 표시.
 */
const NAMES: readonly SampleName[] = [
  { slug: "kkeudeokdam", name: "끄덕담", previous: 3, products: { bom: ["비타민D 1000IU", "비타민D 2000IU", "키즈 비타민D 젤리"] } },
  { slug: "neurupin", name: "느루핀", previous: 1, products: { seo: ["멀티비타민", "비타민D3 4000IU", "마그네슘"], du: ["비타민C 츄어블"] } },
  { slug: "salpindal", name: "살핀달", previous: 2 },
  { slug: "oborok", name: "오보록", previous: 4, products: { bom: ["비타민D 5000IU"] } },
  { slug: "moonmark-verified", name: MARK, previous: 6 },
  { slug: "chorongku-omega3", name: "초롱쿠 식물성 퓨어 알티지 오메가3", previous: 9, products: { seo: ["1200"] } },
  { slug: "modorion", name: "모도리온", previous: 5, products: { du: ["종합비타민 플러스"] } },
  { slug: "duruming", name: "두루밍", previous: 7, products: { neo: ["데일리 비타민"] } },
  { slug: "poseuldam", name: "포슬담 (서릿골 브랜드)", printed: "포슬담", previous: null, products: { seo: ["홍삼정"] } },
  { slug: "hanuibum", name: "하늬붐", previous: 8, products: { neo: ["유산균"] }, waiting: true },
  { slug: "dumechan", name: "두메찬식품", previous: 12, products: { du: ["홍삼정"] } },
  { slug: "dumechan-morakpit", name: "두메찬식품 모락핏 골드 시리즈", printed: "모락핏 골드", previous: null, products: { du: ["스틱"] } },
  { slug: "mungesol", name: "뭉게솔", previous: 10, products: { bom: ["아연 미니"] } },
  { slug: "moru-nuvo", name: "Moru Nuvo", previous: 17 },
  { slug: "opokdam", name: "옴폭담", previous: 14, products: { du: ["비타민D 4000"], bom: ["비타민D 1000"], seo: ["비타민D 키즈"], neo: ["비타민D 젤리"], noLicense: ["비타민D 정"] } },
  { slug: "chalbangku", name: "찰방쿠", previous: 15, products: { noLicense: ["칼슘 정"] } },
  { slug: "kkomul-haru", name: "꼬물꼬물 해바라기 창가 하루 한 알", previous: null, products: { neo: ["캡슐"] } },
  { slug: "poljjakrun", name: "폴짝룬", previous: 13, products: { seo: ["비타민B 맥스"] } },
  // 신고 자료에는 "흐늘봄결"만 있어서, 같은 이름인지 가릴 수 없는 이름이에요.
  { slug: "heuneulbom", name: "흐늘봄", printed: "흐늘봄결", previous: 19, products: { du: ["칼슘"] } },
];

const url = (service: FoodSafetyServiceId) => SERVICE_SPECS[service].datasetPage;
const base = <S extends FoodSafetyServiceId>(service: S, recordId: string, name: string, maker: string, asOf: string) => ({
  service,
  source: sourceName(service),
  recordId,
  name,
  maker,
  asOf,
  url: url(service),
  urlKind: "dataset" as const,
});

/** 기준규격. 양은 지어낸 것이고, 번호와 표시량의 꼴만 실제 신고 글을 따랐어요. */
function standards(suffix: string, index: number): string {
  const amounts = suffix.includes("칼슘")
    ? ["칼슘: 표시량(210 mg/ 1200 mg)의 80 ~ 150%", "비타민D: 표시량(10 ㎍/ 1200 mg)의 80 ~ 180%"]
    : suffix.includes("비타민B")
      ? [
          "비타민B1: 표시량(1.2 mg/ 1200 mg)의 80 ~ 180%",
          "비타민B2: 표시량(1.4 mg/ 1200 mg)의 80 ~ 180%",
          "나이아신: 표시량(15 mg NE/ 1200 mg)의 80 ~ 180%",
          "판토텐산: 표시량(5 mg/ 1200 mg)의 80 ~ 180%",
          "비타민B6: 표시량(1.5 mg/ 1200 mg)의 80 ~ 150%",
          "엽산: 표시량(400 ㎍ DFE/ 1200 mg)의 80 ~ 180%",
          "비타민B12: 표시량(2.4 ㎍/ 1200 mg)의 80 ~ 180%",
          "비오틴: 표시량(30 ㎍/ 1200 mg)의 80 ~ 180%",
        ]
      : suffix.includes("유산균")
        ? ["프로바이오틱스 수: 10,000,000,000(100억) CFU / 2 g"]
        : suffix.includes("홍삼")
          ? // 신고한 글에 함량이 없는 제품이에요.
            ["고형분: 60% 이상", "납(mg/kg): 1.0 이하"]
          : ["비타민C: 표시량(100 mg/ 1200 mg)의 80 ~ 150%", `비타민D: 표시량(${10 * (index + 1)} ㎍/ 1200 mg)의 80 ~ 180%`, "비타민E: 표시량(11 mg α-TE/ 1200 mg)의 80 ~ 150%"];
  return ["성상: 고유의 색택과 향미가 있는 정제", ...amounts, "대장균군: 음성"].map((item, at) => `${at + 1}) ${item}`).join("\n");
}

const reports: ProductReportRecord[] = NAMES.flatMap(({ slug, name, printed = name, products = {} }, place) =>
  (Object.entries(products) as Array<[CompanyKey, string[]]>).flatMap(([key, suffixes]) =>
    suffixes.map((suffix, index) => {
      const company = COMPANIES[key];
      const productName = `${printed} ${suffix}`;
      const permittedOn = `20${24 - index}-${String((place % 12) + 1).padStart(2, "0")}-15`;
      const reportNo = `sample-${slug}-${key}-${index + 1}`;
      return {
        ...base("I0030", reportNo, productName, company.name, permittedOn),
        details: {
          reportNo,
          licenseNo: company.license,
          productName,
          businessName: company.name,
          permittedOn,
          primaryFunction: "칼슘과 인이 흡수되고 이용되는데 필요, 뼈의 형성과 유지에 필요",
          intakeCaution: "임산부, 수유부는 섭취 전에 전문가와 상담할 것\n이상 사례가 나타나면 섭취를 멈출 것",
          intakeMethod: "1일 1회, 1회 1정을 물과 함께 섭취하십시오.",
          standards: standards(suffix, index),
          productionStatus: null,
          industry: null,
          functionalIngredients: "비타민D",
          lastUpdatedAt: null,
        },
      };
    }),
  ),
);

function recall(seq: string, key: CompanyKey, productName: string, reportNo: string | null, registeredOn: string, reason: string): RecallRecord {
  const { name, license } = COMPANIES[key];
  return {
    ...base("I0490", seq, productName, name, registeredOn),
    details: {
      seq,
      productName,
      businessName: name,
      reportNo,
      licenseNo: license,
      reason,
      grade: "3등급",
      foodCategory: null,
      productType: null,
      registeredOn,
      barcode: null,
    },
  };
}

const recalls: RecallRecord[] = [
  recall("sample-r1", "bom", "오보록 비타민D 5000IU", "sample-oborok-bom-1", "2026-11-21", "비타민D 함량이 표시한 양보다 적음"),
  recall("sample-r2", "du", "두메찬 잔대가루", "sample-other-1", "2026-10-08", "대장균 기준 부적합"),
  recall("sample-r3", "du", "두메찬 도라지차", "sample-other-2", "2026-07-02", "소비기한 표시 누락"),
  recall("sample-r4", "du", "두메찬 볶은깨", "sample-other-3", "2025-09-17", "금속 이물 기준 부적합"),
];

function penalty(seq: string, key: "seo" | "neo", decidedOn: string, dispositionType: string, violation: string): DispositionRecord {
  const { name, license } = COMPANIES[key];
  return {
    ...base("I0470", seq, name, name, decidedOn),
    details: {
      seq,
      businessName: name,
      industry: null,
      licenseNo: license,
      decidedOn,
      dispositionType,
      dispositionContent: null,
      violation,
      law: null,
      // 시험을 언제 돌려도 화면이 같도록 먼 날로 뒀어요.
      publicUntil: "2099-12-31",
      agency: "지어낸시 위생과",
    },
  };
}

const penalties: DispositionRecord[] = [penalty("sample-p1", "seo", "2026-08-05", "과태료 부과", "종업원 건강진단을 받지 않음")];

/** 확인한 목록. 근거로 본 제품은 위에서 지어낸 신고의 첫 품목이에요. */
const confirmations: Confirmations = Object.fromEntries(
  NAMES.filter(({ waiting }) => !waiting).map(({ slug, name, printed = name, products = {} }) => [
    `sample-${slug}`,
    {
      name,
      makers: Object.fromEntries(
        (Object.entries(products) as Array<[CompanyKey, string[]]>).map(([key, [suffix]]) => {
          const { name: company, license } = COMPANIES[key];
          return [license ?? `name:${company}`, { by: "ai", product: `${printed} ${suffix}`, checkedOn: "2026-12-21", company }];
        }),
      ),
    },
  ]),
);

const checked = (service: FoodSafetyServiceId): CheckedSource => ({ source: sourceName(service), url: url(service), asOf: "2026-12-21" });

export function sampleShelf(): Shelf {
  return buildShelf({
    topic: { categoryKey: "sample-supplements", name: "영양제", words: null, marks: [MARK], questions: [] },
    ranking: {
      weekStart: asWeekStart("2026-12-20"),
      fetchedAt: "2026-12-21T01:00:00.000Z",
      category: { key: "sample-supplements", name: "비타민 및 영양제" },
      rows: NAMES.map(({ slug, name, previous }, index) => ({
        id: `sample-${slug}`,
        slug,
        name,
        rank: index + 1,
        previousRank: previous,
      })),
    },
    reports: { records: reports, checked: checked("I0030"), complete: true },
    recalls: { records: recalls, checked: checked("I0490"), complete: true },
    penalties: { records: penalties, checked: checked("I0470"), complete: true },
    sourceUrl: (kind, key) => `https://www.genrank.com/ko-kr/${kind === "category" ? "c" : "e"}/${key}` as SourceUrl,
    builtAt: "2026-12-22T02:00:00.000Z",
    inputs: "sample",
    confirmations,
  });
}
