/**
 * 외부 기록의 원본 주소가 무엇을 여는지.
 * - `"record"`: 그 기록 한 건의 화면
 * - `"dataset"`: 기록 한 건이 아니라 그 자료 전체의 안내 화면. 화면은 "자료 안내"로 보여 줘요.
 */
export type ExternalUrlKind = "record" | "dataset";

/**
 * 외부 공개 자료 한 건. 7번 묶음(lib/external/)이 만들고 8번(이름 맞추기), 9번(핵심 화면)이 써요.
 *
 * 모양은 `{ source, recordId, name, maker, asOf, url, urlKind }`예요. 자료마다 다른 칸은
 * 7번 묶음이 이 타입을 넓혀서 더해요.
 */
export interface ExternalRecord {
  /** 자료를 낸 곳의 이름. 7번 묶음이 정해요. */
  source: string;
  /** 그 자료 안에서 한 건을 가리키는 ID. */
  recordId: string;
  /** 제품이나 대상의 이름. */
  name: string;
  /** 만든 곳(제조사, 회사). 자료에 없으면 null. */
  maker: string | null;
  /** 그 기록의 기준일, `YYYY-MM-DD`. */
  asOf: string;
  /** 사람이 열어 볼 수 있는 원본 주소. 무엇을 여는지는 `urlKind`가 알려 줘요. */
  url: string;
  /** `url`이 기록 한 건의 화면인지, 자료 전체의 안내 화면인지. */
  urlKind: ExternalUrlKind;
}
