import { expect, test, type Locator } from "@playwright/test";
import { isWeekStart } from "@/lib/contracts";
import { SITE_COPY, SOURCE_COPY } from "@/lib/copy";
import { warn } from "./support/known-gaps";
import { openWithoutScript } from "./support/browser";
import { NO_DATA_PATHS, sitePages } from "./support/pages";

// 출처: 모든 쪽에 "출처: GenRank.com"이 보이고, 데이터를 보여 주는 근거 줄마다 측정 주와
// 그 데이터가 나온 GenRank.com 페이지로 가는 원본 링크가 보이는지 봐요.
//
// 근거 줄은 components/의 출처 표시 부품이 그리는 [data-source="genrank"]예요. 그 안의
// time[data-week-start]가 측정 주, a[data-source-link]가 원본 링크예요.
// 첫 화면 말고 따로 열리는 쪽(카테고리, 브랜드, 질문 같은)은 데이터를 보여 주는 쪽이라 근거 줄이
// 하나 이상 있어야 해요.

const SOURCE_LINE = '[data-source="genrank"]';

/** 원본 주소: https, GenRank.com, 그리고 `/언어/종류/키`처럼 데이터 페이지를 가리키는 경로. */
function sourceUrlProblem(href: string | null): string | null {
  if (!href) return "원본 링크 주소가 없어요";
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return `원본 링크 주소를 읽을 수 없어요: ${href}`;
  }
  if (url.protocol !== "https:") return `원본 링크가 https가 아니에요: ${href}`;
  if (url.hostname !== "genrank.com" && !url.hostname.endsWith(".genrank.com")) {
    return `원본 링크가 GenRank.com이 아니에요: ${href}`;
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 3) return `원본 링크가 데이터 페이지가 아니라 첫 화면이나 목록을 가리켜요: ${href}`;
  return null;
}

/** 요소가 화면 폭 안에 다 들어와 있는지. */
async function insideViewport(locator: Locator, viewportWidth: number): Promise<boolean> {
  const box = await locator.boundingBox();
  return box !== null && box.x >= -0.5 && box.x + box.width <= viewportWidth + 0.5;
}

test('쪽마다 첫 HTML에 "출처: GenRank.com"이 있어요', async ({ request }) => {
  for (const site of await sitePages(request)) {
    const response = await request.get(site.path);
    expect.soft(await response.text(), `${site.path}: 스크립트 없이 받은 HTML`).toContain(SITE_COPY.footer.source);
  }
});

test("출처 표기와 근거 줄의 측정 주, 원본 링크가 화면에 보여요", async ({ page, browser, request }, testInfo) => {
  let lineCount = 0;
  for (const site of await sitePages(request)) {
    await test.step(site.path, async () => {
      await page.goto(site.path);
      await page.waitForLoadState("networkidle");
      const width = page.viewportSize()?.width ?? 0;

      const footerSource = page.locator("footer").getByText(SITE_COPY.footer.source, { exact: true });
      await expect.soft(footerSource, `${site.path}: 바닥글의 출처 표기`).toBeVisible();

      const lines = page.locator(`main ${SOURCE_LINE}`);
      const count = await lines.count();
      lineCount += count;
      if (site.kind !== "home" && !NO_DATA_PATHS.includes(site.path)) {
        expect.soft(count, `${site.path}: 데이터를 보여 주는 쪽이라 근거 줄이 하나 이상 있어요`).toBeGreaterThan(0);
      }

      for (let i = 0; i < count; i += 1) {
        const line = lines.nth(i);
        const where = `${site.path} 근거 줄 ${i + 1}`;
        await expect.soft(line, `${where}: 보여요`).toBeVisible();
        await expect.soft(line, `${where}: 출처 표기`).toContainText(SOURCE_COPY.label);

        const week = line.locator("time[data-week-start]");
        await expect.soft(week, `${where}: 측정 주 하나`).toHaveCount(1);
        const weekStart = (await week.count()) === 1 ? await week.getAttribute("data-week-start") : null;
        expect.soft(weekStart !== null && isWeekStart(weekStart), `${where}: 측정 주가 일요일 날짜예요(${weekStart})`).toBe(true);

        // 접어 둔 근거 줄은 출처와 측정 주가 먼저 보여야 하고, 눌러서 펼치면 원본 링크가 보여야 해요.
        const summary = line.locator(":scope > summary");
        if ((await summary.count()) === 1) {
          await expect.soft(summary, `${where}: 접혀 있어도 출처가 보여요`).toContainText(SOURCE_COPY.label);
          await expect.soft(week, `${where}: 접혀 있어도 측정 주가 보여요`).toBeVisible();
          await summary.click();
        }

        const links = line.locator("a[data-source-link]");
        await expect.soft(links, `${where}: 원본 링크 하나`).toHaveCount(1);
        if ((await links.count()) !== 1) continue;
        const link = links.first();
        await expect.soft(link, `${where}: 원본 링크가 보여요`).toBeVisible();
        expect.soft(await insideViewport(link, width), `${where}: 원본 링크가 화면 폭 안에 있어요`).toBe(true);
        expect.soft(sourceUrlProblem(await link.getAttribute("href")), `${where}: 원본 링크 주소`).toBeNull();
        expect.soft(await link.getAttribute("target"), `${where}: 원본은 새 창에서 열려요`).toBe("_blank");
        expect.soft(await link.getAttribute("rel") ?? "", `${where}: 새 창이 이 쪽을 건드리지 못해요`).toContain("noopener");
      }

      // 근거 줄도 서버가 보낸 첫 HTML에 있어야 해요.
      const noScript = await openWithoutScript(browser, page, page.url());
      try {
        expect
          .soft(await noScript.locator(`main ${SOURCE_LINE}`).count(), `${site.path}: 스크립트 없이도 근거 줄 수가 같아요`)
          .toBe(count);
      } finally {
        await noScript.context().close();
      }
    });
  }
  if (lineCount === 0) {
    warn(testInfo, "근거 줄이 있는 쪽이 아직 없어 근거 줄 검사는 돌지 않았어요. 바닥글의 출처 표기만 봤어요");
  }
});
