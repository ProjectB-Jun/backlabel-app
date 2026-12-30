# 공유 그림 글꼴

공유 그림(`lib/seo/og.tsx`)을 그릴 때 쓰는 글꼴이에요.

- 글꼴: Noto Sans KR Regular, Bold (Noto CJK 프로젝트의 `Sans/SubsetOTF/KR`)
- 사용 허가: SIL Open Font License 1.1, 전문은 `OFL.txt`
- 줄인 범위: 기본 라틴 문자와 라틴-1, 일반 문장 부호, 화살표(←↑→↓), ▲▼●, CJK 기호와 문장 부호,
  한글 호환 자모, 한글 완성형 11,172자(U+AC00–U+D7A3), 전각 영숫자. 글꼴 이름은 바꾸지 않았어요.
- 줄인 방법: fontTools `pyftsubset`, 힌팅 빼고 `kern` 기능만 남김
- 그릴 수 있는 글자 표: `lib/seo/glyphs.ts`(글꼴의 cmap에서 뽑음). 공유 그림에는 이 표 안의 글자만 넣어요.
  표 밖의 글자를 넣으면 next/og가 그 글자용 글꼴을 Google Fonts에서 받아 오려고 해요.
