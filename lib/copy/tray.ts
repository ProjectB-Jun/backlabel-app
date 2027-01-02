import type { TrayLink } from "@/lib/contracts";
import type { PillColor, PillForm, PillKind, UnreadReason } from "@/lib/pill";
import { formatNumber } from "./format";

/**
 * 쟁반, 알 하나, 대 보기의 글. 길이는 신고된 무게로 어림한 값이라 언제나 "약"을 붙여요.
 * 큰 알과 작은 알 가운데 어느 쪽이 낫다고 하지 않아요. 고르는 것은 드시는 분의 일이에요.
 */

const COUNT_WORDS = ["한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"] as const;
/** "두 알", 열이 넘으면 "12알". */
export const pillsText = (count: number) => (COUNT_WORDS[count - 1] ? `${COUNT_WORDS[count - 1]} 알` : `${count}알`);
export const aboutMm = (mm: number) => `약 ${Math.round(mm)}mm`;
/** 위에서 본 크기. 동그란 알은 지름 하나로 적어요. 알약은 눕혀 그려서, 짧은 쪽은 두께가 아니라 폭이에요. */
export const aboutSize = (length: number, width: number) =>
  Math.round(length) === Math.round(width) ? `지름 ${aboutMm(length)}` : `길이 ${aboutMm(length)}, 폭 ${aboutMm(width)}`;
export const mgText = (mg: number) => `${formatNumber(mg)}mg`;

const KINDS: Readonly<Record<PillKind, string>> = {
  omega3: "오메가3",
  biotics: "유산균",
  ginseng: "홍삼",
  multi: "종합비타민",
  "vitamin-c": "비타민C",
  "vitamin-d": "비타민D, 칼슘",
  "vitamin-b": "비타민B",
  eye: "눈 영양제",
  liver: "밀크씨슬",
  joint: "관절 영양제",
  other: "그 밖의 영양제",
};

const FORMS: Readonly<Record<PillForm, string>> = {
  oval: "말랑한 타원형 캡슐",
  oblong: "말랑한 긴 캡슐",
  round: "말랑한 동그란 캡슐",
  hard: "딱딱한 캡슐",
  "tablet-round": "동그란 알약",
  "tablet-oblong": "긴 알약",
};
const COLORS: Readonly<Record<PillColor, string>> = {
  white: "흰색",
  cream: "우윳빛",
  yellow: "노란색",
  orange: "주황색",
  red: "붉은색",
  pink: "분홍색",
  brown: "갈색",
  dark: "짙은 갈색",
  black: "검은색",
  gray: "회색",
  green: "초록색",
  blue: "파란색",
  purple: "보라색",
};

export const TRAY_COPY = {
  kinds: KINDS,
  forms: FORMS,
  colors: COLORS,
  /** 쟁반: 꿀꺽의 첫 화면과 종류마다 나눈 화면. */
  board: {
    /** 하루 양이 같은데 무게가 다른 두 알을 찾았을 때. 길이는 2배가 아니라서 "무게"를 꼭 넣어요. */
    pairTitle: (ratio: number) => `같은 양인데 알 무게는 ${formatNumber(ratio)}배예요`,
    /** 제목이 어느 두 알의 이야기인지. 두 알은 쟁반의 맨 앞에 있어요. */
    pairLead: (amount: string, mg: number, light: { mg: number; perDay: number }, heavy: { mg: number; perDay: number }) =>
      `맨 앞의 두 알은 하루 ${amount} ${mgText(mg)}으로 같아요. 하나는 ${mgText(light.mg)}짜리 ${pillsText(light.perDay)}, 하나는 ${mgText(heavy.mg)}짜리 ${pillsText(heavy.perDay)}이에요.`,
    title: (kind: string) => `AI가 말한 ${kind}, 어림한 실제 크기예요`,
    /** AI가 브랜드만 말했거나 이름이 비슷하기만 한 신고가 섞였을 때. 그 제품을 말했다고 적지 않아요. */
    looseTitle: (kind: string) => `AI가 말한 이름의 ${kind}, 어림한 실제 크기예요`,
    /** 한 종류로 두 알을 채우지 못했을 때 종류 자리에 넣는 말. */
    anyKind: "영양제 알",
    lead: "AI가 말한 이름으로 식약처 신고를 찾아, 어림한 실제 크기로 놓았어요.",
    /** 다음 쪽의 제목. 제목이 말하는 두 알은 첫 쪽에만 있어서, 다른 알에 그 두 알의 양을 적지 않아요. */
    restTitle: (count: number) => `영양제 알 ${count}개`,
    kindTitle: (kind: string, count: number) => `${kind} 알 ${count}개`,
    kindLead: "AI가 말한 이름으로 찾은 신고예요. 짧은 알부터 놓았어요.",
    hint: "알을 누르면 지금 드시는 알과 대 볼 수 있어요.",
    kindLabel: "종류 고르기",
    all: "모두",
    label: (count: number) => `쟁반에 놓은 알 ${count}개`,
    dose: (perDay: number, mg: number) => `하루 ${pillsText(perDay)}, 알 무게 ${mgText(mg)}`,
    pages: "쪽 넘기기",
    page: (at: number, count: number) => `${count}쪽 가운데 ${at}쪽`,
    prev: "앞의 알",
    next: "다음 알",
    /** 지금 드시는 알을 맞춘 뒤에 칸마다 적는 말. 어느 쪽이 낫다고 하지 않아요. */
    noBigger: "지금 알만 하거나 작아요",
    bigger: "지금 알보다 길거나 넓어요",
    picked: "담음",
    estimate: "그림 한 칸이 1mm예요. 크기는 식약처 신고의 무게로 어림했어요.",
    how: "크기를 어림한 방법과 화면 크기 맞추기",
    missing: "찾는 제품이 없으면 통에 적힌 무게로 그려 볼 수 있어요.",
    draw: "목록에 없는 제품 그려 보기",
    counted: "질문마다 센 결과 보기",
    desk: "컴퓨터에서는 실제 크기와 다르게 나와요. 휴대폰으로 열거나 교통카드로 화면 크기를 맞추면 어림한 실제 크기로 볼 수 있어요.",
  },
  /** 알 하나의 화면. */
  pill: {
    scene: (name: string, count: number, coin: string) => `${coin} 옆에 놓은 ${name} ${pillsText(count)}`,
    coin: "500원 동전",
    /** 쟁반에는 세 알까지만 놓아서, 하루에 몇 알인지는 크기 옆에 글로 적어요. */
    estimate: (perDay: number) => `신고한 무게로 어림한 크기예요. 하루 ${pillsText(perDay)}이에요.`,
    /** `diff`는 아래 `list.diff`로 만든 글이에요. */
    versus: (diff: string) => `지금 드시는 알보다 ${diff}`,
    same: "지금 드시는 알과 비슷해요",
    compare: "지금 드시는 알과 대 보기",
    again: "내 알 다시 맞추기",
    pick: "담기",
    picked: "담았어요",
    full: (max: number) => `${max}개까지 담을 수 있어요. 담은 알에서 하나를 빼면 더 담을 수 있어요.`,
    facts: {
      dose: "드시는 양",
      filer: "신고한 회사",
      noFiler: "신고에서 찾지 못함",
      records: "회수와 처분",
      said: "AI가 말한 이름",
      models: "말한 AI",
      filing: "신고번호",
    },
    /** 신고한 회사가 정말 나오는 화면에만 거는 길이에요. */
    company: "뒷면에서 이 회사의 기록 보기",
    more: (kind: string) => `${kind} 알 모두 보기`,
    moreAll: "쟁반의 알 모두 보기",
  },
  scale: {
    open: "교통카드로 크기 맞추기",
    body: "기기마다 화면이 달라서 조금 크거나 작게 나올 수 있어요. 카드의 짧은 쪽을 아래 띠에 대고, 폭이 같아질 때까지 움직이면 이 화면에서 딱 맞아요.",
    slider: "띠의 폭",
    band: "카드의 짧은 쪽, 54mm",
    done: "맞췄어요. 이 브라우저에 적어 뒀어요.",
    reset: "처음 크기로",
    failed: "이 브라우저가 저장을 막아 두어서, 다시 열면 처음 크기로 돌아가요.",
  },
  mine: {
    title: "지금 드시는 알을 맞춰 주세요",
    body: "지금 잘 넘기시는 제일 큰 알을 화면에 놓고 점선을 맞추면, 쟁반의 알마다 견준 말이 나와요.",
    /** 알을 보다가 왔을 때. 그 알이 점선 뒤에 옅게 깔려 있어요. */
    bodySeen: "옅은 그림은 보던 알, 점선은 내 알이에요. 잘 넘기시는 제일 큰 알을 화면에 놓고 점선을 맞춰 주세요.",
    kept: "맞춘 크기는 이 브라우저에만 남아요.",
    seen: "보던 알",
    /** 점선을 맞추기 전에 차이 대신 적는 말. */
    before: "점선을 맞추면 보던 알과의 차이가 여기에 나와요.",
    versus: (diff: string) => `보던 알이 내 알보다 ${diff}`,
    same: "보던 알이 내 알과 비슷해요",
    desk: "컴퓨터에서는 알을 자로 재서 막대를 맞추면 돼요.",
    now: (length: number, width: number) => `내 알 길이 ${formatNumber(length)}mm, 폭 ${formatNumber(width)}mm`,
    done: "다 맞췄어요",
    length: "길이",
    width: "폭",
    mm: (mm: number) => `${formatNumber(mm)}mm`,
    without: "알이 옆에 없으면 동전과 견줘 고르세요. 폭은 어림한 값이라 위의 막대로 맞춰 주세요.",
    /** 10원 18mm, 100원 24mm, 500원 26.5mm. */
    coins: [
      { label: "10원 동전보다 짧아요", length: 13, width: 7 },
      { label: "10원 동전만 해요", length: 18, width: 8.5 },
      { label: "100원 동전만 해요", length: 24, width: 9 },
    ],
    clear: "점선 지우기",
    scene: (length: number, width: number) => `길이 ${formatNumber(length)}mm, 폭 ${formatNumber(width)}mm인 점선`,
    sceneSeen: (name: string, length: number, width: number) => `${name} 알에 겹친, 길이 ${formatNumber(length)}mm, 폭 ${formatNumber(width)}mm인 점선`,
  },
  list: {
    /** 지금 드시는 알과의 차이(mm). 0은 비슷하다는 뜻이에요. */
    diff: (length: number, width: number) => {
      if (length === 0 && width === 0) return "비슷해요";
      const wide = `약 ${Math.round(Math.abs(width))}mm 더 ${width > 0 ? "넓어요" : "좁아요"}`;
      if (length === 0) return `폭이 ${wide}`;
      const long = `약 ${Math.round(Math.abs(length))}mm 더`;
      return width === 0 ? `${long} ${length > 0 ? "길어요" : "짧아요"}` : `${long} ${length > 0 ? "길고" : "짧고"}, 폭은 ${wide}`;
    },
    dose: (perDay: number, unit: string, mg: number) => `하루 ${perDay}${unit}, ${unit === "알" ? "알" : unit} 하나 ${mgText(mg)}`,
    daily: (items: readonly { name: string; mg: number }[]) => `하루 ${items.map(({ name, mg }) => `${name} ${mgText(mg)}`).join(", ")}`,
    /** 신고한 이름이 AI가 말한 이름과 얼마나 맞는지. 이름이 똑같을 때와 비슷할 때를 다르게 적어요. */
    link: {
      same: "AI가 말한 이름과 똑같은 신고",
      brand: "AI는 브랜드만 말했어요",
      similar: "비슷한 이름의 신고",
    } satisfies Record<TrayLink, string>,
    ofPill: (record: string) => `이 제품 ${record}`,
    noColor: "색은 신고에서 못 찾아 회색으로 그렸어요.",
    range: (min: number, max: number) => `길이는 ${Math.round(min)}~${Math.round(max)}mm 사이로 어림했어요.`,
    filing: (reportNo: string) => `신고번호 ${reportNo}`,
    filingTitle: "신고한 글 보기",
    intake: "섭취방법",
    look: "성상",
    findGo: "식품안전나라에서 찾아보기",
    findFiling: "식품안전나라 화면에서는 신고번호가 아니라 제품 이름으로 찾아요.",
    entity: "GenRank.com 브랜드 원본",
    question: (label: string) => `${label} 질문의 AI 답`,
    pictures: "그림은 신고한 글로 그렸어요. 새겨진 글자나 상표는 그리지 않아요.",
  },
  /** 알을 그리지 못한 이름. */
  missing: {
    title: (count: number) => `알을 그리지 못한 이름 ${count}개`,
    noFiling: "국내 신고에서 못 찾았어요. 해외에서 바로 들여온 제품일 수 있어요.",
    draw: "통에 적힌 무게를 넣으면 그려 드려요.",
    reasons: {
      powder: "가루라서 알이 없어요.",
      liquid: "마시는 제품이라 알이 없어요.",
      soft: "구미나 젤리라서 그리지 않았어요.",
      pack: "한 포에 몇 알인지 신고에 없어요.",
      count: "하루에 몇 알인지 신고에서 못 읽었어요.",
      range: "하루에 먹는 양이 하나로 정해져 있지 않아요.",
      weight: "알 하나의 무게를 신고에서 못 읽었어요.",
      split: "하루 여러 알의 무게만 있어서 한 알의 무게를 확인하지 못했어요.",
      clash: "신고 안의 두 무게가 서로 달라서 그리지 않았어요.",
      look: "알의 모양을 신고에서 못 읽었어요.",
    } satisfies Record<UnreadReason, string>,
    packet: "포 그림은 실제 크기가 아니에요.",
  },
  /** 통에 적힌 무게로 그려 보기. */
  draw: {
    title: "통에 적힌 무게로 알을 그려 봐요",
    body: "통 뒷면의 알 하나 무게(mg)와 모양만 알면 그릴 수 있어요.",
    form: "모양",
    mg: "알 하나의 무게(mg)",
    result: aboutSize,
    outside: "40mg부터 3,000mg까지 그릴 수 있어요.",
    note: "크기는 무게로 어림한 값이에요.",
  },
  /** 담은 알이 있을 때 아래에 붙는 막대. */
  bar: {
    count: (count: number) => `담은 알 ${count}개`,
    ask: "부모님께 묻기",
  },
  /** AI의 답에서 센 것. */
  counted: {
    title: (size: number, total: number) =>
      size === 0 ? `AI 답 ${total}개 가운데 알 크기나 삼키기를 말한 답은 없었어요` : `AI 답 ${total}개 가운데 알 크기나 삼키기를 말한 답은 ${size}개예요`,
    body: (questions: number, count: number) => `질문 ${questions}개의 답을 모두 읽고, 알의 크기나 삼키기를 말한 답을 세었어요. 하루에 몇 알인지 말한 답은 ${count}개예요. 이 사이트가 센 값이에요.`,
    more: (length: number, record: number) => `크기를 몇 mm인지 적은 답은 ${length}개, 회수나 행정처분을 말한 답은 ${record}개예요.`,
    way: "답의 글에서 “크기”, “삼키기”, “mm”, “하루 2캡슐”, “회수”, “행정처분” 같은 말을 찾아서 세요. 다른 말로 적은 답은 놓칠 수 있어요.",
    row: (size: number, count: number, total: number) => `답 ${total}개, 크기 ${size}개, 하루 알 수 ${count}개`,
    quote: (model: string, text: string) => `${model}: “${text}”`,
    quotes: "센 자리 보기",
  },
  /** 첫 화면에서 AI 답을 모두 읽고 센 것. 수는 모두 이번 측정 주의 답에서 나와요. */
  answers: {
    /** 길이를 적은 답을 센 자료가 있을 때의 제목. */
    length: (total: number, count: number) => `AI 답 ${total}개 가운데 알이 몇 mm인지 적은 답은 ${count}개예요`,
    body: (questions: number, models: number) => `영양제를 추천해 달라는 질문 ${questions}개에 AI ${models}곳이 한 답을 모두 읽고 세었어요. 이 사이트가 센 값이에요.`,
    rows: {
      count: "하루 몇 알인지 말한 답",
      size: "알 크기나 삼키기를 말한 답",
      length: "몇 mm인지 적은 답",
      record: "회수나 행정처분을 말한 답",
    },
    value: (count: number) => `${count}개`,
    /** 신고에서 읽은 것이라 답의 수와 나눠 적어요. 길이가 아니라 무게의 배수이고, 하루에 몇 알인지를 함께 적어야 같은 양인 까닭이 보여요. */
    pair: (amount: string, ratio: number, light: { perDay: number }, heavy: { perDay: number }) =>
      `신고를 보면 차이가 나요. 하루 ${amount} 양이 같은 두 제품도 알 하나의 무게는 ${formatNumber(ratio)}배예요. ${
        light.perDay === heavy.perDay ? `둘 다 하루 ${pillsText(light.perDay)}이에요.` : `하나는 하루 ${pillsText(light.perDay)}, 하나는 ${pillsText(heavy.perDay)}이에요.`
      }`,
    go: "알 크기 대 보기",
    how: "어떻게 세었는지 보기",
  },
  /** 브랜드 화면의 알 크기 칸. */
  name: {
    title: "알은 이만해요",
    body: "신고한 무게로 어림한 크기예요. 휴대폰에서는 그 크기 그대로 나와요.",
  },
  care: "드시는 약이 있거나 삼키기 힘드시면 약사나 의사와 먼저 이야기하세요.",
} as const;
