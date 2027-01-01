/**
 * 약통에 적는 글. 회수와 행정처분은 누구의 기록인지 나눠 적어요(docs/design-rules.md 8절).
 * 찾아보고 없는 것("찾은 기록 없음"), 끝까지 확인하지 못한 것("기록 확인 못 함"), 맞는 회사인지 확인하기 전이라
 * 아직 찾아보지 않은 것("맞는 회사인지 확인 전")을 섞지 않아요.
 */
export const BOTTLE_COPY = {
  /** 기록 한 줄. 회사가 여럿이면 어느 회사의 기록인지, 두 곳 이상이면 몇 곳의 기록인지 적어요: "5곳 중 2곳에 처분 3건", 작은 통에는 "1곳 처분 1건". */
  summary: {
    recalls: (count: number) => `회수 ${count}건`,
    penalties: (count: number) => `처분 ${count}건`,
    ofName: (record: string) => `이 이름 ${record}`,
    ofCompany: (record: string) => `회사 ${record}`,
    /** 회사가 여럿일 때, 회수된 것이 모두 이 이름과 다른 제품이면. */
    ofOther: (record: string) => `다른 제품 ${record}`,
    ofPlaces: (places: number, record: string) => `${places}곳 ${record}`,
    /** 작은 통에 열 곳 이상의 기록을 적을 때. 수까지 적으면 글자가 13px보다 작아져요. */
    manyPlaces: { recalls: "여러 곳 회수", penalties: "여러 곳 처분" },
    amongPlaces: (total: number, record: string) => `${total}곳 중 ${record}`,
    atPlaces: (places: number, record: string) => `${places}곳에 ${record}`,
    /** 기록이 있는 회사가 한 곳뿐일 때. */
    atCompany: (name: string, record: string) => `${name}에 ${record}`,
    /** 회사 가운데 몇 곳만 확인했을 때. 모두 찾아본 것처럼 읽히지 않게 적어요. 작은 통에는 기록이 없으면 몇 곳만 찾아봤는지 적어요. */
    partly: (places: string, record: string) => `${places}만 확인, ${record}`,
    placesSearched: (count: number) => `${count}곳만 찾아봄`,
  },
  none: "찾은 기록 없음",
  unknown: "기록 확인 못 함",
  /** 회사를 찾지 못했거나 가릴 수 없을 때. 바로 위에 회사 이야기가 있어서 그 까닭이 이어져요. */
  notSearched: "기록 못 찾아봄",
  /** 회사는 아는데 그 회사의 기록을 아직 찾아보지 않았을 때(알 옆과 약국 카드). "못 찾아봄"은 찾았는데 없다는 말로 읽혀요. */
  beforeSearch: "기록은 아직 찾아보기 전",
  waiting: "맞는 회사인지 확인 전",
  waitingShort: "맞는지 확인 전",
  noCompany: "회사를 찾지 못함",
  /** 회사를 찾지 못한 통을 골랐을 때 아래 막대에. */
  noCompanyHint: "수입 제품은 신고 자료에 없어요",
  unsureCompany: "회사를 가릴 수 없음",
  /** 회사가 둘 이상일 때. 작은 통에는 글자가 작아지지 않게 몇 곳인지만 적어요. */
  withOthers: (name: string, others: number) => `${name} 외 ${others}곳`,
  companies: (count: number) => `회사 ${count}곳`,
  /** 회사 이름 위에 적는 말. 신고한 곳이 다른 곳에 맡겨 만들기도 해서, 만든 회사라고 하지 않아요. */
  reporter: "신고한 회사",
  rows: {
    check: "회사 확인",
    /** 회사가 여럿이고 한 곳이라도 확인했을 때. 기록을 몇 곳에서 찾아봤는지예요. */
    searched: "찾아본 곳",
    recall: "회수",
    penalty: "처분",
    confirmed: "확인함",
    notYet: "확인 전",
    partly: (total: number, confirmed: number) => `${total}곳 중 ${confirmed}곳`,
    notSearched: "찾아보기 전",
    thisProduct: (count: number) => `이 이름 ${count}건`,
    company: (count: number) => `회사 ${count}건`,
    count: (count: number) => `${count}건`,
    unknown: "확인 못 함",
  },
  openRecord: "기록 보기",
  /** 이 이름의 알을 찾았을 때만 나와요. */
  openPill: "이 알 대 보기",
  /** 고른 통이 없을 때 아래 막대에. */
  pickHint: "통을 누르면 돌아가요",
  /** 통을 그리지 못하는 기기에서 고른 이름이 없을 때 아래 막대에. */
  pickHintFlat: "이름을 누르면 기록이 나와요",
  turn: "통 돌리기",
  /** 통 소리가 켜져 있을 때와 꺼져 있을 때의 단추. */
  muteSound: "소리 끄기",
  playSound: "소리 켜기",
  dragHint: "통을 옆으로 밀면 돌아가요",
} as const;

/** 라벨에는 괄호 안의 설명을 빼고 적어요. 통 밖의 글자에는 그대로 남아요. */
export function bottleLabelName(name: string): string {
  const short = name.replace(/\s*[(（][^()（）]*[)）]/g, " ").replace(/\s+/g, " ").trim();
  return short === "" ? name : short;
}

/** 작은 라벨에서는 회사 이름 앞뒤의 법인 표시를 빼요. 통 밖의 글자에는 그대로 남아요. */
export function companyLabelName(name: string): string {
  const short = name.replace(/\(\s*[주유]\s*\)|㈜|㈲|주식회사|유한회사/g, " ").replace(/\s+/g, " ").trim();
  return short === "" ? name : short;
}
