import { HOME_TOPIC, asWeekStart, type SourceUrl, type Tray } from "@/lib/contracts";
import type { ProductReportRecord } from "@/lib/external/foodsafety/records";
import { SERVICE_SPECS, sourceName } from "@/lib/external/foodsafety/services";
import { buildTray, type QuestionInput } from "@/lib/match/tray";

/**
 * 쟁반의 예시 자료. 제품, 회사, 번호, AI의 답은 모두 지어낸 것이고, 신고 글의 꼴만 실제 신고를 따랐어요.
 * 여기 값을 바꾸면 `UPDATE_SAMPLE=1 npx vitest run tray-view`로 옆의 파일을 다시 만들어요.
 */

const WEEK = asWeekStart("2026-12-20");

interface SamplePill {
  no: string;
  name: string;
  maker: string;
  intake: string;
  look: string;
  /** 성분, 하루 양, 하루 무게. */
  amounts: readonly (readonly [string, string, string])[];
  /** 신고한 날. 이름마다 최근 신고부터 골라요. */
  filed?: string;
}

const omega = (amount: string, weight: string) => [["EPA와 DHA의 합", amount, weight]] as const;
const PILLS: readonly SamplePill[] = [
  { no: "20990000002001", name: "초롱쿠 식물성 알티지 오메가3", maker: "서릿골바이오", intake: "1일 1회, 1회 1캡슐(0.8g)을 물과 함께 섭취하십시오.", look: "진한 갈색의 내용물을 함유한 갈색의 투명한 장방형 연질캡슐", amounts: omega("600 mg", "0.8 g") },
  { no: "20990000002002", name: "초롱쿠 식물성 알티지 오메가3 쁘띠", maker: "서릿골바이오", intake: "1일 1회, 1회 2캡슐(0.8g)을 물과 함께 섭취하십시오.", look: "진한 갈색의 내용물을 함유한 갈색의 투명한 타원형 연질캡슐", amounts: omega("600 mg", "0.8 g") },
  { no: "20990000001001", name: "끄덕담 알티지 오메가3 듀얼", maker: "봄눈재팜", intake: "1일 1회, 1회 2캡슐(0.84g)을 충분한 물과 함께 섭취하십시오.", look: "연한 노란색의 내용물을 함유한 투명의 타원형 장용성 연질캡슐", amounts: omega("600 mg", "0.84 g") },
  { no: "20990000001002", name: "끄덕담 오메가3 골드", maker: "봄눈재팜", intake: "1일 1회, 1회 1캡슐(1.2g)을 충분한 물과 함께 섭취하십시오.", look: "노란색의 내용물을 함유한 투명의 장방형 연질캡슐", amounts: omega("900 mg", "1.2 g") },
  { no: "20990000004001", name: "모도리온 오메가3", maker: "두메찬식품", intake: "1일 3회, 1회 1캡슐(500mg)을 물과 함께 섭취하십시오.", look: "연한 노란색 내용물을 함유한 투명한 타원형 연질캡슐", amounts: omega("500 mg", "1,500 mg") },
  { no: "20990000004002", name: "모도리온 크릴오일", maker: "두메찬식품", intake: "1일 1회, 1회 2캡슐(1,000mg)을 물과 함께 섭취하십시오.", look: "검붉은색 내용물을 함유한 붉은색의 투명한 타원형 연질캡슐", amounts: [] },
  { no: "20990000003001", name: "두루밍 식물성 오메가3 미니", maker: "너울목헬스", intake: "1일 1회, 1회 6캡슐(1.8g)을 물과 함께 섭취하십시오.", look: "연한 노란색 내용물을 함유한 투명한 구형 연질캡슐", amounts: omega("600 mg", "1.8 g") },
  { no: "20990000003002", name: "두루밍 데일리 비타민C", maker: "너울목헬스", intake: "1일 1회, 1회 1정(1,100mg)을 물과 함께 섭취하십시오.", look: "고유의 향미가 있는 흰색의 장방형 정제", amounts: [["비타민C", "1,000 mg", "1,100 mg"]] },
  { no: "20990000004003", name: "느루핀 비타민C 츄어블", maker: "두메찬식품", intake: "1일 1회, 1회 2정(2,000mg)을 씹어서 섭취하십시오.", look: "연한 주황색의 원형 정제", amounts: [["비타민C", "1,000 mg", "2,000 mg"]], filed: "2024-03-02" },
  { no: "20990000002003", name: "느루핀 멀티비타민", maker: "서릿골바이오", intake: "1일 1회, 1회 1정(1.5g)을 물과 함께 섭취하십시오.", look: "연한 분홍색의 타원형 제피정제", amounts: [] },
  { no: "20990000002004", name: "느루핀 우먼 종합비타민", maker: "서릿골바이오", intake: "1일 1회, 1회 2정(1.6g)을 물과 함께 섭취하십시오.", look: "보라색의 장방형 제피정제", amounts: [] },
  { no: "20990000003003", name: "하늬붐 유산균 캡슐", maker: "너울목헬스", intake: "1일 1회, 1회 1캡슐(400mg)을 물과 함께 섭취하십시오.", look: "흰색의 분말을 함유한 상부 녹색, 하부 흰색 경질캡슐", amounts: [] },
  { no: "20990000003004", name: "하늬붐 유산균 스틱", maker: "너울목헬스", intake: "1일 1회, 1회 1포(2g)를 섭취하십시오.", look: "연한 노란색의 분말", amounts: [] },
  { no: "20990000002005", name: "포슬담 홍삼정", maker: "서릿골바이오", intake: "1일 3회, 1회 1g을 섭취하십시오.", look: "흑갈색의 점조성이 있는 액상", amounts: [] },
];

const url = SERVICE_SPECS.I0030.datasetPage;
const reports = PILLS.map(({ no, name, maker, intake, look, amounts, filed = "2025-04-15" }): ProductReportRecord => {
  const standards = [`성상: 고유의 향미가 있고 이미, 이취가 없는 ${look}`, ...amounts.map(([item, amount, weight]) => `${item}: 표시량(${amount}/${weight})의 80 ~ 120%`), "대장균군: 음성"]
    .map((text, at) => `${at + 1}) ${text}`)
    .join("\n");
  return {
    service: "I0030",
    source: sourceName("I0030"),
    recordId: no,
    name,
    maker,
    asOf: "2025-04-15",
    url,
    urlKind: "dataset",
    details: { reportNo: no, licenseNo: no.slice(0, 11), productName: name, businessName: maker, permittedOn: filed, functionalIngredients: null, intakeMethod: intake, standards },
  } as unknown as ProductReportRecord;
});

const NAMES = {
  chorongku: "초롱쿠 식물성 알티지 오메가3",
  "chorongku-petit": "초롱쿠 식물성 알티지 오메가3 쁘띠",
  kkeudeokdam: "끄덕담",
  modorion: "모도리온 오메가3",
  duruming: "두루밍",
  neurupin: "느루핀",
  hanuibum: "하늬붐",
  poseuldam: "포슬담 홍삼정",
  "moru-nuvo": "Moru Nuvo Ultimate Omega",
} as const;
type NameKey = keyof typeof NAMES;
const named = (key: NameKey) => ({ id: key, slug: key, name: NAMES[key] });

const MODELS = ["가나 AI", "다라 AI", "마바 AI", "사아 AI", "자차 AI", "카타 AI"].map((name, at) => ({ id: `model-${at + 1}`, name }));
const question = (slug: string, answers: ReadonlyArray<{ keys: readonly NameKey[]; text: string }>): QuestionInput => ({
  slug,
  text: HOME_TOPIC.questions.find((item) => item.slug === slug)!.label,
  weekStart: WEEK,
  sourceUrl: `https://www.genrank.com/ko-kr/q/${slug}` as SourceUrl,
  models: MODELS,
  answers: answers.map(({ keys, text }, at) => ({ model: MODELS[at].id, text, names: keys.map(named) })),
});

/** 예시 쟁반. 이름과 신고를 잇는 일은 실제 자료와 같은 코드가 해요. */
export function sampleTray(): Tray {
  return buildTray({
    topic: HOME_TOPIC,
    builtAt: "2026-12-22T08:00:00.000Z",
    inputs: "sample",
    sourceUrl: ((kind: string, key: string) => `https://www.genrank.com/ko-kr/${kind === "entity" ? "e" : "c"}/${key}`) as never,
    ranking: {
      weekStart: WEEK,
      fetchedAt: "2026-12-22T06:00:00.000Z",
      category: { key: "sample-supplements", name: "영양제" },
      rows: [],
    } as never,
    reports: { records: reports, checked: { source: sourceName("I0030"), asOf: "2026-12-22", url } } as never,
    corrections: {},
    questions: [
      question(HOME_TOPIC.questions[0].slug, [
        { keys: ["chorongku", "chorongku-petit", "kkeudeokdam"], text: "초롱쿠와 끄덕담을 추천해요. 캡슐이 커서 삼키기 어려울 수 있어요." },
        { keys: ["chorongku", "modorion", "moru-nuvo"], text: "초롱쿠, 모도리온, Moru Nuvo를 비교해 보세요. 하루 1캡슐이면 돼요." },
        { keys: ["kkeudeokdam", "duruming"], text: "끄덕담과 두루밍이 많이 언급돼요." },
      ]),
      question(HOME_TOPIC.questions[1].slug, [
        { keys: ["neurupin", "duruming"], text: "느루핀 멀티비타민을 추천해요." },
        { keys: ["neurupin", "hanuibum", "poseuldam"], text: "느루핀, 하늬붐, 포슬담이 있어요." },
      ]),
    ],
  });
}
