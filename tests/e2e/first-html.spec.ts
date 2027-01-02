import { expect, test } from "@playwright/test";
import { answerFacts, pillItems } from "@/app/tray-view";
import { BOTTLE_COPY, TRAY_COPY, aboutSize } from "@/lib/copy";
import { sampleShelf } from "./data/make-shelf";
import { sampleTray } from "./data/make-tray";
import { openWithoutScript, squash } from "./support/browser";
import { sitePages } from "./support/pages";

// 첫 주소: 아무것도 입력하거나 누르지 않아도, 서버가 보낸 첫 HTML에 화면 내용이 다 들어 있는지 봐요.
// 스크립트를 돌리지 않는 검색엔진과 공유 미리보기도 같은 내용을 읽게 하려는 거예요.

test("쪽마다 응답이 200이고 HTML이에요", async ({ request }) => {
  for (const page of await sitePages(request)) {
    const response = await request.get(page.path);
    expect.soft(response.status(), `${page.path} 응답 코드`).toBe(200);
    expect.soft(response.headers()["content-type"] ?? "", `${page.path} 내용 종류`).toContain("text/html");
    const html = await response.text();
    expect.soft(html, `${page.path}: 첫 HTML에 <main>이 있어요`).toMatch(/<main[\s>]/);
  }
});

test("입력 없이 연 첫 화면과 쪽마다, 스크립트 없이 받은 화면에 내용이 다 있어요", async ({ page, browser, request }) => {
  for (const site of await sitePages(request)) {
    await test.step(site.path, async () => {
      const response = await page.goto(site.path);
      expect(response?.status(), `${site.path} 응답 코드`).toBe(200);
      await page.waitForLoadState("networkidle");
      const withScript = squash(await page.locator("main").innerText());

      const noScript = await openWithoutScript(browser, page, page.url());
      try {
        const main = noScript.locator("main");
        await expect(main, `${site.path}: 스크립트 없이도 본문이 있어요`).toHaveCount(1);
        const withoutScript = squash(await main.innerText());
        expect.soft(withoutScript, `${site.path}: 스크립트 없이도 본문 글이 있어요`).not.toBe("");
        expect
          .soft(await noScript.locator("h1").count(), `${site.path}: 스크립트 없이도 쪽 제목(h1)이 있어요`)
          .toBeGreaterThanOrEqual(1);
        expect
          .soft(
            await noScript.locator('[data-status="loading"]:visible').count(),
            `${site.path}: 첫 HTML이 불러오는 중 칸에 머물지 않아요`,
          )
          .toBe(0);
        // 스크립트를 돌린 뒤에만 나타나는 글이 있으면, 검색엔진과 공유 미리보기는 그 글을 못 읽어요.
        expect.soft(withoutScript, `${site.path}: 스크립트 없이 본 본문이 스크립트를 돌린 본문과 같아요`).toBe(withScript);
      } finally {
        await noScript.context().close();
      }
    });
  }
});

// 꿀꺽의 핵심 결과: 쟁반의 알마다 길이와 그 알의 화면으로 가는 링크, 알의 화면에 크기와 신고번호와 원본 링크가 첫 HTML에 있어요.
test("꿀꺽: 입력 없이 연 주소에 알과 근거가 그려져요", async ({ page, browser, baseURL }) => {
  const noScript = await openWithoutScript(browser, page, `${baseURL}/pills`);
  try {
    await expect(noScript.getByRole("heading", { level: 1 })).toHaveText(TRAY_COPY.board.pairTitle(2));
    const cells = noScript.locator(".bl-spread li > a");
    await expect(cells).toHaveCount(6);
    for (const cell of await cells.all()) {
      await expect(cell).toContainText(/약 \d+mm/);
      expect(await cell.getAttribute("href")).toMatch(/^\/pill\/2099\d{10}$/);
    }
    await expect(noScript.locator("main")).toContainText(TRAY_COPY.counted.title(1, 5));

    const pill = pillItems(sampleTray(), sampleShelf()).find(({ reportNo }) => reportNo === "20990000002001")!;
    await noScript.goto(`${baseURL}/pill/${pill.reportNo}`);
    const main = noScript.locator("main");
    await expect(noScript.getByRole("heading", { level: 1 })).toHaveText(pill.name);
    for (const text of [aboutSize(pill.length, pill.width), TRAY_COPY.pill.estimate(pill.perDay), pill.company!, pill.reportNo]) await expect(main).toContainText(text);
    expect(await main.locator('a[href^="https://www.genrank.com/"]').count()).toBeGreaterThan(0);
    expect(await main.locator('a[href^="https://www.foodsafetykorea.go.kr/"]').count()).toBeGreaterThan(0);
  } finally {
    await noScript.context().close();
  }
});

// 첫 화면의 핵심 결과: 선반의 칸마다 이름, 회사, 기록이 글자로 있고 기록 화면으로 가는 링크예요.
// 3D 통은 그 위에 얹는 그림이라, 스크립트가 없어도 아래 글자만으로 다 읽혀야 해요.
test("첫 화면: 입력 없이 연 첫 주소에 결과 칸이 그려져요", async ({ page, browser, baseURL }) => {
  const shelf = sampleShelf();
  const noScript = await openWithoutScript(browser, page, `${baseURL}/`);
  try {
    const cells = noScript.locator(".bl-shelf__cell");
    await expect(cells).toHaveCount(9);
    for (const [index, entry] of shelf.entries.filter(({ kind }) => kind === "name").slice(0, 9).entries()) {
      const cell = cells.nth(index);
      await expect(cell).toContainText(entry.name);
      await expect(cell).toContainText(entry.makers[0]?.name ?? BOTTLE_COPY.noCompany);
      expect(await cell.getAttribute("href")).toBe(`/brand/${encodeURIComponent(entry.slug)}`);
      expect((await cell.innerText()).split("\n").filter((line) => line.trim() !== ""), entry.name).toHaveLength(3);
    }
    const source = noScript.locator('.bl-shelf [data-source="genrank"]');
    await expect(source.locator("time")).toHaveAttribute("datetime", shelf.weekStart);
    // 회사, 회수, 행정처분을 찾은 외부 자료도 함께 적어요.
    await expect(source.locator("a[data-external-link]")).toHaveCount(3);
    // AI 답을 센 사실과, 세는 법으로 가는 길도 첫 HTML에 있어요.
    const facts = noScript.locator("#answers");
    const { title, rows, pair } = answerFacts(sampleTray())!;
    await expect(facts.getByRole("heading", { name: title })).toBeVisible();
    for (const { label, value } of rows) await expect(facts.locator("dl > div", { hasText: label })).toContainText(value);
    await expect(facts).toContainText(pair!);
    await expect(facts.locator('a[href="/how#counted"]')).toBeVisible();
    // 순위 목록에는 선반에 없는 이름까지 모두 있어요.
    for (const { name } of shelf.entries) await expect(noScript.locator("main ol")).toContainText(name);
  } finally {
    await noScript.context().close();
  }
});
