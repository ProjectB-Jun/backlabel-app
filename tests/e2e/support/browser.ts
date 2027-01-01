import { expect, type Browser, type Locator, type Page } from "@playwright/test";

/**
 * 스크립트를 끈 새 창에서 주소를 열어요. 서버가 보낸 첫 HTML만으로 그린 화면이에요.
 * 다 쓰면 `await noScript.context().close()`로 닫아요.
 */
export async function openWithoutScript(browser: Browser, page: Page, absoluteUrl: string): Promise<Page> {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: page.viewportSize(),
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
  });
  const noScript = await context.newPage();
  await noScript.goto(absoluteUrl);
  return noScript;
}

/**
 * 같은 화면의 자리로 내려간 뒤, 주소의 `#`가 가리키는 칸. `Link`로 내려가면 브라우저가 `:target`을 바꾸지 않아서
 * 주소를 읽어 찾아요.
 */
export async function landedOn(page: Page): Promise<Locator> {
  await expect(page).toHaveURL(/#./);
  return page.locator(`[id="${decodeURIComponent(new URL(page.url()).hash.slice(1))}"]`);
}

/** 맨 위로 올라왔다가 같은 링크를 한 번 더 눌러도, 처음 내려간 자리로 다시 가는지 봐요. */
export async function expectSameLanding(page: Page, link: Locator, spot: Locator): Promise<void> {
  const top = async () => (await spot.boundingBox())!.y;
  const first = await top();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(async () => (await top()) - first).toBeGreaterThan(100);
  await link.tap();
  await expect.poll(async () => Math.abs((await top()) - first)).toBeLessThanOrEqual(2);
}

/** 줄바꿈과 겹친 공백을 하나로 모아요. 두 화면의 글을 견줄 때 써요. */
export function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** 화면에 보이는 글을 줄 단위로. 빈 줄은 빼요. */
export function visibleLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => squash(line))
    .filter((line) => line !== "");
}
