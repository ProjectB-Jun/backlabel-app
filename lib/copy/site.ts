/**
 * 모든 화면에 함께 나오는 문구: 사이트 이름, 바닥글, 없는 주소.
 */
export const SITE_COPY = {
  name: "추천의 뒷면",
  homeLinkLabel: "추천의 뒷면 첫 화면",
  footer: {
    source: "출처: GenRank.com",
    rankMeaning:
      "여기 나오는 AI 추천 순위는 GenRank.com이 AI 서비스의 답변을 매주 측정해 매긴 순위예요. 제품의 품질이나 판매량을 잰 순위가 아니에요.",
    notEndorsed: "GenRank.com이 만들거나 보증한 서비스가 아니에요.",
  },
  notFound: {
    title: "찾는 페이지가 없어요",
    body: "주소가 바뀌었거나, 이번 순위에 없는 이름일 수 있어요.",
    action: "첫 화면 보기",
  },
} as const;

/**
 * 지어낸 자료로 화면을 볼 때(내 컴퓨터와 화면 시험) 맨 위에 적는 글. 배포에서는 나오지 않아요.
 * 화면 문구 규칙은 "예시"라는 말을 막지만, 여기서는 지어낸 자료라고 알리는 말이라 그대로 써요.
 */
export const SAMPLE_COPY = {
  label: "예시 자료",
  body: "브랜드, 회사, 기록은 모두 지어낸 것이에요.",
} as const;
