/** 첫 화면의 글. `category`는 GenRank.com 카테고리의 이름, `week`는 "12월 20일 주" 꼴이에요. */
export const HOME_COPY = {
  title: "통을 돌리면 회사가 보여요",
  lead: (category: string, count: number) => `AI가 추천한 ${category} 이름 ${count}개예요.`,
  /** 무엇을 누르면 무엇이 나오는지. 한 줄 설명에 이어 굵게 적어요. */
  hint: "통을 눌러 돌리면 회사와 회수·처분 기록이 나와요.",
  /** 3D 통을 그리지 못하는 기기에서 `title`과 `hint` 대신 적어요. 그때는 이름을 누르면 바로 기록 화면으로 가요. */
  flat: {
    title: "이름을 누르면 회사가 보여요",
    hint: "회수·처분 기록도 함께 나와요.",
  },
  leadNoData: "AI가 추천한 영양제마다 신고한 회사와 회수·처분 기록을 모아 보여 드려요.",
  shelfLabel: (count: number) => `AI가 추천한 이름 ${count}개`,
  moved: {
    title: "지난주와 순위가 달라진 이름",
    none: "보여 드리는 이름 가운데 지난주와 순위가 달라진 것이 없어요.",
  },
  list: {
    title: "순위로 보기",
    description: (category: string, count: number) => `${category} 답변의 AI 추천 순위 ${count}위까지예요. 이름을 누르면 기록이 열려요.`,
    label: "AI 추천 순위",
    mark: "브랜드가 아니라 인증 표시나 기관의 이름이라서 회사를 찾지 않았어요.",
  },
  /** 첫 화면 맨 아래에 작게 한 번만 적어요. */
  bottleNote: "통 그림은 실제 제품과 달라요",
} as const;
