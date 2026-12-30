/**
 * 화면 상태 문구: 빈 결과, 느린 응답, 오류를 화면에서 알려요.
 * 무슨 일인지와 할 수 있는 일을 문장으로 적어요(docs/design-rules.md).
 * `week`에는 `formatWeek()`로 만든 글이 들어와요.
 */
export const STATUS_COPY = {
  empty: {
    title: "이번 측정 주에는 이 조건으로 나온 결과가 없어요",
    body: (week: string) => `${week} 측정에서 이 조건에 해당하는 값이 나오지 않았어요. 다른 것을 골라 보세요.`,
    bodyNoWeek: "저장된 측정에서 이 조건에 해당하는 값이 나오지 않았어요. 다른 것을 골라 보세요.",
  },
  stale: {
    title: "이번 주 자료를 아직 받지 못했어요",
    body: (week: string) => `그래서 ${week} 자료를 보여 드려요. 새 자료를 받는 대로 바뀌어요.`,
  },
  /** 아직 한 번도 자료를 만들지 않았을 때. 고장이 아니에요. */
  collecting: {
    title: "아직 첫 자료를 모으고 있어요",
    body: "순위와 회사 기록을 다 받으면 이 화면에 보여 드려요.",
  },
  error: {
    title: "지금은 보여 드릴 자료가 없어요",
    body: "저장된 측정 자료를 읽지 못했어요. 잠시 뒤에 다시 열어 주세요.",
  },
  loading: {
    title: "GenRank.com 측정 자료를 불러오고 있어요",
    body: "저장해 둔 자료를 읽는 중이라 조금 걸려요.",
  },
} as const;
