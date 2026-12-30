/**
 * 지켜보는 이름을 브라우저에 남기는 모양. 열쇠는 이름의 주소(슬러그)이고, 값은 이미 본 기록의 ID예요.
 * 순위나 이름 같은 응답의 값은 남기지 않아요(lib/contracts/continuity.ts).
 */
export type Saved = Readonly<Record<string, readonly string[]>>;

export type RecordKind = "recall" | "penalty";
export const recordKey = (kind: RecordKind, recordId: string) => `${kind}:${recordId}`;

/** 화면에 있는 기록 하나. */
export interface WatchRecord {
  key: string;
  kind: RecordKind;
  /** 이 이름의 제품인지. 아니면 회사의 기록이에요. */
  own: boolean;
  /** 기록을 받은 곳의 ID. 몇 곳의 기록인지 세요. */
  place: string;
  /** 그곳의 이름. 이어진 회사 가운데 이름이 같은 곳이 또 있으면 가릴 수 없어서 null이에요. */
  placeName: string | null;
}

const isSeen = (value: unknown): value is readonly string[] => Array.isArray(value) && value.every((id) => typeof id === "string");

/** 남아 있는 글을 읽어요. 읽을 수 없는 것은 버려요. */
export function parseSaved(raw: string | null): Saved {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, seen]) => isSeen(seen)));
  } catch {
    return {};
  }
}

/** 이미 본 것을 뺀 기록. 없어진 기록(공개 기한이 지난 처분)은 세지 않아요. */
export function newRecords(seen: readonly string[], records: readonly WatchRecord[]): WatchRecord[] {
  return records.filter(({ key }) => !seen.includes(key));
}
