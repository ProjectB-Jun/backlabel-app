import type { Browser, Page } from "@playwright/test";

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
