import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { pillItems } from "@/app/tray-view";
import { MY_PILL, PICKED } from "@/components/pill/stored";
import { TRAY_COPY } from "@/lib/copy";
import { pillsCode } from "@/lib/pill";
import { sampleShelf } from "./data/make-shelf";
import { sampleTray } from "./data/make-tray";

// 컴퓨터 폭에서 여는 화면. 글은 640px로 가운데에 있고, 아래 막대는 화면 끝에서 끝까지 이어져요.

const items = pillItems(sampleTray(), sampleShelf());
const pills = ["20990000002002", "20990000002001"].map((no) => items.find(({ reportNo }) => reportNo === no)!);
const [, heavy] = pills;
const code = pillsCode(pills);
const MEASURE = 640;

/** 화면마다 글과 같은 폭이어야 하는 덩어리. 있는 것만 재요. */
const COLUMNS = [".bl-header__inner", ".bl-switch", "main h1", ".bl-kinds", ".bl-pager", ".bl-foot", ".bl-fit", ".bl-mine", ".bl-ask", ".bl-ask > .bl-tray", ".bl-section", ".bl-bar__inner"];

/** `bar`는 아래 막대가 꼭 있는 화면, `flat`은 3D 통이 없는 화면이에요. */
const SCREENS = [
  { name: "home", path: "/", bar: false, flat: false },
  { name: "brand", path: `/brand/${sampleShelf().entries[0].slug}`, bar: false, flat: false },
  { name: "pills", path: "/pills", bar: true, flat: true },
  { name: "pill", path: `/pill/${heavy.reportNo}`, bar: true, flat: true },
  { name: "my-pill", path: "/my-pill", bar: true, flat: true },
  { name: "send", path: "/ask", bar: false, flat: true },
  { name: "ask", path: `/ask/${code}`, bar: false, flat: true },
  { name: "answer", path: `/answer/${code}#yn`, bar: false, flat: true },
  { name: "how", path: "/how", bar: false, flat: true },
  { name: "draw", path: "/draw", bar: false, flat: true },
] as const;

for (const width of [1280, 1920]) {
  test(`폭 ${width}에서 막대는 화면 끝까지 닿고, 글과 쟁반과 막대의 왼쪽 끝이 같아요`, async ({ browser, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "phone-390", "컴퓨터 화면을 따로 만들어서 한 번만 돌려요");
    test.setTimeout(testInfo.project.timeout * 4);
    const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, isMobile: false, hasTouch: false, locale: "ko-KR" });
    const page = await context.newPage();
    await page.addInitScript(
      ([ids, mine]) => {
        localStorage.setItem(ids.key, ids.value);
        localStorage.setItem(mine.key, mine.value);
      },
      [
        { key: PICKED.key, value: JSON.stringify(pills.map(({ reportNo }) => reportNo)) },
        { key: MY_PILL.key, value: JSON.stringify({ length: 18, width: 8.5 }) },
      ] as const,
    );
    for (const { name, path, bar, flat } of SCREENS) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const found = await page.evaluate(
        ({ columns, measure }) => {
          const room = document.documentElement.clientWidth;
          const wrong = columns.flatMap((selector) =>
            [...document.querySelectorAll(selector)].flatMap((el) => {
              const { left, width: wide } = el.getBoundingClientRect();
              if (wide === 0) return [];
              // 제목은 글의 길이만큼만 넓을 수 있어서 왼쪽 끝만 봐요.
              const off = Math.abs(left - (room - measure) / 2) > 1 || (selector !== "main h1" && Math.abs(wide - measure) > 1);
              return off ? [`${selector}: 왼쪽 ${Math.round(left)}, 폭 ${Math.round(wide)}`] : [];
            }),
          );
          const box = document.querySelector("main > .bl-bar")?.getBoundingClientRect();
          // 막대는 화면의 맨 아래에 붙고, 글이 그보다 먼저 끝나면 글의 끝에 붙어요. 그 아래는 바닥글이에요.
          const end = Math.min(innerHeight, document.querySelector("main")!.getBoundingClientRect().bottom);
          const bottom = box ? { left: Math.round(box.left), right: Math.round(room - box.right), floor: Math.round(end - box.bottom) } : null;
          return { spill: document.documentElement.scrollWidth - room, wrong, bottom };
        },
        { columns: COLUMNS, measure: MEASURE },
      );
      expect.soft(found.spill, `${path} 넘친 픽셀 수`).toBeLessThanOrEqual(0);
      expect.soft(found.wrong, `${path} 자리가 다른 덩어리`).toEqual([]);
      if (bar) expect.soft(found.bottom, `${path} 막대가 화면 끝에서 떨어진 픽셀 수`).toEqual({ left: 0, right: 0, floor: 0 });
      // 3D 통이 있는 화면은 이 시험 환경에서 사진을 찍다가 멈추는 일이 있어서, 자리만 재요.
      if (!flat) continue;
      await page.screenshot({ path: join(process.cwd(), "e2e-screens", "widths", `${name}-${width}.png`) });
    }

    // 종류는 줄을 바꿔 모두 보이고, 화살표가 없어요.
    await page.goto("/pills");
    const kinds = page.getByRole("navigation", { name: TRAY_COPY.board.kindLabel });
    await expect(kinds.locator("button:visible")).toHaveCount(0);
    const row = await kinds.locator(".bl-kinds__row").evaluate((el) => ({ hidden: el.scrollWidth - el.clientWidth, wrap: getComputedStyle(el).flexWrap }));
    expect(row).toEqual({ hidden: 0, wrap: "wrap" });
    await context.close();
  });
}
