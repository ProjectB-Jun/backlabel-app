import { expect, test } from "@playwright/test";
import { pillHrefs } from "@/app/tray-view";
import { BOTTLE_COPY, SITE_COPY } from "@/lib/copy";
import { sampleShelf } from "./data/make-shelf";
import { sampleTray } from "./data/make-tray";

// 맨 위의 두 칸: 처음 온 사람도 뒷면과 꿀꺽이 있다는 것을 알고, 오간 뒤에는 뒤로 가기 한 번에 앞 화면으로 돌아와요.

const { back, pills, label } = SITE_COPY.sides;
const slug = sampleShelf().entries.find(({ name }) => name === "오보록")!.slug;

test("뒷면이 먼저 나오고, 두 칸으로 오가요. 뒤로 가기는 한 번에 앞 화면으로 가요", async ({ page }) => {
  // 약통이 있는 쪽을 여러 번 그려요.
  test.setTimeout(test.info().project.timeout * 4);
  const sides = page.getByRole("navigation", { name: label });
  const shelf = page.locator(".bl-shelf");
  const tray = page.locator(".bl-spread");
  await page.goto("/");
  await expect(shelf).toBeVisible();
  await expect(sides.locator("[aria-current]")).toContainText(back.about);
  await sides.getByRole("link", { name: pills.name }).tap();
  await expect(tray).toBeVisible();
  await expect(page).toHaveURL(/\/pills$/);
  await expect(sides.locator("[aria-current]")).toContainText(pills.about);
  await page.goBack();
  await expect(shelf).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/$/);

  // 안쪽 화면에서는 지금 있는 쪽에 돌아갈 곳이 적혀 있어요.
  await page.goto(`/brand/${slug}`);
  await sides.getByRole("link", { name: back.up }).tap();
  await expect(shelf).toBeVisible();
  await page.goBack();
  await expect(page.locator(".bl-stage")).toBeVisible();

  // 꿀꺽의 안쪽 화면에 있다가 다른 쪽에 다녀와도, 주소와 화면이 함께 돌아와요.
  await page.goto("/pills");
  await tray.getByRole("link").first().tap();
  await expect(page).toHaveURL(/\/pill\/\d+$/);
  await expect(sides.getByRole("link", { name: pills.up })).toBeVisible();
  await sides.getByRole("link", { name: back.name }).tap();
  await expect(shelf).toBeVisible();
  await page.goBack();
  await expect(page.locator(".bl-fit")).toBeVisible();
  await expect(shelf).toHaveCount(0);
  await page.goBack();
  await expect(tray).toBeVisible();
});

test("브랜드 화면에서 기록으로 내려갔다가 꿀꺽에 다녀와도 뒤로 가기 한 번이면 돌아와요", async ({ page }) => {
  test.setTimeout(test.info().project.timeout * 4);
  const brand = sampleShelf().entries.find(({ name }) => name === "느루핀")!;
  const ways = [
    page.getByRole("navigation", { name: label }).getByRole("link", { name: pills.name }),
    page.getByRole("link", { name: BOTTLE_COPY.openPill }).first(),
  ];
  for (const way of ways) {
    await page.goto(`/brand/${brand.slug}`);
    await page.locator(".bl-digest a").first().tap();
    await expect(page).toHaveURL(/#./);
    await way.tap();
    await expect(page).toHaveURL(/\/pills?(\/\d+)?$/);
    await expect(page.locator(".bl-stage")).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("느루핀");
    await expect(page.locator(".bl-stage")).toBeVisible();
  }
});

test("알을 찾은 약통과 브랜드 화면에서 이 알 대 보기로 꿀꺽에 가요. 못 찾은 이름에는 단추가 없어요", async ({ page }) => {
  // 약통이 있는 쪽을 네 번 그려요.
  test.setTimeout(test.info().project.timeout * 4);
  const hrefs = pillHrefs(sampleTray());
  const open = page.getByRole("link", { name: BOTTLE_COPY.openPill });
  const bar = page.locator(".bl-bar");
  await page.goto("/");
  await expect(page.locator(".bl-shelf[data-ready] canvas")).toHaveCount(1, { timeout: 15_000 });
  for (const name of ["오보록", "느루핀"]) {
    await page.locator(".bl-shelf__cell", { hasText: name }).tap();
    await expect(bar.locator(".bl-bar__name")).toHaveText(name);
    await expect(open).toHaveCount(hrefs.has(name) ? 1 : 0);
  }
  await open.tap();
  await expect(page).toHaveURL(new RegExp(`${hrefs.get("느루핀")}$`));
  await expect(page.locator(".bl-fit")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".bl-shelf")).toBeVisible();

  const brand = sampleShelf().entries.find(({ name }) => name === "느루핀")!;
  await page.goto(`/brand/${brand.slug}`);
  await open.first().tap();
  await expect(page).toHaveURL(new RegExp(`${hrefs.get("느루핀")}$`));
  await page.goto(`/brand/${slug}`);
  await expect(page.locator(".bl-stage")).toBeVisible();
  await expect(open).toHaveCount(0);
});

test("두 칸은 폭 320에서도 글이 잘리지 않고, 첫 화면에 약통 한 줄이 다 보여요", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone-390", "폭을 직접 정해서 한 번만 돌려요");
  // 약통이 있는 쪽을 여덟 번 그려요.
  test.setTimeout(testInfo.project.timeout * 8);
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 640 });
    for (const path of ["/", `/brand/${slug}`]) {
      await page.goto(path);
      // 통을 그린 뒤에 소리 단추가 사이트 이름과 같은 줄에 나와요.
      await expect(page.getByRole("button", { name: BOTTLE_COPY.muteSound })).toBeVisible({ timeout: 15_000 });
      const seen = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const halves = [...document.querySelectorAll(".bl-switch > a")].map((half) => half.getBoundingClientRect().width);
        // 글 한 줄의 높이보다 크면 두 줄로 나뉜 거예요.
        const wrapped = [...document.querySelectorAll(".bl-switch b, .bl-switch small")].filter((text) => text.getBoundingClientRect().height > 24 || text.scrollWidth > text.clientWidth + 1);
        const bar = document.querySelector(".bl-bar");
        return {
          name: rect(".bl-header__inner").height,
          halves,
          wrapped: wrapped.map((text) => text.textContent),
          first: document.querySelector(".bl-shelf__list > li")?.getBoundingClientRect().bottom ?? 0,
          bar: bar?.getBoundingClientRect().top ?? innerHeight,
          note: rect("[data-sample]").height,
        };
      });
      const where = `${path} 폭 ${width}`;
      expect.soft(seen.name, `${where}: 사이트 이름 줄의 높이`).toBeLessThanOrEqual(45);
      expect.soft(Math.abs(seen.halves[0] - seen.halves[1]), `${where}: 두 칸의 폭`).toBeLessThanOrEqual(1);
      expect.soft(seen.wrapped, `${where}: 두 줄이 되거나 잘린 글`).toEqual([]);
      // 배포한 화면에는 예시 자료라는 줄이 없어서, 그 높이를 빼고 봐요.
      expect.soft(seen.first - seen.note, `${where}: 약통 첫 줄의 아래 끝`).toBeLessThanOrEqual(seen.bar);
    }
  }
});
