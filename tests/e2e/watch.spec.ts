import { expect, test } from "@playwright/test";
import { CHECK_COPY, WATCH_COPY } from "@/lib/copy";
import { sampleShelf } from "./data/make-shelf";
import { expectSameLanding, landedOn } from "./support/browser";

// 결과를 본 뒤 이어서 하는 일: 포장의 제조원과 맞춰 보고, 이름을 지켜봐요.

const entry = sampleShelf().entries.find(({ name }) => name === "느루핀")!;
const STORAGE = "backlabel:v1:watch";

test("제조원을 고르면 그 회사의 답만 펼쳐지고, 기록이 있으면 그 자리로 내려가요", async ({ page }) => {
  await page.goto(`/brand/${entry.slug}`);
  const check = page.locator(".bl-check");
  const [clean, recalled] = [entry.makers.find(({ recalls }) => recalls.found.length === 0)!, entry.makers.find(({ recalls }) => recalls.found.length > 0)!];
  await check.getByText(clean.name, { exact: true }).tap();
  await check.getByText(recalled.name, { exact: true }).tap();
  await expect(check.locator("details[open]")).toHaveCount(1);
  const open = check.getByRole("link", { name: CHECK_COPY.open });
  await open.tap();
  const record = await landedOn(page);
  await expect(record).toContainText(recalled.recalls.found[0].productName);
  await expect(record.getByRole("heading")).toBeInViewport();
  await expectSameLanding(page, open, record);

  // 기록이 없으면 식약처 화면 목록으로 내려가요.
  await check.getByText(CHECK_COPY.other.title).tap();
  const lookup = check.getByRole("link", { name: CHECK_COPY.lookup });
  await lookup.tap();
  await expect(page).toHaveURL(/#official-lookups$/);
  const lookups = page.locator(".bl-lookups#official-lookups");
  await expect(lookups).toBeInViewport();
  await expectSameLanding(page, lookup, lookups);
});

test("지켜본 이름은 첫 화면에 남고, 지난번 본 뒤로 새로 찾은 기록을 알려요", async ({ page }) => {
  const list = page.locator(".bl-section", { hasText: WATCH_COPY.list.title }).first();
  await page.goto("/");
  await expect(list).toContainText(WATCH_COPY.list.empty);

  await page.goto(`/brand/${entry.slug}`);
  await page.getByRole("button", { name: WATCH_COPY.start }).tap();
  await expect(page.getByText(WATCH_COPY.saved)).toBeVisible();
  await page.goto("/");
  await expect(list).toContainText(WATCH_COPY.list.quiet.all);

  // 지난번에 기록 없이 봤던 것으로 바꿔요.
  await page.evaluate(
    ([key, slug]) => window.localStorage.setItem(key, JSON.stringify({ [slug]: [] })),
    [STORAGE, entry.slug],
  );
  await page.reload();
  // 이 이름의 회수는 없고, 회수를 받은 회사와 처분을 받은 회사가 달라요.
  const recalled = entry.makers.filter((maker) => maker.recalls.found.length > 0);
  const punished = entry.makers.filter((maker) => maker.penalties.found.length > 0);
  const recalls = new Set(recalled.flatMap((maker) => maker.recalls.found.map(({ evidence }) => evidence.recordId)));
  const penalties = punished.flatMap((maker) => maker.penalties.found).length;
  const news = `회사 ${recalled.length + punished.length}곳에 회수 ${recalls.size}건, 처분 ${penalties}건`;
  await expect(list).toContainText(WATCH_COPY.found(news));
  await list.getByRole("link", { name: entry.name }).tap();
  await page.waitForURL(`**/brand/${entry.slug}`);
  await expect(page.getByRole("button", { name: WATCH_COPY.stop })).toBeVisible();
  // 그 이름의 화면에서도 같은 말로 알려요.
  await expect(page.locator(".bl-watch").getByRole("status")).toHaveText(WATCH_COPY.found(news));
  await page.goto("/");
  await expect(list).toContainText(WATCH_COPY.list.quiet.all);
});
