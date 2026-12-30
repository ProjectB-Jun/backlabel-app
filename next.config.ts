import type { NextConfig } from "next";

// 추천의 뒷면(backlabel) Next.js 설정. 0번 묶음 소유예요.
//
// - create-next-app 16.5 기본값의 cacheComponents와 partialPrefetching은 켜지 않았어요.
//   화면은 수집기가 쓴 저장본만 읽고, 그 내용이 스크립트 없이 받은 첫 HTML에 들어
//   있어야 검색엔진이 읽을 수 있어요. 서버 렌더링과 재검증(ISR)이 이것을 가장 단순하게
//   만족해서 그쪽을 기본으로 둬요.
// - agentRules와 experimental.agentUpgrade를 끄면 `next dev`와 `next build`가 저장소
//   뿌리에 AGENTS.md를 만들지 않아요. 공개 저장소에는 AI 작업 도구용 지시 파일을
//   두지 않아요.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
