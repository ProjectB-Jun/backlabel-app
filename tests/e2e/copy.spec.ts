import { expect, test } from "@playwright/test";
import { findCopyProblems } from "@/lib/copy";
import { visibleLines } from "./support/browser";
import { triage, type Finding } from "./support/known-gaps";
import { sitePages } from "./support/pages";

// 화면 글: 쪽마다 실제로 보이는 글을 한 줄씩 lib/copy의 findCopyProblems()로 봐요.
// 어떤 낱말을 막는지는 lib/copy가 정해요. 이 시험은 그 목록을 따로 들고 있지 않고, 문서 파일도
// 훑지 않아요. lib/copy 밖에 직접 적힌 글이나, 화면에 새어 나온 빈 값(undefined, NaN 같은)을
// 잡으려는 거예요. 지어낸 자료라는 표시([data-sample])는 시험에서만 나오는 글이라 빼요.

test("쪽마다 보이는 글이 화면 문구 규칙을 지켜요", async ({ page, request }, testInfo) => {
  const findings: Finding[] = [];
  const checked = new Set<string>();
  for (const site of await sitePages(request)) {
    await page.goto(site.path);
    await page.waitForLoadState("networkidle");
    checked.add(site.path);
    await page.locator("[data-sample]").evaluateAll((notes) => notes.forEach((note) => note.remove()));
    for (const line of visibleLines(await page.locator("body").innerText())) {
      const problems = findCopyProblems(line);
      if (problems.length > 0) {
        findings.push({ key: `${site.path} ${line}`, message: `${site.path}: "${line}" → ${problems.join(", ")}` });
      }
    }
  }
  const unexpected = triage("copy", findings, testInfo, { inScope: (gap) => checked.has(gap.key.split(" ")[0]) });
  expect(unexpected).toEqual([]);
});
