import { aboutSize, mgText, pillsText } from "./tray";

/** 부모님께 보내기, 부모님 화면, 답을 받은 화면의 글. */
export const ASK_COPY = {
  send: {
    title: (count: number) => `부모님께 물어볼 알 ${count}개`,
    body: "링크를 열면 부모님 휴대폰에도 같은 크기로 나와요. 누르신 답은 링크에만 담기고, 이 사이트에는 남지 않아요.",
    preview: "보낼 화면 먼저 보기",
    share: "링크 보내기",
    copy: "링크 복사",
    copied: "복사했어요. 카카오톡이나 문자에 붙여 넣으세요.",
    manual: "복사하지 못했어요. 이 주소를 길게 눌러 복사하세요.",
    list: "담은 알",
    remove: "빼기",
    removeLabel: (name: string) => `${name} 빼기`,
    /** 메신저에 뜨는 그림. */
    looks: "메신저에는 이렇게 보여요",
    more: "알 더 담기",
    gone: "이번 주 쟁반에서 빠진 알은 담은 알에서도 뺐어요.",
    /** 메신저에 함께 가는 글. */
    message: "이만한 알, 넘기시겠어요? 휴대폰으로 열면 어림한 실제 크기로 나와요.",
    shareTitle: "이만한 알, 넘기시겠어요?",
  },
  ask: {
    title: "이만한 알, 넘기시겠어요?",
    /** 재지 않고 어림한 크기라서, 고르시기 전에 읽는 자리에 그렇다고 적어요. */
    body: "무게로 어림한 크기예요. 손가락을 대 보세요.",
    metaTitle: (count: number) => (count === 1 ? "이만한 알, 넘기시겠어요?" : `이만한 알 ${count}개, 넘기시겠어요?`),
    metaBody: "휴대폰으로 열면 알이 어림한 실제 크기로 나와요. 넘기실 수 있는지 눌러 주시면 돼요.",
    place: (at: number, count: number) => `${count}개 가운데 ${at}번째`,
    dose: (perDay: number, length: number, width: number) => `하루에 ${pillsText(perDay)}, ${aboutSize(length, width)}`,
    yes: "넘기겠다",
    no: "크다, 싫다",
    back: "앞의 알로",
    done: "다 고르셨어요",
    doneBody: "아래 단추로 답을 보내 주세요. 답은 링크에만 담겨요.",
    answer: { yes: "넘기겠다", no: "크다, 싫다" },
    sendAnswer: "답 보내기",
    message: "알 크기 보고 답했어요.",
    unnamed: (reportNo: string) => `신고번호 ${reportNo}`,
    scale: "동전이나 카드보다 크거나 작아 보이면 크기를 맞춰 주세요.",
  },
  answer: {
    title: (ok: number) => (ok === 0 ? "이번에는 다 크다고 하셨어요" : `${ok}개는 넘기시겠대요`),
    allTitle: "모두 넘기시겠대요",
    waiting: "아직 답이 담기지 않은 링크예요",
    waitingBody: "부모님이 알을 고르고 “답 보내기”를 누르시면, 답이 담긴 링크를 받을 수 있어요.",
    open: "부모님 화면 열기",
    metaTitle: "알 크기 답이 왔어요",
    metaBody: "어떤 알을 넘기시겠다고 했는지 보고, 약국에서 그대로 보여 줄 수 있어요.",
    dropped: (count: number) => `크다고 하신 알 ${count}개`,
    find: "더 작은 알 찾아보기",
    share: "이 화면 보내기",
    message: "약국에서 보여 줄 알이에요.",
  },
  pharmacy: {
    title: "약국에서 보여 주기",
    body: "이 제품이나, 이만한 알로 된 같은 제품이 있는지 물어보세요.",
    product: "제품",
    company: "신고한 회사",
    recalls: "이 제품의 회수",
    dose: "하루",
    doseValue: (perDay: number, unit: string, mg: number) => `${perDay}${unit}, ${unit === "알" ? "알" : unit} 하나 ${mgText(mg)}`,
    size: "크기",
    reportNo: "신고번호",
    none: "이번 알은 모두 크다고 하셨어요. 이보다 작은 알로 된 제품이 있는지 물어보세요.",
    source: "제품과 양은 식약처 품목제조 신고에서, 크기는 무게로 어림했어요.",
    recallSource: "회수는 식약처의 회수 자료에서 찾았어요.",
    /** 쟁반에 없는 알. 신고에서 확인하지 못하고 주소에 담긴 값으로 그려요. */
    fromLink: "이번 주 목록에 없는 알이라 제품 이름을 찾지 못했어요. 양과 크기는 링크에 담긴 값이니, 통에 적힌 것과 맞춰 보세요.",
  },
  /** 주소를 읽지 못했거나 알이 없는 링크. */
  broken: {
    title: "알을 찾을 수 없는 링크예요",
    body: "주소의 끝이 잘렸을 수 있어요. 보내신 분께 링크를 다시 받아 보세요.",
    action: "쟁반에서 알 고르기",
  },
} as const;
