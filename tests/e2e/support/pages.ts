import { test, type APIRequestContext } from "@playwright/test";

/**
 * 시험할 쪽 목록.
 *
 * 띄운 서버의 사이트맵(/sitemap.xml)에서 읽어요. 사이트맵은 이 서비스가 따로 열리는 주소를
 * 검색엔진에 알리는 목록이라, 화면 경로가 늘어나면 시험할 쪽도 함께 늘어나요. 시험 파일을
 * 고치지 않아도 돼요.
 *
 * - 사이트맵 주소의 호스트는 배포 주소 기준이라(내 컴퓨터와 CI에서는 localhost:3000) 경로만 써요.
 * - 같은 종류(주소의 첫 마디)의 쪽은 사이트맵 순서대로 `PAGES_PER_KIND`개만 골라 시험 시간을 묶어 둬요.
 * - 첫 화면은 사이트맵에 없어도 늘 넣어요.
 */
export const PAGES_PER_KIND = 3;

/** 없는 주소. 404 화면을 시험할 때 써요. */
export const MISSING_PATH = "/__e2e-missing-page__";

/** 자료를 읽지 않는 쪽: 지금 드시는 알을 맞추는 화면. 보여 주는 자료가 없어서 근거 줄도, 예시 자료라는 줄도 없어요. */
export const NO_DATA_PATHS: readonly string[] = ["/my-pill"];

export interface SitePage {
  /** 주소 경로(퍼센트 인코딩된 그대로). 예: `/`, `/category/vitamin-c` */
  path: string;
  /** 주소의 첫 마디. 첫 화면은 `home`. */
  kind: string;
  /** 화면 사진 파일 이름에 쓰는 이름. */
  name: string;
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** 사이트맵 XML에서 쪽 주소의 경로를 읽어요. 공유 그림 주소(`<image:loc>`)는 빼요. */
export function pathsFromSitemap(xml: string): string[] {
  const paths: string[] = [];
  for (const match of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)) {
    const url = new URL(decodeXml(match[1]));
    const path = `${url.pathname}${url.search}`;
    if (!paths.includes(path)) paths.push(path);
  }
  return paths;
}

function safeDecode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** 경로를 시험할 쪽으로. */
export function toSitePage(path: string): SitePage {
  const segments = path.split(/[?#]/)[0].split("/").filter(Boolean).map(safeDecode);
  if (segments.length === 0) return { path, kind: "home", name: "home" };
  const name = segments
    .join("-")
    .replace(/[^\p{L}\p{N}-]+/gu, "_")
    .slice(0, 80);
  return { path, kind: segments[0], name };
}

/** 종류마다 앞에서부터 `perKind`개만 골라요. 첫 화면이 맨 앞에 와요. */
export function pickPages(paths: readonly string[], perKind = PAGES_PER_KIND): SitePage[] {
  const all = [...new Set(["/", ...paths])].map(toSitePage);
  const counts = new Map<string, number>();
  return all.filter((page) => {
    const seen = counts.get(page.kind) ?? 0;
    counts.set(page.kind, seen + 1);
    return seen < perKind;
  });
}

/**
 * 띄운 서버의 사이트맵을 읽어 시험할 쪽을 골라요.
 *
 * 부른 시험의 제한 시간을 쪽 수만큼 늘려요. 쪽 하나에 쓰는 시간은 설정 그대로예요. 그래픽 장치가
 * 없는 CI에서는 약통을 CPU로 그려서, 쪽을 여럿 여는 시험이 한 쪽만큼의 시간으로는 모자라요.
 */
export async function sitePages(request: APIRequestContext): Promise<SitePage[]> {
  const response = await request.get("/sitemap.xml");
  if (!response.ok()) {
    throw new Error(`사이트맵을 읽지 못했어요: 응답 코드 ${response.status()}`);
  }
  const pages = pickPages(pathsFromSitemap(await response.text()));
  test.setTimeout(test.info().project.timeout * (pages.length + 1));
  return pages;
}

/** 띄운 서버 안의 경로로. 절대 주소면 경로와 질의만 남겨요(호스트는 배포 주소 기준이라). */
export function localPath(urlOrPath: string): string {
  if (urlOrPath.startsWith("/")) return urlOrPath;
  const url = new URL(urlOrPath);
  return `${url.pathname}${url.search}`;
}
