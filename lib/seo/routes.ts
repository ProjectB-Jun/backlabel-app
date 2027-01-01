import type { SourcePageKind } from "@/lib/contracts";

/**
 * 주소 규칙: 브랜드, 카테고리, 질문마다 따로 열리는 주소.
 *
 * 주소는 `/<단위 이름>/<키>` 한 모양이에요. 예: `/category/vitamin-c`, `/brand/example`.
 * 같은 주소를 열면 같은 화면이 열리고, 그 주소를 보내면 받은 사람도 같은 화면을 봐요.
 *
 * 단위마다 켜고 끄는 값과 주소 이름을 아래 `PAGE_UNITS` 한 곳에 모았어요. 단위를 켜거나
 * 끄면 사이트맵, 공유 그림, 제목과 설명이 함께 따라와요. 화면 경로 폴더 이름
 * (app/<단위 이름>/[key]/)은 `segment`와 같아야 해요. 화면은 링크를 만들 때 `pagePath()`를 써요.
 */

export interface PageUnitConfig {
  /** 주소의 첫 마디. 영문 소문자와 하이픈만. */
  segment: string;
  /** 사람이 읽는 이름. 제목, 설명, 공유 그림에 써요. */
  label: string;
  /** 이 단위의 데이터가 나온 GenRank.com 페이지 종류. GenRank에 해당 페이지가 없으면 null. */
  sourceKind: SourcePageKind | null;
  /** 이 단위의 주소를 열지. 끄면 주소, 사이트맵, 공유 그림이 모두 빠져요. */
  enabled: boolean;
}

/**
 * 단위 목록. 단위는 `enabled`로 켜고 꺼요. 꺼진 단위는 주소, 사이트맵, 공유 그림에서 모두 빠져요.
 */
export const PAGE_UNITS = {
  category: { segment: "category", label: "카테고리", sourceKind: "category", enabled: true },
  brand: { segment: "brand", label: "브랜드", sourceKind: "entity", enabled: true },
  /** 쟁반을 종류로 나눈 화면과, 신고번호가 키인 알 하나의 화면. */
  kind: { segment: "pills", label: "종류", sourceKind: "category", enabled: true },
  pill: { segment: "pill", label: "알", sourceKind: "entity", enabled: true },
  question: { segment: "question", label: "질문", sourceKind: "question", enabled: true },
  company: { segment: "company", label: "회사", sourceKind: null, enabled: false },
} as const satisfies Record<string, PageUnitConfig>;

export type PageUnit = keyof typeof PAGE_UNITS;

/**
 * 하나뿐인 화면: 약통이 있는 첫 화면(뒷면), 쟁반(꿀꺽), 지금 드시는 알 맞추기, 담은 알과 부모님께 묻기, 통에 적힌 무게로
 * 그려 보기, 세는 법.
 * 다른 화면은 이 값으로 길을 걸어요. 무엇을 먼저 보여 줄지 바꾸려면 여기의 두 주소와 두 화면 파일의 자리를 바꿔요.
 */
export const SINGLE_PAGES = { home: "/", pills: "/pills", mine: "/my-pill", send: "/ask", draw: "/draw", how: "/how" } as const;
export type SinglePage = keyof typeof SINGLE_PAGES;

/** 페이지 하나를 가리키는 값. 하나뿐인 화면이거나, 단위와 그 안의 키. */
export type PageRef = { unit: SinglePage } | { unit: PageUnit; key: string };
export type KeyedRef = Extract<PageRef, { key: string }>;
export const isSingle = (ref: PageRef): ref is { unit: SinglePage } => ref.unit in SINGLE_PAGES;

export const HOME: PageRef = { unit: "home" };

const SEGMENT_PATTERN = /^[a-z]+(?:-[a-z]+)*$/;
const MAX_KEY_LENGTH = 120;

/** 켜진 단위 목록. */
export function enabledUnits(units: Record<PageUnit, PageUnitConfig> = PAGE_UNITS): PageUnit[] {
  return (Object.keys(units) as PageUnit[]).filter((unit) => units[unit].enabled);
}

/**
 * 키로 쓸 수 있는지 봐요. GenRank의 키와 슬러그를 그대로 쓰되, 빗금, 공백, 제어 문자,
 * `.`과 `..`은 받지 않아요. 한글은 받아요(주소에서는 퍼센트 인코딩돼요).
 */
export function isValidKey(key: string): boolean {
  if (key.length === 0 || key.length > MAX_KEY_LENGTH) return false;
  if (key === "." || key === "..") return false;
  return !/[\s/\\?#%\u0000-\u001f\u007f]/.test(key);
}

/** 페이지의 주소 경로. 꺼진 단위나 쓸 수 없는 키면 오류를 던져요. */
export function pagePath(ref: PageRef, units: Record<PageUnit, PageUnitConfig> = PAGE_UNITS): string {
  if (isSingle(ref)) return SINGLE_PAGES[ref.unit];
  const config = units[ref.unit];
  if (!config.enabled) {
    throw new Error(`꺼진 단위의 주소는 만들 수 없어요: ${ref.unit}`);
  }
  if (!SEGMENT_PATTERN.test(config.segment)) {
    throw new Error(`주소 이름은 영문 소문자와 하이픈만 써요: ${config.segment}`);
  }
  if (!isValidKey(ref.key)) {
    throw new Error(`주소에 쓸 수 없는 키예요: ${JSON.stringify(ref.key)}`);
  }
  return `/${config.segment}/${encodeURIComponent(ref.key)}`;
}

/**
 * 경로 마디 목록을 페이지로 읽어요. 빈 목록은 첫 화면이에요. 모르는 모양이면 null.
 * 마디는 Next.js가 넘겨주는 값처럼 이미 디코딩된 것이어도, 인코딩된 것이어도 돼요.
 */
export function parsePageSegments(
  segments: readonly string[],
  units: Record<PageUnit, PageUnitConfig> = PAGE_UNITS,
): PageRef | null {
  if (segments.length < 2) {
    const single = (Object.keys(SINGLE_PAGES) as SinglePage[]).find((unit) => SINGLE_PAGES[unit] === `/${segments.join("/")}`);
    return single ? { unit: single } : null;
  }
  if (segments.length !== 2) return null;
  const [segment, rawKey] = segments;
  const unit = enabledUnits(units).find((u) => units[u].segment === segment);
  if (!unit) return null;
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    return null;
  }
  return isValidKey(key) ? { unit, key } : null;
}

/** 주소 경로(`/category/x`)를 페이지로 읽어요. */
export function parsePagePath(path: string, units: Record<PageUnit, PageUnitConfig> = PAGE_UNITS): PageRef | null {
  const clean = path.split(/[?#]/)[0];
  if (!clean.startsWith("/")) return null;
  const segments = clean.split("/").filter((s) => s !== "");
  return parsePageSegments(segments, units);
}

/** 두 페이지가 같은지. */
export function samePage(a: PageRef, b: PageRef): boolean {
  return pageId(a) === pageId(b);
}

/** 목록이나 사전의 열쇠로 쓰는 문자열. */
export function pageId(ref: PageRef): string {
  return isSingle(ref) ? ref.unit : `${ref.unit}:${ref.key}`;
}
