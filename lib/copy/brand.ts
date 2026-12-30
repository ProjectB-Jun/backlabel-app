import type { UnsureReason } from "@/lib/contracts";

/**
 * 브랜드 화면의 글. 기록마다 누구의 기록인지 적고, 찾아보고 없는 것과 확인하지 못한 것을
 * 나눠요(docs/design-rules.md 8절). 받침에 따라 바뀌는 조사는 이름 바로 뒤에 붙이지 않아요.
 */
export const BRAND_COPY = {
  back: (count: number) => `통 ${count}개로`,
  rank: {
    title: (rank: number) => `AI 추천 순위 ${rank}위예요`,
    body: (category: string) => `${category} 답변에 나온 이름 가운데서 매긴 순위예요.`,
  },
  /** 통 바로 아래에 적는 답. 아래 기록을 줄인 것이라, 기록마다 있는 근거 줄은 여기 달지 않아요. */
  digest: {
    recalls: (count: number) => `회수 ${count}건`,
    penalties: (count: number) => `행정처분 ${count}건`,
    found: (records: string) => `${records}을 찾았어요`,
    /** 제목 바로 위에 적는 누구의 기록인지. 이 이름의 제품인 것을 확인했을 때, 회사가 여럿일 때. 한 회사면 그 이름을 적어요. */
    ownProduct: "이 이름의 제품",
    places: (count: number) => `회사 ${count}곳`,
    /** 이름이 같은 신고 업소가 또 있을 때. 나머지를 찾아보고 없었다는 말로 읽히지 않게 "하나"라고 적어요. */
    oneOfSame: (name: string, total: number) => `${name} (이름이 같은 업소 ${total}곳 중 하나)`,
    none: "찾은 회수와 행정처분 기록이 없어요",
    /** 몇 곳만 찾아봤을 때. 모두 찾아본 것처럼 읽히지 않게 곳의 수를 제목에 적어요. */
    noneAt: (count: number) => `확인한 ${count}곳에서는 찾은 기록이 없어요`,
    unknown: "회수와 행정처분 기록을 끝까지 확인하지 못했어요",
    waiting: "회수와 행정처분은 아직 찾아보기 전이에요",
    noPenalty: "찾은 행정처분 기록은 없어요.",
    noRecall: "찾은 회수 기록은 없어요.",
    go: "기록 보기",
    /** 아래 기록으로 내려가는 링크에 적는 까닭. */
    scope: { name: "이 이름의 제품이에요", other: "같은 회사의 다른 제품이에요", unsure: "AI가 추천한 제품인지는 알 수 없어요", company: "회사가 받은 처분이에요" },
    rest: (count: number) => `이 밖에 ${count}건이 더 있어요. 아래에 회사마다 적었어요.`,
    all: (total: number) => `신고한 회사 ${total}곳을 모두 확인하고 찾아봤어요.`,
    one: (name: string) => `${name}의 기록을 찾아봤어요.`,
    /** 찾아본 곳 가운데 끝까지 확인하지 못한 곳이 있을 때. 모두 찾아본 것처럼 적지 않아요. */
    tried: (total: number) => `신고한 회사 ${total}곳의 기록을 찾아봤어요.`,
    someUnfinished: (count: number) => `찾아본 곳 중 ${count}곳은 아직 끝까지 확인하지 못해서, 빠진 기록이 있을 수 있어요.`,
    unfinished: "아직 끝까지 확인하지 못해서, 빠진 기록이 있을 수 있어요.",
    notNone: "기록이 없다는 뜻이 아니에요.",
    /** 몇 곳만 찾아봤을 때. 두 문장을 이어 적어요. */
    partly: (total: number, confirmed: number) => `회사 ${total}곳 중 ${confirmed}곳의 회수와 행정처분만 찾아봤어요.`,
    left: (count: number) => `나머지 ${count}곳은 AI가 추천한 제품의 회사가 맞는지 아직 확인하지 않았어요.`,
    waitingBody: "이름만 같은 다른 회사의 기록일 수 있어서, 맞는 회사인지 확인한 뒤에 찾아봐요. 기록이 없다는 뜻이 아니에요.",
  },
  words: {
    title: "회수, 행정처분이 무슨 뜻인가요",
    items: [
      { word: "회수", meaning: "문제가 확인된 제품을 시장에서 거둬들이는 일이에요." },
      {
        word: "회수 등급",
        meaning: "식약처가 위해의 정도와 위반의 무게로 나눠요. 1등급이 가장 무겁고, 3등급은 위해가 비교적 적은 경우예요.",
      },
      { word: "행정처분", meaning: "법을 어긴 회사에 정부나 지방자치단체가 내리는 처분이에요." },
      { word: "품목제조 신고", meaning: "회사가 건강기능식품을 만들기 전에 제품의 이름과 원료를 알리는 신고예요. 신고번호는 이때 제품마다 받는 번호예요." },
      { word: "제조원", meaning: "포장에 적힌, 제품을 만든 회사예요. 파는 회사와 다를 수 있어요." },
    ],
  },
  makers: {
    /** 회사가 둘 이상일 때만 적어요. */
    many: (count: number) => `이 이름으로 찾은 회사가 ${count}곳이에요`,
    manyBody:
      "한 이름의 제품을 여러 회사가 나눠 신고하기도 해요. 사려는 제품이 어느 회사 것인지는 포장 뒷면의 “제조원” 칸에서 볼 수 있어요. 맞는 회사인지 확인한 곳을 먼저 적었어요.",
    more: (count: number) => `다른 회사 ${count}곳 더 보기`,
    /** 접어 둔 회사에 기록이 없거나, 끝까지 찾아보지 못했을 때. */
    moreNone: "찾은 회수와 행정처분 기록이 없어요",
    morePartial: "회수와 행정처분 기록을 끝까지 확인하지 못했어요",
    moreWaiting: "맞는 회사인지 확인하기 전인 곳은 회수와 행정처분을 아직 찾아보지 않았어요. 기록이 없다는 뜻이 아니에요.",
    /** 맞는 회사인지 확인했을 때. 확인한 근거를 바로 아래에 이어 적어요. */
    body: (topic: string, count: number) => `이 이름의 ${topic} ${count}개를 신고한 회사예요. 파는 회사나 실제로 만든 곳과 다를 수 있어요.`,
    /** 회사 이름이 그대로 순위에 오른 것일 때. */
    sameName: (topic: string, count: number) =>
      `순위의 이름과 이름이 같은 회사예요. 신고한 ${topic} 제품은 ${count}개예요. 브랜드를 파는 회사나 실제로 만든 곳과 다를 수 있어요.`,
    /** 맞는 회사인지 아직 확인하지 않았을 때. */
    waiting: {
      product: (topic: string, count: number) => `이 이름의 ${topic} ${count}개를 신고한 곳이에요. AI가 추천한 제품의 회사가 맞는지는 아직 확인하지 않았어요.`,
      /** 회사 이름이 그대로 순위에 오른 것일 때. 제품 수는 그 회사가 신고한 것 모두예요. */
      company: (topic: string, count: number) =>
        `순위의 이름과 이름이 같은 회사예요. 신고한 ${topic} 제품은 ${count}개예요. AI가 추천한 제품의 회사가 맞는지는 아직 확인하지 않았어요.`,
    },
    /** 근거로 본 신고. 뒤에 `checkedBy`를 이어 적어요. */
    filed: (product: string) => `신고 자료에 이 회사가 신고한 “${product}” 제품이 있어요.`,
    checkedBy: {
      ai: (date: string) => `AI가 ${date}에 확인했어요.`,
      person: (date: string) => `사람이 ${date}에 확인했어요.`,
    },
    /** 근거로 본 제품을 적지 않은 옛 자료일 때. */
    confirmed: {
      ai: (date: string) => `이 이름의 제품을 신고한 회사가 맞는지 AI가 ${date}에 확인했어요.`,
      person: (date: string) => `이 이름의 제품을 신고한 회사가 맞는지 사람이 ${date}에 확인했어요.`,
    },
    /** 접어 둔 제품 목록. 신고한 제품이 많으면 최근 것만 적어요. */
    products: (count: number) => `신고한 제품 ${count}개 보기`,
    recentProducts: (total: number, shown: number) => `신고한 제품 ${total}개 중 최근 ${shown}개 보기`,
    /** 함량이나 먹는 방법이 있을 때. */
    productsWithAmounts: (count: number) => `신고한 제품 ${count}개의 함량과 먹는 방법`,
    recentWithAmounts: (total: number, shown: number) => `신고한 제품 ${total}개 중 최근 ${shown}개의 함량과 먹는 방법`,
    reported: (date: string) => `${date} 신고`,
    how: "이름을 어떻게 이었나요",
    howBody: (name: string) =>
      `품목제조 신고 자료에서 “${name}” 이름의 제품을 찾고, 그 제품을 신고한 업소를 여기에 적었어요.`,
    howSameName: (name: string) =>
      `품목제조 신고 자료에서 이름이 “${name}”인 업소를 찾았고, 그 업소가 이 이름을 붙인 제품도 신고했어요. 여기 적은 제품은 모두 그 회사가 신고한 것이에요.`,
    /** 제품마다 펼쳐 보는 신고 내용. 받은 글을 고치거나 줄이지 않아요. */
    factsHint: "제품 이름을 누르면 회사가 신고한 기능, 원료, 주의할 점이 그대로 나와요.",
    amountsHint: "회사가 식약처에 신고한 내용이에요. 함량은 하루치가 아닐 수 있으니 먹는 방법과 함께 보세요. 먹으라고 권하는 말이 아니에요.",
    intake: "먹는 방법",
    amounts: "함량",
    /** 신고한 양이 모두 같은 무게를 기준으로 할 때. */
    amountsPer: (weight: string) => `함량 (제품 ${weight}당)`,
    noAmounts: "신고한 글에서 함량을 찾지 못했어요. 제품 포장에서 확인해 주세요.",
    /** 같은 성분이 다른 양으로 여러 번 나올 때. 왜 그런지는 신고한 글에 없어서 까닭을 단정하지 않아요. */
    repeatedAmounts: "한 제품에 알약이 여러 가지면 같은 성분이 여러 번 나와요.",
    /** 함량 아래에서, 옮기기 전의 신고한 글을 그대로 펼치는 줄. */
    standards: "신고한 기준규격 그대로 보기",
    functions: "신고된 기능",
    ingredients: "기능성 원료",
    caution: "섭취할 때 주의할 점",
    /** 회사를 찾지 못했을 때 이어서 할 일. */
    next: {
      title: "이렇게 확인해 보세요",
      steps: [
        "포장의 한글 표시에서 “제조원”과 “수입원” 칸을 보세요. 만든 회사와 수입한 회사가 적혀 있어요.",
        "해외 직구로 산 제품은 한글 표시가 없을 수 있어요. 그때는 포장에 적힌 만든 회사와 나라를 보세요.",
      ],
    },
    none: "회사를 찾지 못했어요",
    noneBody: (name: string, topic: string) =>
      `품목제조 신고 자료에서 “${name}” 이름의 ${topic} 신고를 찾지 못했어요. 이 자료에는 국내에서 만든 제품만 있어서, 수입 제품은 여기서 찾을 수 없어요. 다른 이름으로 신고했을 수도 있어요.`,
    /** 비슷한 것은 있지만 이으면 틀릴 수 있을 때. 까닭마다 문장이 달라요. */
    unsure: "회사를 가릴 수 없어요",
    unsureBody: {
      generic: "원료나 제품군, 인증 표시처럼 여러 회사의 제품에 붙는 이름이라 한 회사로 잇지 않았어요.",
      similar: "신고 자료에 비슷한 이름의 제품이 있지만, 같은 이름인지 확인할 수 없어서 잇지 않았어요.",
      "same-name": "신고 자료에 이름이 같은 업소가 있지만, 이 이름을 붙인 제품은 찾지 못했어요. 같은 곳인지 확인할 수 없어서 기록을 붙이지 않았어요.",
      many: "이 이름의 제품을 신고한 회사가 너무 많아서, 한 브랜드의 이름인지 확인할 수 없어요.",
      incomplete: "신고 자료를 끝까지 받았는지 확인하지 못했어요. 자료를 다 받으면 다시 찾아봐요.",
      blocked: "잘못 이어진 것을 확인해서 뺐어요.",
    } satisfies Record<UnsureReason, string>,
  },
  recall: {
    product: "이 이름의 제품이 회수됐어요",
    maker: "이 회사의 제품이 회수됐어요",
    makerScope: "회사의 기록이에요. 순위의 이름과 같은 제품인지는 확인하지 못했어요.",
    company: "같은 회사의 다른 제품이 회수됐어요",
    companyScope: "위에 적은 제품의 기록은 아니에요.",
    unsure: "같은 회사의 제품이 회수됐어요",
    unsureScope: "신고번호로 확인할 수 없어서, AI가 추천한 제품인지는 알 수 없어요.",
    none: "이 회사에서 찾은 회수 기록이 없어요",
    noneBody: "회수·판매중지 자료에서 회사와 제품의 번호로 찾아봤어요. 같은 회사라도 번호가 다른 공장의 기록은 빠질 수 있어요.",
    unknown: "회수 기록을 확인하지 못했어요",
    more: (count: number) => `회수 기록 ${count}건 더 보기`,
  },
  penalty: {
    title: "회사가 행정처분을 받았어요",
    scope: "회사가 받은 처분이에요. 어떤 일 때문인지는 아래 위반 내용을 봐 주세요.",
    none: "이 회사에서 찾은 행정처분 기록이 없어요",
    noneBody: "행정처분결과 자료에서 회사의 번호로 찾아봤어요. 같은 회사라도 번호가 다른 공장의 기록은 빠질 수 있어요.",
    unknown: "행정처분 기록을 확인하지 못했어요",
    more: (count: number) => `행정처분 기록 ${count}건 더 보기`,
  },
  /** 회수도 처분도 없을 때 두 칸을 하나로 적어요. */
  clear: {
    title: "이 회사에서 찾은 회수와 행정처분 기록이 없어요",
    body: "두 자료에서 회사와 제품의 번호로 찾아봤어요. 같은 회사라도 번호가 다른 공장의 기록은 빠질 수 있어요.",
  },
  /** 기록 하나의 이름과 값. */
  facts: {
    registered: "등록한 날",
    product: "제품",
    reason: "까닭",
    grade: "등급",
    decided: "처분한 날",
    type: "처분",
    violation: "위반 내용",
    agency: "처분한 곳",
    publicUntil: "공개 기한",
    until: (date: string) => `${date}까지`,
  },
  unknownBody: "자료를 아직 다 받지 못했거나, 신고 자료에 회사의 번호가 없어서예요.",
  /** 찾은 기록은 있지만 끝까지 찾아보지는 못했을 때. */
  partial: "빠진 기록이 있을 수 있어요",
  siblings: {
    title: "같은 곳이 신고한 다른 이름",
    more: (count: number) => `다른 이름 ${count}개 더 보기`,
  },
  check: {
    title: "사기 전에 포장 뒷면도 돌려 보세요",
    withMaker: "“제조원” 칸에 적힌 회사가 위의 회사와 다르면, 여기 적은 회사 기록은 그 제품의 기록이 아닐 수 있어요.",
  },
  /** 식약처의 조회 화면. 주소는 `components/OfficialLookups.tsx`에 있어요. */
  lookup: {
    title: "식약처에서 직접 찾아보기",
    recalls: { name: "회수·판매중지 찾아보기", note: "제품 이름이나 회사 이름으로 찾아요." },
    penalties: { name: "행정처분 찾아보기", note: "회사 이름으로 찾아요." },
    imported: { name: "수입식품 회수 찾아보기", note: "수입 제품은 여기서 찾아요." },
  },
  /** 기록 하나의 출처. GenRank.com의 값이 아니라서 따로 적어요. */
  source: (source: string) => `출처: ${source}`,
  recordDate: (date: string) => `${date} 기록`,
  checkedDate: (date: string) => `${date}까지의 자료`,
  openDataset: "자료 안내 보기",
} as const;
