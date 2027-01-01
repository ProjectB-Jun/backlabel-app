/**
 * 신고한 품목명에서 읽는 제품의 종류. 같은 종류끼리 알을 견주려고 나눠요. 먼저 맞는 것 하나만 골라요.
 * 이름만 보고 나누는 것이라, 이름에 원료가 없는 제품은 `other`예요.
 */
export const PILL_KINDS = [
  { key: "omega3", pattern: /오메가\s*-?\s*3|알티지|rTG|EPA|DHA|크릴|피쉬\s*오일/i },
  { key: "biotics", pattern: /유산균|프로바이오|락토|비피도|바이오틱스/ },
  { key: "ginseng", pattern: /홍삼|인삼|진세노/ },
  { key: "multi", pattern: /멀티|종합|올인원|비타민\s*(?:앤|&|및)\s*미네랄|포\s*(?:맨|우먼)/ },
  { key: "vitamin-c", pattern: /비타민\s*C(?![가-힣A-Za-z])/i },
  { key: "vitamin-d", pattern: /비타민\s*D|칼슘|마그네슘/i },
  { key: "vitamin-b", pattern: /비타민\s*B|비오틴|엽산|비컴플렉스/i },
  { key: "eye", pattern: /루테인|지아잔틴|아스타잔틴|빌베리/ },
  { key: "liver", pattern: /밀크\s*씨슬|실리마린|헛개/ },
  { key: "joint", pattern: /관절|MSM|엠에스엠|콘드로이친|보스웰리아|글루코사민/i },
] as const;

export type PillKind = (typeof PILL_KINDS)[number]["key"] | "other";

export function kindOf(productName: string): PillKind {
  return PILL_KINDS.find(({ pattern }) => pattern.test(productName))?.key ?? "other";
}

export interface KindCount {
  kind: PillKind;
  count: number;
}

/** 두 개 이상 있는 종류. 많은 것부터이고, "그 밖"은 맨 뒤예요. */
export function kindCounts(items: readonly { kind: PillKind }[]): KindCount[] {
  const counts = new Map<PillKind, number>();
  for (const { kind } of items) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts]
    .map(([kind, count]) => ({ kind, count }))
    .filter(({ count }) => count > 1)
    .sort((a, b) => Number(a.kind === "other") - Number(b.kind === "other") || b.count - a.count);
}
