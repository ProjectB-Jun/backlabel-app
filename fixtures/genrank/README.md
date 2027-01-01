# GenRank 가짜 응답

`lib/genrank/`의 단위 시험이 쓰는 가짜 응답이에요. 배포용 코드는 이 폴더를 읽지 않아요.

- 이름, 슬러그, ID, 도메인, AI 서비스 이름은 모두 지어낸 것이에요. 실제 GenRank.com 데이터가 아니에요.
- 모양은 GenRank.com API 문서 2.11.2판(2026-12-20)의 필드 목록을 옮긴 것이에요. 문서에 성공 응답의
  예시 본문이 없어요. 서비스가 부르는 측정 상태와 카테고리 순위는 실제 응답도 같은 코드로 읽고 있어요.
  질문의 답은 부르기 시작했지만 실제 응답을 아직 보지 못했고, 나머지 경로는 부르지 않아서 실제 응답과 필드 이름이나 값의 꼴이 다를 수 있어요.
- 실제 응답(표본)은 GenRank 자료라서 이 폴더에 넣지 않아요.

| 파일 | 경로 |
| --- | --- |
| `runs.json` | `GET /runs` 측정 상태 |
| `category-rankings.json` | `GET /categories/{key}/rankings` 카테고리 순위 |
| `category-history.json` | `GET /categories/{key}/history` 순위 이력 |
| `category-matrix.json` | `GET /categories/{key}/matrix` AI 서비스별 표 |
| `category-citations.json` | `GET /categories/{key}/citations` 인용 출처 |
| `category-citations-empty.json` | 인용이 아직 없는 카테고리(`week_start`가 null) |
| `entity-detail.json` | `GET /entities/{id}` 개체 상세 |
| `question-results.json` | `GET /questions/{slug}/results` 질문 하나의 답. 문서 2.13.1판(2026-12-22)의 모양 |
| `errors.json` | 실패 응답: 코드, 머리말, 본문, 기대하는 실패 종류 |
