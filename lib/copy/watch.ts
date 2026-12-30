import { BOTTLE_COPY } from "./bottle";

const { recalls, penalties, ofName, ofCompany, atCompany } = BOTTLE_COPY.summary;

/** 이름을 지켜보는 기능의 글. 목록은 이 브라우저에만 남고, 알림을 보내지는 않아요. */
export const WATCH_COPY = {
  title: "다음에는 달라진 것만 보세요",
  body: "이 이름을 지켜보면, 다시 왔을 때 새로 찾은 기록과 지난주 대비 순위를 첫 화면에서 알려 드려요. 로그인 없이 이 브라우저에만 남아요.",
  start: "이 이름 지켜보기",
  stop: "그만 지켜보기",
  saved: "지켜보고 있어요. 새로 찾은 기록이 생기면 첫 화면에서 알려 드려요.",
  failed: "이 브라우저에는 저장할 수 없어요. 사생활 보호 모드인지 확인해 주세요.",
  /** `records`는 아래 `news`로 만든 글이에요. */
  found: (records: string) => `지난번 본 뒤로 새로 찾은 기록: ${records}`,
  /** 누구의 기록인지 나눠 적어요: "이 이름 회수 1건, 회사 2곳에 회수 3건, 처분 1건". */
  news: { recalls, penalties, ofName, ofCompany, atCompany, atPlaces: (places: number, records: string) => `회사 ${places}곳에 ${records}` },
  list: {
    title: "지켜보는 이름",
    empty: "사려는 이름의 기록 화면에서 “이 이름 지켜보기”를 누르면, 다음에 왔을 때 새로 찾은 기록과 지난주 대비 순위를 여기에 모아 드려요.",
    /** 새 기록이 없을 때. 찾아보지 못한 것을 없다고 적지 않아요. */
    quiet: {
      all: "지난번 본 뒤로 새로 찾은 기록이 없어요.",
      part: "찾아본 데까지는 새로 찾은 기록이 없어요. 아직 다 찾아보지 못해서, 빠진 기록이 있을 수 있어요.",
      waiting: "맞는 회사인지 확인하기 전이라, 기록을 아직 찾아보지 않았어요.",
      none: "회사를 찾지 못해서, 기록을 찾아보지 못했어요.",
      unsure: "회사를 가릴 수 없어서, 기록을 찾아보지 못했어요.",
    },
    partly: "아직 다 찾아보지 못해서, 빠진 기록이 더 있을 수 있어요.",
    /** 순위의 앞쪽만 받아서, 거기에 없는 이름은 찾아보지 않아요. */
    gone: (count: number) => `지켜보던 이름 ${count}개는 이번 주 순위의 앞쪽에 없어서 찾아보지 못했어요.`,
    drop: "이 이름들 빼기",
  },
} as const;
