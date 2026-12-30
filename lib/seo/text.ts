import type { WeekStart } from "@/lib/contracts";
import { PAGE_UNITS, type PageUnit } from "./routes";
import { SITE_NAME, SITE_TAGLINE } from "./site";

/**
 * 검색 결과와 공유 미리보기에 나가는 제목과 설명의 문장.
 *
 * 화면 문구 모음(lib/copy/)이 들어오면 문장 틀을 그쪽으로 옮길 수 있게 이 파일 하나에
 * 모았어요. 문장은 해요체이고, 이름 뒤에 조사를 붙이지 않는 틀만 써요(받침에 따라
 * 조사가 바뀌어서).
 *
 * 쓰지 않는 말: "AI 기반", "한눈에", "인사이트", "스마트한" 같은 빈말, 순위를 품질이나
 * 판매처럼 말하는 말, GenRank.com이 보증한 것처럼 보이는 말("공식", "인증", "제휴").
 * 화면 문구 모음(lib/copy/)의 규칙과 같은 목록으로 시험해요.
 */

export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 160;

/** 측정 주를 "2026년 12월 20일 주"로 적어요. */
export function formatWeek(week: WeekStart): string {
  const [y, m, d] = week.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일 주`;
}

/** 공백을 한 칸으로 줄이고 앞뒤를 다듬어요. */
export function normalizeText(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * 길이를 넘으면 낱말 경계에서 자르고 "…"를 붙여요. 글자 수는 화면에 보이는 글자
 * 단위(서로게이트 쌍을 한 글자로)로 세요.
 */
export function clampText(text: string, max: number): string {
  const chars = Array.from(normalizeText(text));
  if (chars.length <= max) return chars.join("");
  const cut = chars.slice(0, max - 1).join("");
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s,.:;·]+$/, "")}…`;
}

/** 이름 뒤에 붙는 구분(같은 이름의 브랜드가 둘일 때 만든 곳 같은 것). */
function named(name: string, qualifier: string | null | undefined): string {
  const n = normalizeText(name);
  const q = qualifier ? normalizeText(qualifier) : "";
  return q ? `${n}(${q})` : n;
}

function measuredIn(week: WeekStart | null): string {
  return week ? `${formatWeek(week)} GenRank.com 측정` : "GenRank.com 주간 측정";
}

export interface TextInput {
  name: string;
  qualifier?: string | null;
  weekStart: WeekStart | null;
}

/** 단위마다 제목 앞부분과 설명의 틀. 제목 뒤에는 사이트 이름이 붙어요. */
export const UNIT_TEXT: Record<PageUnit, { title: (i: TextInput) => string; description: (i: TextInput) => string }> = {
  category: {
    title: (i) => `${named(i.name, i.qualifier)} 카테고리 AI 추천 브랜드와 그 뒤의 기록`,
    description: (i) =>
      `${measuredIn(i.weekStart)}에서 AI가 ${named(i.name, i.qualifier)} 카테고리에 추천한 브랜드와, 그 브랜드 뒤의 회사와 공개 기록을 모았어요.`,
  },
  brand: {
    title: (i) => `${named(i.name, i.qualifier)} 브랜드의 AI 추천 순위와 회사 기록`,
    description: (i) =>
      `${named(i.name, i.qualifier)} 브랜드가 ${measuredIn(i.weekStart)}에서 받은 AI 추천 순위와, 이 브랜드 뒤의 회사와 공개 기록이에요.`,
  },
  question: {
    title: (i) => `“${named(i.name, i.qualifier)}” 질문에 AI가 추천한 브랜드`,
    description: (i) =>
      `“${named(i.name, i.qualifier)}” 질문에 AI가 추천한 브랜드와 그 뒤의 회사와 공개 기록이에요. ${measuredIn(i.weekStart)} 결과예요.`,
  },
  company: {
    title: (i) => `${named(i.name, i.qualifier)} 회사 브랜드들의 AI 추천 순위`,
    description: (i) =>
      `${named(i.name, i.qualifier)} 회사가 가진 브랜드들이 ${measuredIn(i.weekStart)}에서 받은 AI 추천 순위와 회사의 공개 기록을 모았어요.`,
  },
};

/** 브랜드 화면 설명의 맨 앞에 두는 사실. 회사가 여럿이면 셋까지 적어요. */
export function makerSummary(makers: readonly string[]): string {
  const more = makers.length > 3 ? ` 외 ${makers.length - 3}곳` : "";
  return `품목제조 신고 자료에서 찾은 회사: ${makers.slice(0, 3).join(", ")}${more}.`;
}

export const HOME_TEXT = {
  title: `${SITE_NAME}: AI가 추천하는 브랜드 뒤의 회사와 기록`,
  description: (week: WeekStart | null) =>
    `${SITE_TAGLINE}. ${measuredIn(week)} 결과를 쓰고, 사실마다 기준일과 원본 링크를 달았어요.`,
} as const;

/**
 * 제목 끝에 사이트 이름을 붙여요. 루트 레이아웃의 제목 틀("%s · 추천의 뒷면")과 같은 모양이에요.
 * 페이지 메타데이터는 이 결과를 절대 제목으로 넘겨, 틀이 사이트 이름을 한 번 더 붙이지 않게 해요.
 */
export const TITLE_SEPARATOR = " · ";

export function withSiteName(title: string): string {
  const suffix = `${TITLE_SEPARATOR}${SITE_NAME}`;
  return `${clampText(title, TITLE_MAX - Array.from(suffix).length)}${suffix}`;
}

/** 단위 이름(사람이 읽는 것). */
export function unitLabel(unit: PageUnit): string {
  return PAGE_UNITS[unit].label;
}
