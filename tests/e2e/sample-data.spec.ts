import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { SAMPLE_COPY } from "@/lib/copy";
import { sampleShelf } from "./data/make-shelf";
import { NO_DATA_PATHS, sitePages } from "./support/pages";

// 예시 자료: 화면 시험이 읽는 파일이 이름과 기록을 잇는 코드로 만든 것과 같은지, 그 자료로 그린
// 쪽마다 지어낸 자료라는 표시가 보이는지 봐요. 자료를 바꿨으면 UPDATE_SAMPLE=1을 주고 돌려요.

const FILE = join(__dirname, "data/shelf/v1/home.json");

test("예시 자료 파일이 잇는 코드로 만든 것과 같아요", () => {
  const made = `${JSON.stringify(sampleShelf(), null, 1)}\n`;
  if (process.env.UPDATE_SAMPLE === "1") {
    mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, made);
  }
  expect(readFileSync(FILE, "utf8")).toBe(made);
});

test("예시 자료로 그린 쪽마다 지어낸 자료라고 적혀 있어요", async ({ page, request }) => {
  for (const site of await sitePages(request)) {
    if (NO_DATA_PATHS.includes(site.path)) continue;
    await page.goto(site.path);
    await expect(page.locator("[data-sample]"), site.path).toContainText(SAMPLE_COPY.label);
  }
});
