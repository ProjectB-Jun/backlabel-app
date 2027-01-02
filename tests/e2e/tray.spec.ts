import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { pillItems } from "@/app/tray-view";
import { compare } from "@/components/pill/compare";
import { ownRecallText } from "@/components/pill/record";
import { MY_PILL, PICKED } from "@/components/pill/stored";
import { ASK_COPY, PHONES_COPY, SITE_COPY, TRAY_COPY, TRAY_STATUS_COPY } from "@/lib/copy";
import { pillsCode } from "@/lib/pill";
import { sampleShelf } from "./data/make-shelf";
import { sampleTray } from "./data/make-tray";

// 꿀꺽: 쟁반에서 알을 골라 그 알의 화면을 열고, 지금 드시는 알과 대 보고, 담아서 보내고, 다른 휴대폰에서 답하고, 답을 받아 약국 카드를 열어요.

const items = pillItems(sampleTray(), sampleShelf());
const [heavy, light] = ["20990000002001", "20990000002002"].map((no) => items.find(({ reportNo }) => reportNo === no)!);
const code = pillsCode([light, heavy]);
/** 화면에서 1mm가 몇 픽셀인지. */
const scaleOf = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--mm")));

const { board, pill: PILL, mine: MINE, bar: BAR } = TRAY_COPY;
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const cellOf = (page: Page, name: string) => page.locator(".bl-spread li > a").filter({ has: page.locator(".bl-spread__name", { hasText: new RegExp(`^${name}$`) }) });
const picked = (page: Page) => page.locator(".bl-picked");

test("그림의 폭은 칸 수 곱하기 1mm예요. 카드로 맞추면 모두 함께 바뀌고 다시 열어도 그대로예요", async ({ page }) => {
  const widthIn = async (path: string, selector: string) => {
    await page.goto(path);
    return (await page.locator(selector).first().boundingBox())!.width;
  };
  const onPill = () => widthIn(`/pill/${heavy.reportNo}`, ".bl-drag .bl-px");
  const cells = Math.round(heavy.length);
  await page.goto("/my-pill");
  const before = await scaleOf(page);
  expect(await onPill()).toBeCloseTo(cells * before, 0);
  await page.goto("/my-pill");
  await page.getByRole("link", { name: TRAY_COPY.scale.open }).tap();
  await expect(page).toHaveURL(/\/how#fit$/);
  await page.locator(".bl-card-fit input").fill("5.5");
  expect(await scaleOf(page)).toBe(5.5);
  // 카드로 맞추고 뒤로 가면 맞추던 화면이에요.
  await page.goBack();
  await expect(title(page)).toHaveText(MINE.title);
  expect(await onPill()).toBeCloseTo(cells * 5.5, 0);
  expect(await widthIn(`/pills`, `a[href="/pill/${heavy.reportNo}"] .bl-px`)).toBeCloseTo(cells * 5.5, 0);
});

test("알을 골라 대 보고, 담고, 보낸 링크를 다른 휴대폰에서 열어 답하고, 답을 다시 받아요", async ({ page, browser, baseURL }) => {
  test.setTimeout(test.info().project.timeout * 2);
  // 쟁반에서 알을 누르면 그 알의 화면이에요.
  await page.goto("/pills");
  await expect(picked(page)).toHaveText(SITE_COPY.picked(0));
  await cellOf(page, light.name).tap();
  await expect(page).toHaveURL(new RegExp(`/pill/${light.reportNo}$`));
  await expect(title(page)).toHaveText(light.name);
  await expect(page.locator(".bl-ghost")).toHaveCount(0);

  // 지금 드시는 알은 따로 여는 화면에서 맞추고, 다 맞추면 보던 알로 돌아와요.
  await page.getByRole("link", { name: PILL.compare }).tap();
  await expect(title(page)).toHaveText(MINE.title);
  await page.getByRole("button", { name: MINE.coins[1].label }).tap();
  await page.getByRole("button", { name: MINE.done }).tap();
  await expect(title(page)).toHaveText(light.name);
  await expect(page.locator(".bl-ghost")).toHaveCount(1);
  await expect(page.locator(".bl-fit [role=status]")).not.toBeEmpty();

  await page.getByRole("button", { name: PILL.pick, exact: true }).tap();
  await expect(picked(page)).toHaveText(SITE_COPY.picked(1));
  // 맞추는 화면에 다녀왔어도 뒤로 가기 한 번이면 쟁반이에요.
  await page.goBack();
  await expect(page).toHaveURL(/\/pills$/);
  await expect(cellOf(page, light.name)).toContainText(board.picked);
  await expect(cellOf(page, heavy.name)).toContainText(board.bigger);

  await cellOf(page, heavy.name).tap();
  await expect(title(page)).toHaveText(heavy.name);
  // 맞춘 알은 다음 알에서도 기억해요.
  await expect(page.locator(".bl-ghost")).toHaveCount(1);
  await page.getByRole("button", { name: PILL.pick, exact: true }).tap();
  await expect(picked(page)).toHaveText(SITE_COPY.picked(2));
  await page.getByRole("link", { name: BAR.ask }).tap();
  await expect(title(page)).toHaveText(ASK_COPY.send.title(2));
  await page.reload();
  await expect(title(page)).toHaveText(ASK_COPY.send.title(2));
  await page.locator(".bl-looks").scrollIntoViewIfNeeded();
  await expect(page.locator(".bl-looks")).toHaveJSProperty("naturalWidth", 1200);
  const sent = await page.getByRole("link", { name: ASK_COPY.send.preview }).getAttribute("href");
  expect(sent).toBe(`/ask/${code}`);

  // 받는 사람은 저장된 것이 없는 다른 휴대폰이에요. 보내기 창이 없는 브라우저라 답은 복사돼요.
  const other = await browser.newContext({ viewport: page.viewportSize(), hasTouch: true, isMobile: true, locale: "ko-KR", permissions: ["clipboard-read", "clipboard-write"] });
  const parent = await other.newPage();
  const requests: string[] = [];
  parent.on("request", (request) => requests.push(request.url()));
  await parent.goto(`${baseURL}${sent}`);
  await expect(parent.getByRole("heading", { level: 1 })).toHaveText(ASK_COPY.ask.title);
  await expect(picked(parent)).toHaveCount(0);
  await parent.getByRole("button", { name: ASK_COPY.ask.yes }).tap();
  await expect(parent.locator(".bl-ask")).toContainText(heavy.name);
  await expect(parent.locator(".bl-ask")).not.toContainText(/회수|처분/);
  await parent.getByRole("button", { name: ASK_COPY.ask.no }).tap();
  await expect(parent.getByRole("heading", { level: 1 })).toHaveText(ASK_COPY.ask.done);
  await parent.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await parent.getByRole("button", { name: ASK_COPY.ask.sendAnswer }).tap();
  await expect(parent.locator(".bl-share")).toContainText(ASK_COPY.send.copied);
  const answer = await parent.evaluate(() => navigator.clipboard.readText());
  expect(new URL(answer).hash).toBe("#yn");
  // 답은 주소의 # 뒤에만 있어서 서버로 가는 요청에는 없어요.
  expect(requests.filter((url) => /#|answer/.test(url))).toEqual([]);
  await other.close();

  await page.goto(answer);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ASK_COPY.answer.title(1));
  const card = page.locator(".bl-pharmacy");
  await expect(card).toContainText(light.reportNo);
  await expect(card).not.toContainText(heavy.reportNo);
  // 이 제품의 회수를 찾아본 결과도 있어요. 부모님 화면에는 없었어요.
  await expect(card).toContainText(`${ownRecallText(light.records)}`);
});

test("움직임 줄이기를 켜면 알이 처음부터 놓여 있어요", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 360, height: 780 } });
  const page = await context.newPage();
  await page.goto(`${baseURL}/pill/${light.reportNo}`);
  const names = await page.locator(".bl-drop").evaluateAll((drops) => drops.map((drop) => getComputedStyle(drop).animationName));
  expect(names.length).toBeGreaterThan(1);
  expect(new Set(names)).toEqual(new Set(["none"]));
  await context.close();
});

test("자료를 읽을 수 없는 링크와 끝이 잘린 링크도 막다른 화면이 아니에요", async ({ page }) => {
  await page.goto(`/ask/${code.slice(0, 20)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ASK_COPY.broken.title);
  await page.getByRole("link", { name: ASK_COPY.broken.action }).tap();
  await expect(page.locator(".bl-spread")).toBeVisible();
  await page.goto(`/answer/${code}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ASK_COPY.answer.waiting);
  expect((await page.goto("/answer/x"))?.status()).toBe(404);
});

test("쟁반에 없는 알, 종류, 쪽의 주소는 쟁반으로 가는 길을 알려 줘요. 담은 알이 없어도 그래요", async ({ page }) => {
  for (const path of ["/pill/20990990000001", "/pill/x", "/pills/ginseng", "/pills/omega3/9", "/pills/a/b/c"]) {
    expect.soft((await page.goto(path))?.status(), path).toBe(404);
    await expect.soft(title(page), path).toHaveText(TRAY_STATUS_COPY.gone.title);
  }
  await page.goto("/ask");
  await expect(title(page)).toHaveText(TRAY_STATUS_COPY.unpicked.title);
  await page.getByRole("main").getByRole("link", { name: TRAY_STATUS_COPY.tray }).tap();
  await expect(page.locator(".bl-spread")).toBeVisible();
});

test("종류와 쪽은 주소에 남아서, 새로 고쳐도 뒤로 가도 그 화면이에요", async ({ page }) => {
  await page.goto("/pills");
  const kinds = page.getByRole("navigation", { name: board.kindLabel });
  await kinds.getByRole("link", { name: TRAY_COPY.kinds.omega3 }).tap();
  await expect(page).toHaveURL(/\/pills\/omega3$/);
  await expect(title(page)).toHaveText(board.kindTitle(TRAY_COPY.kinds.omega3, 6));
  await expect(kinds.locator("[aria-current]")).toContainText(TRAY_COPY.kinds.omega3);
  await page.reload();
  await expect(title(page)).toHaveText(board.kindTitle(TRAY_COPY.kinds.omega3, 6));
  await page.goBack();
  await expect(title(page)).toHaveText(board.pairTitle(2));
  await page.getByRole("link", { name: board.next }).tap();
  await expect(page).toHaveURL(/\/pills\/all\/2$/);
  await expect(page.locator(".bl-spread li")).toHaveCount(items.length - 6);
  await expect(title(page)).toHaveText(board.restTitle(items.length));
  await page.goBack();
  await expect(page.locator(".bl-spread li")).toHaveCount(6);
});

test("종류가 많아 한 줄을 넘쳐도, 고른 종류가 보이고 화살표와 탭 키로 끝까지 가요", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone-390", "폭을 직접 정해서 한 번만 돌려요");
  test.setTimeout(testInfo.project.timeout * 3);
  // 예시 자료에는 종류가 적어서, 칸을 넓혀 실제 자료처럼 넘치게 해요. 스타일 파일에 붙여서 처음 그릴 때부터 그 폭이에요.
  await page.route(/\.css(\?|$)/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: `${await response.text()}\n.bl-kinds .bl-chip { min-width: 190px; }` });
  });
  /** 링크마다 이 줄에서 다 보이는지. 화살표 밑에 있는 것은 보이지 않는 것으로 보고, 어디에 있는지 적어요. */
  const SEEN = "다 보임";
  const seen = () =>
    page.locator(".bl-kinds").evaluate((nav) => {
      const row = nav.querySelector(".bl-kinds__row")!.getBoundingClientRect();
      const [before, after] = ["before", "after"].map((way) => nav.querySelector(`[data-way="${way}"]`)?.getBoundingClientRect());
      const [from, to] = [before?.right ?? row.left, after?.left ?? row.right];
      return [...nav.querySelectorAll("a")].map((link) => {
        const box = link.getBoundingClientRect();
        const at = (x: number) => Math.round(x - row.left);
        return box.left >= from - 1 && box.right <= to + 1 ? "다 보임" : `자리 ${at(box.left)}~${at(box.right)}, 보이는 곳 ${at(from)}~${at(to)}`;
      });
    });
  const arrow = (way: "before" | "after") => page.locator(`.bl-kinds [data-way="${way}"]`);
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/pills");
    await expect(arrow("before"), `폭 ${width}`).toHaveCount(0);
    await expect.poll(async () => (await seen())[0], `폭 ${width} 맨 앞`).toBe(SEEN);
    for (let press = 0; press < 6 && (await arrow("after").count()) > 0; press += 1) {
      await arrow("after").tap();
      await page.waitForTimeout(600);
    }
    await expect(arrow("after"), `폭 ${width} 끝까지`).toHaveCount(0);
    expect((await seen()).at(-1), `폭 ${width} 맨 뒤`).toBe(SEEN);

    // 주소로 바로 열어도 고른 종류가 보이는 자리에서 시작해요.
    for (const [at, kind] of ["omega3", "multi"].entries()) {
      await page.goto(`/pills/${kind}`);
      await expect(page.locator(".bl-kinds [aria-current]")).toContainText(TRAY_COPY.kinds[kind as "omega3" | "multi"]);
      await expect(arrow("before"), `${kind} 폭 ${width}`).toHaveCount(1);
      expect.soft((await seen())[at + 1], `${kind} 폭 ${width}에서 고른 종류`).toBe(SEEN);
    }

    // 탭 키로 옮겨 갈 때마다 줄이 밀려서, 지금 있는 종류가 화살표에 가리지 않아요.
    await page.goto("/pills");
    await page.locator(".bl-kinds a").first().focus();
    for (const at of [1, 2]) {
      await page.keyboard.press("Tab");
      await expect(page.locator(".bl-kinds a").nth(at)).toBeFocused();
      await expect.poll(async () => (await seen())[at], `탭 ${at}, 폭 ${width}`).toBe(SEEN);
    }
  }
});

test("보던 알이 점선 뒤에 옅게 깔리고, 점선을 움직이면 차이가 바로 바뀌어요", async ({ page }) => {
  await page.goto(`/pill/${heavy.reportNo}`);
  await page.getByRole("link", { name: PILL.compare }).tap();
  await expect(title(page)).toHaveText(MINE.title);
  const status = page.locator(".bl-mine__seen [role=status]");
  await expect(status).toHaveText(MINE.before);
  await expect(page.locator(".bl-mine__seen")).toContainText(heavy.name);
  /** 쟁반의 왼쪽 위를 0으로 본 자리. 화면이 조금 내려가도 같아요. */
  const places = () =>
    page.locator(".bl-tray").evaluate((tray) => {
      const from = tray.getBoundingClientRect();
      const [pill, ghost] = [".bl-px", ".bl-ghost"].map((selector) => {
        const { left, top, width, height } = tray.querySelector(selector)!.getBoundingClientRect();
        return { x: left - from.left, y: top - from.top, width, height };
      });
      return { pill, ghost, room: from.width };
    });
  const before = await places();
  for (const length of [12, 30]) {
    await page.getByLabel(MINE.length, { exact: true }).fill(String(length));
    const diff = compare(heavy, { length, width: 8 });
    await expect(status).toHaveText(MINE.versus(TRAY_COPY.list.diff(diff.length, diff.width)));
    const { pill, ghost, room } = await places();
    // 알은 제자리에 있고, 점선만 어림한 실제 크기로 달라져요. 왼쪽 끝과 가운데 높이는 같아요.
    expect(pill).toEqual(before.pill);
    expect(ghost.width).toBeCloseTo(length * (await scaleOf(page)), 0);
    expect(Math.abs(pill.x - ghost.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(pill.y + pill.height / 2 - ghost.y - ghost.height / 2)).toBeLessThanOrEqual(1);
    expect(ghost.x + ghost.width).toBeLessThanOrEqual(room);
  }
  expect(await page.locator(".bl-mine__pair .bl-px").evaluate((art) => getComputedStyle(art).opacity)).toBe("0.4");
  await page.screenshot({ path: join(process.cwd(), "e2e-screens", "first", `my-pill-seen-${test.info().project.name}.png`) });
  // 새로 고쳐도 보던 알이 남고, 다른 탭에서 바로 열면 점선만 있어요.
  await page.reload();
  await expect(status).not.toHaveText(MINE.before);
  const other = await page.context().newPage();
  await other.goto("/my-pill");
  await expect(other.locator(".bl-ghost")).toHaveCount(1);
  await expect(other.locator(".bl-mine__seen")).toHaveCount(0);
  await other.close();
});

/** 알 둘을 담고 지금 드시는 알을 맞춘 브라우저로 만들어요. */
const remember = (page: Page) =>
  page.addInitScript(
    ([ids, mine]) => {
      localStorage.setItem(ids.key, ids.value);
      localStorage.setItem(mine.key, mine.value);
    },
    [
      { key: PICKED.key, value: JSON.stringify([light.reportNo, heavy.reportNo]) },
      { key: MY_PILL.key, value: JSON.stringify({ length: MINE.coins[1].length, width: MINE.coins[1].width }) },
    ] as const,
  );

/** 꿀꺽의 네 화면과, 화면마다 내리지 않아도 보여야 하는 것(할 일과 주된 단추). */
const SCREENS = [
  { name: "pills", path: "/pills", job: ".bl-spread li:nth-child(2) .bl-spread__name" },
  { name: "pill", path: `/pill/${heavy.reportNo}`, job: ".bl-fit__do > :last-child" },
  { name: "my-pill", path: "/my-pill", job: ".bl-mine__line:nth-child(2) input" },
  { name: "send", path: "/ask", job: ".bl-share .bl-action" },
] as const;

// 여러 휴대폰 폭에서 열어 넘침을 보고 사진을 남겨요.
for (const width of [320, 344, 360, 390, 412, 430]) {
  test(`폭 ${width}에서 쟁반 화면들이 가로로 넘치지 않아요`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone-390", "폭을 직접 정해서 한 번만 돌려요");
    test.setTimeout(testInfo.project.timeout * 2);
    await page.setViewportSize({ width, height: 800 });
    await remember(page);
    for (const { name, path } of [...SCREENS, { name: "how", path: "/how" }, { name: "draw", path: "/draw" }, { name: "ask", path: `/ask/${code}` }, { name: "answer", path: `/answer/${code}#yn` }]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} 넘친 픽셀 수`).toBeLessThanOrEqual(0);
      const outside = await page
        .locator("main .bl-px, main .bl-ghost, main button")
        .evaluateAll((all) => all.filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().right > innerWidth + 0.5).length);
      expect.soft(outside, `${path} 화면 밖으로 나간 그림과 단추`).toBe(0);
      // 이름과 담은 알의 수가 한 줄에 들어가요.
      expect.soft((await page.locator(".bl-header__inner").boundingBox())!.height, `${path} 사이트 이름 줄의 높이`).toBeLessThanOrEqual(45);
      await page.screenshot({ path: join(process.cwd(), "e2e-screens", "widths", `${name}-${width}.png`), fullPage: true });
    }
  });
}

test("휴대폰 폭마다 보는 화면에 틀이 네 개씩 있어요", async ({ page }) => {
  await page.goto("/phones");
  await expect(title(page)).toHaveText(PHONES_COPY.title);
  await expect(page.locator("iframe")).toHaveCount(16);
});

test("화면마다 할 일과 주된 단추가 내리지 않아도 보여요", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone-390", "크기를 직접 정해서 한 번만 돌려요");
  test.setTimeout(testInfo.project.timeout * 4);
  await remember(page);
  for (const [width, height] of [[390, 844], [360, 640]]) {
    await page.setViewportSize({ width, height });
    for (const { name, path, job } of SCREENS) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const { bottom, floor, note } = await page.evaluate((selector) => {
        const rect = (query: string) => document.querySelector(query)?.getBoundingClientRect();
        return { bottom: rect(selector)!.bottom, floor: rect(".bl-bar")?.top ?? innerHeight, note: rect("[data-sample]")?.height ?? 0 };
      }, job);
      // 배포한 화면에는 예시 자료라는 줄이 없어서, 그 높이를 빼고 봐요.
      expect.soft(Math.round(bottom - note), `${path} ${width}×${height}`).toBeLessThanOrEqual(Math.round(floor));
      await page.screenshot({ path: join(process.cwd(), "e2e-screens", "first", `${name}-${width}x${height}.png`) });
    }
  }
});

// 눈으로 보던 것을 수로 확인해요: 겹침, 가려짐, 어긋난 점선.
test("쟁반의 알은 자기 칸 안에 있고, 알의 화면에서는 동전과 겹치지 않아요. 점선은 첫 알에 맞춰 놓여요", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone-390", "폭을 직접 정해서 한 번만 돌려요");
  // 열여섯 번 열어요.
  test.setTimeout(testInfo.project.timeout * 6);
  await remember(page);
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/pills", "/pills/all/2", `/pill/${light.reportNo}`, `/pill/${heavy.reportNo}`]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const problems = await page.evaluate(async () => {
        // 알이 떨어지는 움직임이 끝난 뒤의 자리를 재요.
        await Promise.all([...document.querySelectorAll(".bl-drop")].flatMap((drop) => drop.getAnimations()).map(({ finished }) => finished));
        const found: string[] = [];
        const rect = (el: Element) => el.getBoundingClientRect();
        const all = (selector: string, from: ParentNode = document) => [...from.querySelectorAll(selector)];
        const cross = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const inside = (a: DOMRect, b: DOMRect) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
        const at = (box: DOMRect) => `${Math.round(box.left)},${Math.round(box.top)} ~ ${Math.round(box.right)},${Math.round(box.bottom)}`;

        for (const cell of all(".bl-spread li")) {
          const name = cell.querySelector(".bl-spread__name")!.textContent;
          const art = rect(cell.querySelector(".bl-px")!);
          if (!inside(art, rect(cell))) found.push(`칸 밖으로 나간 알 ${name}: ${at(art)}`);
          for (const text of all("b, mark, .bl-spread__name, small", cell)) {
            if (cross(rect(text), art)) found.push(`글이 알을 가림: ${name}`);
            if (!inside(rect(text), rect(cell))) found.push(`칸 밖으로 나간 글 ${name}: ${text.textContent}`);
          }
        }
        const spots = all(".bl-tray .bl-spot");
        if (spots.length > 0) {
          const tray = rect(document.querySelector(".bl-tray")!);
          const [coin, ...pills] = spots.map((spot) => rect(spot));
          for (const box of [coin, ...pills]) if (!inside(box, tray)) found.push(`쟁반 밖의 그림 ${at(box)}`);
          for (const box of pills) if (cross(box, coin)) found.push(`동전과 겹친 알 ${at(box)}, 동전 ${at(coin)}`);
          const art = rect(document.querySelector(".bl-over .bl-px")!);
          const ghost = rect(document.querySelector(".bl-ghost")!);
          if (Math.abs(art.left - ghost.left) > 1 || Math.abs(art.top + art.bottom - ghost.top - ghost.bottom) > 2) found.push(`점선이 어긋남 ${at(ghost)}, 알 ${at(art)}`);
        }
        const bar = rect(document.querySelector(".bl-bar")!);
        if (Math.abs(bar.bottom - innerHeight) > 1 || bar.width < innerWidth - 1) found.push(`막대가 화면 아래에 붙지 않음 ${at(bar)}`);
        const heading = rect(document.querySelector("h1")!);
        if (heading.height > 150) found.push(`제목이 네 줄을 넘음 ${heading.height}`);
        return found;
      });
      expect.soft(problems, `${path} 폭 ${width}`).toEqual([]);
    }
  }
});
