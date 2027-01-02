import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { GenRankEndpoint } from "@/lib/contracts";
import { ENDPOINT_SPECS, type EndpointSpec } from "@/lib/genrank/endpoints";
import * as collectPlan from "@/lib/snapshot/plan";
import { triage, warn, type Finding } from "./support/known-gaps";

// README의 "쓴 API 경로" 구획에서 GenRank.com 목록이 코드가 실제로 부르는 경로와 맞는지 봐요.
//
// - README 쪽: `<!-- genrank-api-paths:start -->`와 `<!-- genrank-api-paths:end -->` 사이의 줄.
//   한 줄에 `` `GET /categories/{key}/rankings` `` 꼴의 코드 조각이 하나씩 있어야 해요. 줄의 나머지
//   (목록 기호, 설명)는 보지 않아요. 경로 앞의 `/api/v2`는 있어도 없어도 같고, 중괄호 안의
//   이름(`{key}`, `{id}`)은 견주지 않아요.
// - 코드 쪽: 수집 계획이 부르는 경로 이름(lib/snapshot/plan.ts의 측정 상태와 받을 경로 목록)마다
//   lib/genrank/endpoints.ts의 ENDPOINT_SPECS가 만드는 요청 경로. 수집기 경로가 저장본 열쇠를
//   만들 때 쓰는 것과 같은 함수예요. GenRank 접근 코드는 모든 경로를 GET으로 불러요.
//
// 코드가 부르는데 README에 없는 경로는 실패예요. README에만 있는 경로는 경고만 남겨요.
// README를 먼저 고치고 코드를 나중에 고쳐도 PR 검사가 막히지 않게 하려는 거예요.

const START = "<!-- genrank-api-paths:start -->";
const END = "<!-- genrank-api-paths:end -->";
const API_PREFIX = "/api/v2";
const METHOD = "GET";

/** 경로 매개변수 자리에 넣는 표시 값. 만든 경로에서 다시 `{}`로 바꿔요. */
const MARK = "e2e-path-param";
const SAMPLE_PARAMS = { categoryKey: MARK, entityId: MARK, slug: MARK, asOfWeek: "2026-12-20" };

/** `GET /api/v2/categories/{key}/rankings?x=1` → `GET /categories/{}/rankings` */
function normalize(entry: string): string {
  const [method, rawPath] = entry.trim().split(/\s+/, 2);
  let path = rawPath.split(/[?#]/)[0];
  if (path === API_PREFIX || path.startsWith(`${API_PREFIX}/`)) path = path.slice(API_PREFIX.length) || "/";
  path = path.replace(/\{[^}]*\}/g, "{}");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return `${method.toUpperCase()} ${path}`;
}

/** README 표시 줄 사이의 경로와 형식 문제. */
function readmePaths(readme: string): { paths: string[]; problems: string[] } {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < 0 || end < start) {
    return { paths: [], problems: [`README에 ${START}와 ${END} 표시 줄이 차례대로 있어야 해요`] };
  }
  const paths: string[] = [];
  const problems: string[] = [];
  const lines = readme
    .slice(start + START.length, end)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  for (const line of lines) {
    const spans = [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()).filter((s) => /^[A-Za-z]+\s+\/\S*$/.test(s));
    if (spans.length !== 1) {
      problems.push(`README 형식: 한 줄에 \`메서드 경로\` 조각이 하나여야 해요: ${line}`);
      continue;
    }
    const entry = normalize(spans[0]);
    if (paths.includes(entry)) problems.push(`README에 두 번: ${entry}`);
    else paths.push(entry);
  }
  return { paths, problems };
}

interface PlannedEndpoint {
  endpoint: GenRankEndpoint;
}

/**
 * 수집 계획이 부르는 경로 이름: 실행마다 처음 부르는 측정 상태(MEASUREMENT_STATUS_ITEM)와 끝난
 * 주마다 받는 경로 목록(COLLECT_ITEMS). 수집기 경로(app/api/collect/)는 이 둘로 계획을 짜는데,
 * 그 파일은 서버 전용이라 시험에서 불러올 수 없어 같은 재료를 lib/snapshot/plan.ts에서 읽어요.
 * 받을 경로 목록이 COLLECT_PLAN.items에 있던 예전 모양도 읽어요.
 */
function plannedEndpoints(): PlannedEndpoint[] {
  const plan = collectPlan as unknown as {
    MEASUREMENT_STATUS_ITEM?: PlannedEndpoint;
    COLLECT_ITEMS?: readonly PlannedEndpoint[];
    COLLECT_PLAN?: { items: readonly PlannedEndpoint[] };
  };
  const items = plan.COLLECT_ITEMS ?? plan.COLLECT_PLAN?.items;
  if (!plan.MEASUREMENT_STATUS_ITEM || !items) {
    throw new Error("lib/snapshot/plan.ts에서 MEASUREMENT_STATUS_ITEM과 받을 경로 목록(COLLECT_ITEMS)을 찾지 못했어요");
  }
  return [plan.MEASUREMENT_STATUS_ITEM, ...items];
}

/** 경로 이름마다 실제로 부를 요청 경로. */
function plannedPaths(planned: readonly PlannedEndpoint[]): string[] {
  const endpoints = [...new Set(planned.map((item) => item.endpoint))];
  return endpoints.map((endpoint) => {
    const spec = ENDPOINT_SPECS[endpoint] as unknown as EndpointSpec<typeof SAMPLE_PARAMS, unknown>;
    const built = spec.build(SAMPLE_PARAMS);
    if (!built.ok) {
      throw new Error(`${endpoint} 경로를 만들지 못했어요(${built.reason}). 이 시험의 SAMPLE_PARAMS에 매개변수를 더해 주세요`);
    }
    return normalize(`${METHOD} ${built.request.path.split(encodeURIComponent(MARK)).join("{}")}`);
  });
}

test("README 경로 목록 읽기가 형식과 표기 차이를 다뤄요", () => {
  const readme = [
    "앞",
    START,
    "- `GET /runs`: 측정 상태",
    "- `GET /api/v2/categories/{key}/rankings?week=x`",
    "| `GET /entities/{entityId}/` | 개체 상세 |",
    "- 설명만 있는 줄",
    "- `GET /runs`",
    END,
  ].join("\n");
  expect(readmePaths(readme)).toEqual({
    paths: ["GET /runs", "GET /categories/{}/rankings", "GET /entities/{}"],
    problems: ["README 형식: 한 줄에 `메서드 경로` 조각이 하나여야 해요: - 설명만 있는 줄", "README에 두 번: GET /runs"],
  });
  expect(readmePaths("표시 줄 없음").problems).toHaveLength(1);
  expect(
    plannedPaths([
      { endpoint: "measurementStatus" },
      { endpoint: "categoryRanking" },
      { endpoint: "entityDetail" },
      { endpoint: "categoryRanking" },
    ]),
  ).toEqual(["GET /runs", "GET /categories/{}/rankings", "GET /entities/{}"]);
  expect(plannedEndpoints()[0].endpoint).toBe("measurementStatus");
});

test("README의 API 경로 목록이 코드가 부르는 경로와 맞아요", () => {
  const testInfo = test.info();
  const readme = readFileSync(join(__dirname, "..", "..", "README.md"), "utf8");
  const documented = readmePaths(readme);
  const called = plannedPaths(plannedEndpoints());

  const findings: Finding[] = called
    .filter((path) => !documented.paths.includes(path))
    .map((path) => ({ key: `README에 없음: ${path}`, message: `코드가 부르는데 README에 없어요: ${path}` }));
  for (const path of documented.paths.filter((p) => !called.includes(p))) {
    warn(testInfo, `README에만 있고 코드가 부르지 않는 경로: ${path}`);
  }
  const unexpected = triage("readme-api-paths", findings, testInfo);
  expect([...documented.problems, ...unexpected]).toEqual([]);
});
