import type { Metadata } from "next";

/**
 * 검색 노출 점검: 페이지마다 제목, 설명, 공유 그림이 있고 서로 다르며 색인을 막지 않는지.
 *
 * 두 군데서 써요.
 * - 단위 시험: `pageMetadata()`가 만든 값을 `headFromMetadata()`로 읽어 점검해요.
 * - 끝에서 끝 시험: 배포본이나 빌드한 서버에서 받은 HTML을 `headFromHtml()`로 읽어 점검해요.
 */

export interface HeadSummary {
  /** 점검 결과에 적을 이름(보통 주소 경로). */
  path: string;
  title: string | null;
  description: string | null;
  ogImage: string | null;
  /** robots 메타 값(예: "index, follow"). 없으면 null. */
  robots: string | null;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function readAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    attrs[match[1].toLowerCase()] = decodeEntities(match[3] ?? match[4] ?? "");
  }
  return attrs;
}

/** HTML의 머리에서 제목, 설명, 공유 그림, robots 값을 읽어요. 스크립트는 돌리지 않아요. */
export function headFromHtml(path: string, html: string): HeadSummary {
  const head = html.split(/<\/head>/i)[0];
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head);
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => readAttributes(m[0]));
  const find = (key: "name" | "property", value: string) =>
    metas.find((m) => m[key]?.toLowerCase() === value)?.content ?? null;
  return {
    path,
    title: titleMatch ? decodeEntities(titleMatch[1]).trim() || null : null,
    description: find("name", "description"),
    ogImage: find("property", "og:image"),
    robots: find("name", "robots"),
  };
}

function titleText(title: Metadata["title"]): string | null {
  if (title == null) return null;
  if (typeof title === "string") return title;
  if ("absolute" in title && title.absolute) return title.absolute;
  if ("default" in title && title.default) return title.default;
  return null;
}

function firstImageUrl(images: unknown): string | null {
  const first = Array.isArray(images) ? images[0] : images;
  if (first == null) return null;
  if (typeof first === "string") return first;
  if (first instanceof URL) return first.toString();
  if (typeof first === "object" && "url" in first) {
    const url = (first as { url: string | URL }).url;
    return url.toString();
  }
  return null;
}

function robotsText(robots: Metadata["robots"]): string | null {
  if (robots == null) return null;
  if (typeof robots === "string") return robots;
  const parts: string[] = [];
  if (robots.index !== undefined) parts.push(robots.index ? "index" : "noindex");
  if (robots.follow !== undefined) parts.push(robots.follow ? "follow" : "nofollow");
  return parts.join(", ") || null;
}

/** Next.js 메타데이터 값을 같은 모양으로 읽어요. */
export function headFromMetadata(path: string, metadata: Metadata): HeadSummary {
  return {
    path,
    title: titleText(metadata.title),
    description: metadata.description ?? null,
    ogImage: firstImageUrl(metadata.openGraph?.images),
    robots: robotsText(metadata.robots),
  };
}

/** robots 값이 색인이나 링크 따라가기를 막는지. */
export function blocksIndexing(robots: string | null): boolean {
  return robots !== null && /\b(noindex|nofollow|none)\b/i.test(robots);
}

/** 여러 페이지를 함께 점검하고, 문제를 사람이 읽는 문장으로 돌려줘요. 문제가 없으면 빈 목록. */
export function auditHeads(heads: readonly HeadSummary[]): string[] {
  const problems: string[] = [];
  const fields = [
    ["title", "제목"],
    ["description", "설명"],
    ["ogImage", "공유 그림"],
  ] as const;

  for (const head of heads) {
    for (const [field, label] of fields) {
      if (!head[field] || head[field].trim() === "") problems.push(`${head.path}: ${label}이 없어요`);
    }
    if (head.title && head.description && head.title.trim() === head.description.trim()) {
      problems.push(`${head.path}: 제목과 설명이 같은 문장이에요`);
    }
    if (blocksIndexing(head.robots)) problems.push(`${head.path}: 색인을 막아요(${head.robots})`);
  }

  for (const [field, label] of fields) {
    const seen = new Map<string, string>();
    for (const head of heads) {
      const value = head[field]?.trim();
      if (!value) continue;
      const earlier = seen.get(value);
      if (earlier !== undefined) problems.push(`${head.path}: ${label}이 ${earlier}와 같아요`);
      else seen.set(value, head.path);
    }
  }
  return problems;
}
