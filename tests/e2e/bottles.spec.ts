import { expect, test, type Page } from "@playwright/test";
import { BOTTLE_COPY, BRAND_COPY, HOME_COPY, SITE_COPY } from "@/lib/copy";
import { sampleShelf } from "./data/make-shelf";
import { expectSameLanding, landedOn, openWithoutScript } from "./support/browser";

// 약통: 통을 누르면 돌아가고, 아래 막대에서 그 이름의 기록 화면으로 가요. 3D를 그리지 못하는
// 기기에서는 통 대신 글자가 보이고, 누르면 바로 기록 화면으로 가요.

const shelf = sampleShelf();
const entry = (name: string) => shelf.entries.find((item) => item.name === name)!;
const cell = (page: Page, name: string) => page.locator(".bl-shelf__cell", { hasText: name });
const ready = (page: Page, block: "shelf" | "stage") => expect(page.locator(`.bl-${block}[data-ready] canvas`)).toHaveCount(1, { timeout: 15_000 });

test("통을 누르면 돌아가고, 막대에서 기록 화면으로 가요", async ({ page }) => {
  // 약통이 있는 쪽을 세 번 그려요. 그래픽 장치가 없는 CI에서는 한 번 그리는 데 몇 초씩 걸려요.
  test.setTimeout(test.info().project.timeout * 3);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await ready(page, "shelf");

  await cell(page, "오보록").tap();
  await expect(cell(page, "오보록")).toHaveAttribute("aria-pressed", "true");
  // 같은 회사의 통이 함께 돌아요.
  await expect(cell(page, "끄덕담")).toHaveAttribute("aria-pressed", "true");
  await expect(cell(page, "모도리온")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".bl-bar")).toContainText(entry("오보록").makers[0].name);
  expect(new URL(page.url()).pathname).toBe("/");

  await page.getByRole("link", { name: BOTTLE_COPY.openRecord }).tap();
  await page.waitForURL(`**/brand/${entry("오보록").slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("오보록");
  await ready(page, "stage");
  await page.getByRole("button", { name: BOTTLE_COPY.turn }).tap();

  await page.getByRole("link", { name: SITE_COPY.sides.back.up }).tap();
  await ready(page, "shelf");
  expect(errors).toEqual([]);
});

test("소리는 켜진 채로 시작하고, 통을 누르면 나요. 끄면 다시 열어도 나지 않아요", async ({ page }) => {
  test.setTimeout(test.info().project.timeout * 2);
  // 소리를 들을 수는 없어서, 시작한 소리의 수를 세요.
  await page.addInitScript(() => {
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...rest: [number?]) {
      document.documentElement.dataset.sounds = String(Number(document.documentElement.dataset.sounds ?? 0) + 1);
      return Reflect.apply(original, this, rest);
    };
  });
  const sounds = () => page.evaluate(() => Number(document.documentElement.dataset.sounds ?? 0));
  await page.goto("/");
  await ready(page, "shelf");
  await cell(page, "모도리온").tap();
  await expect.poll(sounds).toBeGreaterThan(5);

  await page.getByRole("button", { name: BOTTLE_COPY.muteSound }).tap();
  await expect(page.getByRole("button", { name: BOTTLE_COPY.playSound })).toBeVisible();
  await page.reload();
  await ready(page, "shelf");
  await expect(page.getByRole("button", { name: BOTTLE_COPY.playSound })).toBeVisible();
  await cell(page, "모도리온").tap();
  await expect(cell(page, "모도리온")).toHaveAttribute("aria-pressed", "true");
  expect(await sounds()).toBe(0);
});

test("통 바로 아래의 답은 첫 화면에 보이고, 누르면 그 기록으로 내려가요", async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 640 });
  await page.goto(`/brand/${entry("오보록").slug}`);
  // 배포한 화면에는 예시 자료라는 줄이 없어서, 그 높이를 빼고 봐요.
  const note = (await page.locator("[data-sample]").boundingBox())!;
  const title = (await page.locator(".bl-digest__title").boundingBox())!;
  expect(title.y + title.height - note.height).toBeLessThanOrEqual(640);

  const [recall] = entry("오보록").makers[0].recalls.found;
  const link = page.locator(".bl-digest a").first();
  await link.tap();
  const record = await landedOn(page);
  await expect(record).toContainText(recall.reason!);
  await expect(record.getByRole("heading")).toBeInViewport();
  await expectSameLanding(page, link, record);
});

test("통을 그리는 동안에는 글자가 번쩍이지 않게 빈 책상만 보이고, 스크립트가 없으면 글자가 보여요", async ({ page, browser }) => {
  // 3D 파일을 붙잡아 두고 기다리는 화면을 봐요.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes("WebGLRenderer")) await held;
    await route.fulfill({ response, body });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const name = cell(page, "오보록").locator("span").first();
  await expect(name).toHaveCSS("opacity", "0");
  release();
  await ready(page, "shelf");
  await expect(name).toHaveCSS("opacity", "0");

  const plain = await openWithoutScript(browser, page, page.url());
  await expect(cell(plain, "오보록").locator("span").first()).toHaveCSS("opacity", "1");
  await plain.context().close();
});

test("스크립트 파일을 받지 못해도 5초 뒤에는 책상이 사라지고 글자가 보여요", async ({ page, browser }) => {
  const read = async (reducedMotion: "reduce" | "no-preference") => {
    const context = await browser.newContext({ viewport: page.viewportSize(), locale: "ko-KR", reducedMotion });
    const cut = await context.newPage();
    await cut.route(/\.js(\?|$)/, (route) => route.abort());
    await cut.goto("/", { waitUntil: "domcontentloaded" });
    const name = cell(cut, "오보록").locator("span").first();
    const desk = () => cut.locator(".bl-shelf__list > li").first().evaluate((li) => getComputedStyle(li, "::before").opacity);
    await expect(name).toHaveCSS("opacity", "0");
    expect(await desk()).toBe("1");
    await expect(name).toHaveCSS("opacity", "1", { timeout: 10_000 });
    await expect.poll(desk).toBe("0");
    await context.close();
  };
  await Promise.all([read("no-preference"), read("reduce")]);
});

test("3D를 그리지 못해도 이름, 회사, 기록을 읽고 기록 화면으로 가요", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".bl-shelf canvas")).toHaveCount(0);
  await expect(cell(page, "모도리온")).toContainText(entry("모도리온").makers[0].name);
  // 돌릴 통이 없으니 통을 돌리라고 하지 않아요.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HOME_COPY.flat.title);
  await expect(page.locator(".bl-intro")).not.toContainText("통을");

  await cell(page, "모도리온").tap();
  await page.waitForURL(`**/brand/${entry("모도리온").slug}`);
  await expect(page.locator(".bl-stage__text")).toContainText(entry("모도리온").makers[0].name);
  await expect(page.locator(".bl-stage__text")).toBeVisible();
});

test("제품 목록을 누르면 가장 최근 제품의 함량과 먹는 방법이 바로 보여요", async ({ page }) => {
  const [maker] = entry("옴폭담").makers;
  const [product] = maker.products;
  await page.goto(`/brand/${entry("옴폭담").slug}`);
  const list = page.locator("details").filter({ has: page.locator(".bl-products") }).filter({ hasText: product.name }).first();
  const amount = list.locator(".bl-amounts li").first();
  await expect(amount).toBeHidden();
  await list.locator("summary").first().tap();
  await expect(amount).toBeVisible();
  await expect(amount).toContainText(product.amounts![0].name);
  await expect(amount).toContainText(product.amounts![0].amount);
  await expect(list.getByText(product.intake!).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("접어 둔 회사는 눌러서 펼쳐요", async ({ page }) => {
  await page.goto(`/brand/${entry("옴폭담").slug}`);
  // 앞의 세 곳과 찾은 기록이 있는 곳은 펼쳐 두고, 나머지만 접어요.
  const folded = entry("옴폭담").makers.slice(3).filter(({ recalls, penalties }) => recalls.found.length + penalties.found.length === 0);
  const last = folded.at(-1)!;
  const more = page.locator("details", { hasText: last.name }).filter({ hasText: BRAND_COPY.makers.more(folded.length) });
  await expect(more.getByText(last.name)).toBeHidden();
  await more.locator("summary").tap();
  await expect(more.getByText(last.name)).toBeVisible();
});
