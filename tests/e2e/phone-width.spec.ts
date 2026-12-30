import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { MISSING_PATH, sitePages, toSitePage, type SitePage } from "./support/pages";

// 휴대폰 폭 화면 시험. playwright.config.ts의 두 화면(폭 360, 390)에서 각각 돌아요.
//
// 쪽마다 화면 사진을 e2e-screens/<화면 이름>/<쪽 이름>.png로 남기고, GitHub Actions가 PR마다
// phone-screens라는 이름으로 올려 둬요. 그다음 가로로 넘친 곳과 잘린 곳을 찾아요.
// - 넘침: 문서가 화면 폭보다 넓거나, 어떤 요소가 화면 왼쪽이나 오른쪽 밖으로 나감
// - 잘림: 넘친 내용을 숨기게 둔 요소(overflow: hidden, clip) 안에서 글이나 내용이 가려짐
// 일부러 가로로 밀어 보게 만든 칸(overflow-x: auto, scroll) 안의 요소와 화면 읽기 도구
// 전용 글(.bl-visually-hidden)은 빼요.

interface LayoutScan {
  overflowX: number;
  outside: string[];
  clipped: string[];
}

/** 브라우저 안에서 돌아요. 바깥 변수를 쓰지 않아요. */
function scanLayout(): LayoutScan {
  const root = document.documentElement;
  const width = root.clientWidth;

  const describe = (el: Element): string => {
    const className = typeof el.className === "string" ? el.className.trim() : "";
    const classes = className ? `.${className.split(/\s+/).join(".")}` : "";
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
    return `${el.tagName.toLowerCase()}${classes}${text ? ` "${text}"` : ""}`;
  };

  const insideScroller = (el: Element): boolean => {
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const overflowX = getComputedStyle(parent).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") return true;
    }
    return false;
  };

  const outside: string[] = [];
  const clipped: string[] = [];
  for (const el of Array.from(document.body.querySelectorAll("*"))) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
    if (el.closest(".bl-visually-hidden")) continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    if (!insideScroller(el) && (rect.right > width + 0.5 || rect.left < -0.5)) {
      outside.push(`${describe(el)}: 가로 ${Math.round(rect.left)}~${Math.round(rect.right)}px, 화면 폭 ${width}px`);
    }
    const hidesX = style.overflowX === "hidden" || style.overflowX === "clip";
    const hidesY = style.overflowY === "hidden" || style.overflowY === "clip";
    if ((hidesX && el.scrollWidth > el.clientWidth + 1) || (hidesY && el.scrollHeight > el.clientHeight + 1)) {
      clipped.push(`${describe(el)}: 내용 ${el.scrollWidth}x${el.scrollHeight}px, 보이는 칸 ${el.clientWidth}x${el.clientHeight}px`);
    }
  }
  return { overflowX: root.scrollWidth - width, outside, clipped };
}

test("휴대폰 폭에서 쪽마다 가로로 넘치거나 잘린 곳이 없어요", async ({ page, request }, testInfo) => {
  const pages: Array<SitePage & { status: number }> = [
    ...(await sitePages(request)).map((p) => ({ ...p, status: 200 })),
    { ...toSitePage(MISSING_PATH), name: "not-found", status: 404 },
  ];

  for (const site of pages) {
    await test.step(site.path, async () => {
      const response = await page.goto(site.path);
      expect(response?.status(), `${site.path} 응답 코드`).toBe(site.status);
      await page.waitForLoadState("networkidle");

      await page.screenshot({
        path: join(process.cwd(), "e2e-screens", testInfo.project.name, `${site.name}.png`),
        fullPage: true,
      });

      const scan = await page.evaluate(scanLayout);
      expect.soft(scan.overflowX, `${site.path}: 가로로 넘친 픽셀 수`).toBeLessThanOrEqual(0);
      expect.soft(scan.outside, `${site.path}: 화면 밖으로 나간 요소`).toEqual([]);
      expect.soft(scan.clipped, `${site.path}: 내용이 잘린 요소`).toEqual([]);
    });
  }
});

/** 누르는 곳마다 실제로 눌리는 높이. 눈에 보이는 글자가 아니라, 그 자리를 눌렀을 때 받는 요소로 재요. */
function scanTaps(least: number): string[] {
  for (const details of Array.from(document.querySelectorAll("details"))) details.open = true;
  const small: string[] = [];
  for (const el of Array.from(document.querySelectorAll("a, button, summary"))) {
    if (el.closest(".bl-visually-hidden") || el.getClientRects().length === 0) continue;
    if (el.getBoundingClientRect().height >= least) continue;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    const [first] = Array.from(el.getClientRects());
    const x = first.left + Math.min(first.width / 2, 40);
    const y = first.top + first.height / 2;
    const hits = (at: number) => {
      const target = document.elementFromPoint(x, at);
      return target !== null && (target === el || el.contains(target));
    };
    let height = 1;
    for (let at = y - 1; hits(at); at -= 1) height += 1;
    for (let at = y + 1; hits(at); at += 1) height += 1;
    if (height < least) small.push(`${(el.textContent ?? "").trim().slice(0, 30)}: ${height}px`);
  }
  return small;
}

test("누르는 곳은 모두 높이 44px 이상으로 눌려요", async ({ page, request }) => {
  for (const site of await sitePages(request)) {
    await test.step(site.path, async () => {
      await page.goto(site.path);
      await page.waitForLoadState("networkidle");
      expect.soft(await page.evaluate(scanTaps, 44), site.path).toEqual([]);
    });
  }
});
