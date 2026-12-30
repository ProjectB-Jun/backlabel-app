import { expect, test, type TestInfo } from "@playwright/test";
import { auditHeads, blocksIndexing, headFromHtml, type HeadSummary } from "@/lib/seo/audit";
import { findKnownGap, triage, type Finding } from "./support/known-gaps";
import { MISSING_PATH, localPath, sitePages, type SitePage } from "./support/pages";

// 머리 정보: 쪽마다 제목, 설명, 공유 그림이 있고, 쪽끼리 서로 다르며, 색인을 막지 않는지 봐요.
// 점검은 lib/seo/audit.ts의 headFromHtml()과 auditHeads()가 해요. 이 파일은 띄운 서버에서
// 두 가지 모습의 HTML을 받아 그 함수들에 넘겨요.
// - 공유 미리보기 수집기가 받는 HTML: 스크립트를 돌리지 않아요. Next.js는 이런 수집기에는
//   머리 정보를 나중에 흘려 보내지 않고 처음부터 <head>에 넣어 보내요.
// - 브라우저에서 스크립트를 돌린 뒤의 문서: 사람이 보는 화면과 스크립트를 돌리는 검색엔진이 읽어요.

const SHARE_CRAWLER = "Twitterbot/1.0";
const FIELDS = ["title", "description", "ogImage"] as const;

/**
 * 알려진 구멍인 빈 칸은 그 쪽만의 표시 글로 채워 auditHeads()에 넘겨요. 그래야 새 문제만
 * 실패로 남고, 점검 문장은 lib/seo가 정한 그대로 써요. 채운 칸은 알려진 구멍으로 알려요.
 */
function checkHeads(heads: readonly HeadSummary[], testInfo: TestInfo, view: string): string[] {
  const known: Finding[] = [];
  const filled = heads.map((head) => {
    const copy = { ...head };
    for (const field of FIELDS) {
      const key = `${head.path} ${field}`;
      const value = copy[field];
      if ((value === null || value.trim() === "") && findKnownGap("head", key)) {
        known.push({ key, message: `${view} ${head.path}: ${field} 칸이 비었어요` });
        copy[field] = `빈 칸 표시 ${key}`;
      }
    }
    return copy;
  });
  const checked = new Set(heads.map((head) => head.path));
  const resolved = triage("head", known, testInfo, { inScope: (gap) => checked.has(gap.key.split(" ")[0]) });
  return [...resolved, ...auditHeads(filled).map((problem) => `${view} ${problem}`)];
}

/** 정식 주소와 공유 주소(og:url)가 있으면 그 쪽 자신을 가리키는지 봐요. */
function selfUrlProblems(site: SitePage, html: string, view: string): string[] {
  const head = html.split(/<\/head>/i)[0];
  const canonical = /<link\b[^>]*\brel=["']canonical["'][^>]*>/i.exec(head)?.[0];
  const canonicalHref = canonical ? /\bhref=["']([^"']+)["']/i.exec(canonical)?.[1] : undefined;
  const ogUrlTag = /<meta\b[^>]*\bproperty=["']og:url["'][^>]*>/i.exec(head)?.[0];
  const ogUrl = ogUrlTag ? /\bcontent=["']([^"']+)["']/i.exec(ogUrlTag)?.[1] : undefined;
  const problems: string[] = [];
  for (const [label, value] of [
    ["정식 주소", canonicalHref],
    ["공유 주소(og:url)", ogUrl],
  ] as const) {
    if (!value) continue;
    const path = localPath(value.replace(/&amp;/g, "&"));
    if (decodeURIComponent(path) !== decodeURIComponent(site.path)) {
      problems.push(`${view} ${site.path}: ${label}가 다른 쪽(${path})을 가리켜요`);
    }
  }
  return problems;
}

test("공유 미리보기가 받는 HTML: 쪽마다 머리 정보가 맞아요", async ({ request }, testInfo) => {
  const heads: HeadSummary[] = [];
  const problems: string[] = [];
  for (const site of await sitePages(request)) {
    const response = await request.get(site.path, { headers: { "user-agent": SHARE_CRAWLER } });
    expect.soft(response.status(), `${site.path} 응답 코드`).toBe(200);
    const robotsHeader = response.headers()["x-robots-tag"] ?? null;
    if (blocksIndexing(robotsHeader)) problems.push(`${site.path}: 응답 머리말이 색인을 막아요(${robotsHeader})`);
    const html = await response.text();
    heads.push(headFromHtml(site.path, html));
    problems.push(...selfUrlProblems(site, html, "수집기"));
  }
  problems.push(...checkHeads(heads, testInfo, "수집기"));
  expect(problems).toEqual([]);
});

test("브라우저에서 연 뒤의 문서: 쪽마다 머리 정보가 맞아요", async ({ page, request }, testInfo) => {
  const heads: HeadSummary[] = [];
  const problems: string[] = [];
  for (const site of await sitePages(request)) {
    const response = await page.goto(site.path);
    expect.soft(response?.status(), `${site.path} 응답 코드`).toBe(200);
    await page.waitForLoadState("networkidle");
    const html = await page.content();
    heads.push(headFromHtml(site.path, html));
    problems.push(...selfUrlProblems(site, html, "브라우저"));
  }
  problems.push(...checkHeads(heads, testInfo, "브라우저"));
  expect(problems).toEqual([]);
});

test("공유 그림 주소가 그림을 돌려줘요", async ({ request }) => {
  for (const site of await sitePages(request)) {
    const response = await request.get(site.path, { headers: { "user-agent": SHARE_CRAWLER } });
    const { ogImage } = headFromHtml(site.path, await response.text());
    if (!ogImage) continue; // 빈 칸은 위의 머리 정보 시험이 알려요.
    const image = await request.get(localPath(ogImage));
    expect.soft(image.status(), `${site.path}의 공유 그림 ${localPath(ogImage)} 응답 코드`).toBe(200);
    expect.soft(image.headers()["content-type"] ?? "", `${site.path}의 공유 그림 내용 종류`).toBe("image/png");
    expect.soft((await image.body()).length, `${site.path}의 공유 그림 크기`).toBeGreaterThan(1000);
  }
});

test("브라우저 탭과 휴대폰 홈 화면에 쓰는 사이트 그림이 있어요", async ({ page, request }) => {
  await page.goto("/");
  const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(icons.length).toBeGreaterThanOrEqual(3);
  for (const path of [...icons, "/favicon.ico"]) {
    const image = await request.get(path);
    expect.soft(image.status(), path).toBe(200);
    expect.soft(image.headers()["content-type"] ?? "", path).toMatch(/^image\//);
  }
});

test("robots.txt가 색인을 막지 않고 사이트맵을 알려요", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const text = await response.text();
  expect(text, "모든 주소를 막는 줄이 없어요").not.toMatch(/^\s*Disallow:\s*\/\s*$/im);
  expect(text, "사이트맵 줄이 있어요").toMatch(/^\s*Sitemap:\s*\S+\/sitemap\.xml\s*$/im);
});

test("없는 주소는 404이고 색인을 막아요", async ({ request }) => {
  const response = await request.get(MISSING_PATH);
  expect(response.status()).toBe(404);
  const { robots } = headFromHtml(MISSING_PATH, await response.text());
  expect(blocksIndexing(robots), `robots 값: ${robots}`).toBe(true);
});
