import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  isWeekStart,
  type CollectorStatus,
  type FoodSafetyCollectorFailure,
  type FoodSafetyCollectorResult,
  type FoodSafetyCollectorStatus,
  type FoodSafetyFieldCheck,
  type FoodSafetyServiceId,
  type FoodSafetyServiceStatus,
  type FoodSafetySkippedReason,
  type RateRemaining,
} from "@/lib/contracts";
import { sitePages } from "./support/pages";

// 상태 경로와 비밀 값: 상태 경로(/api/status)가 정해 둔 일곱 값만 내보내고, 키나 응답 원문,
// 수집 진행 목록은 내보내지 않는지 봐요. 수집기 경로와 쪽 HTML, 스크립트에도 키가 섞여
// 나오지 않는지 봐요.
//
// 저장 공간에 닿지 못하는 곳(내 컴퓨터, CI)에서는 상태 경로가 503과 정해 둔 오류 값 하나를
// 돌려줘요. 저장 공간에 닿는 곳(배포)에서는 200과 일곱 값이에요. 이 시험은 두 경우를 다 받아요.
// 쟁반의 요약(tray)은 일곱째 칸이에요. 아직 만들지 않았으면 null이에요.
// 식품안전나라 수집 상태(foodsafety)는 여섯째 칸으로 늘 있어요. null이거나 lib/contracts의
// FoodSafetyCollectorStatus 모양이어야 하고, 정해 두지 않은 칸이 있으면 실패예요.

/**
 * 약속 타입에서 받아도 되는 이름을 빠짐없이 적은 목록. 약속에 이름이 늘거나 줄었는데 여기가
 * 그대로면 타입 검사가 실패해요.
 */
function namesOf<T extends string>(names: Record<T, true>): readonly T[] {
  return Object.keys(names) as T[];
}

const STATUS_FIELDS = namesOf<keyof CollectorStatus>({
  weekStart: true,
  lastFetchedAt: true,
  lastHttpStatus: true,
  remaining: true,
  lastSuccessfulFetchAt: true,
  foodsafety: true,
  tray: true,
});
const REMAINING_FIELDS = namesOf<keyof RateRemaining>({ perMinute: true, perDay: true, perMonth: true });
const UNAVAILABLE_BODY = { error: "storage_unavailable" };

const FOODSAFETY_FIELDS = namesOf<keyof FoodSafetyCollectorStatus>({ lastRunAt: true, skippedReason: true, services: true });
const FOODSAFETY_SKIP_REASONS = namesOf<FoodSafetySkippedReason>({ no_key: true, daytime_window: true });
const FOODSAFETY_SERVICES = namesOf<FoodSafetyServiceId>({ I0030: true, I0490: true, I0470: true });
const FOODSAFETY_SERVICE_FIELDS = namesOf<keyof FoodSafetyServiceStatus>({
  phase: true,
  nextStart: true,
  totalCount: true,
  recordCount: true,
  lastFetchedAt: true,
  lastSuccessfulFetchAt: true,
  lastResult: true,
  lastFailure: true,
  lastCode: true,
  fieldCheck: true,
});
const FOODSAFETY_PHASES = namesOf<FoodSafetyServiceStatus["phase"]>({ full: true, changes: true });
const FOODSAFETY_RESULTS = namesOf<FoodSafetyCollectorResult>({
  complete: true,
  partial: true,
  failed: true,
  end_unconfirmed: true,
});
const FOODSAFETY_FAILURES = namesOf<FoodSafetyCollectorFailure>({
  no_key: true,
  insecure_base: true,
  budget_exhausted: true,
  bad_request: true,
  not_applied: true,
  application_invalid: true,
  limited: true,
  request_error: true,
  server_error: true,
  unknown_code: true,
  http_error: true,
  network: true,
  bad_response: true,
  storage_cap: true,
});
const FIELD_CHECK_FIELDS = namesOf<keyof FoodSafetyFieldCheck>({ rows: true, neverSeen: true, absent: true });

/** 서버의 비밀 값. 시험을 돌리는 환경에 값이 있으면, 그 값이 응답에 나오지 않는지도 봐요. */
const SECRET_NAMES = ["GENRANK_API_KEY", "CRON_SECRET", "FOODSAFETY_API_KEY", "BLOB_READ_WRITE_TOKEN"] as const;

function isIsoTime(value: unknown): boolean {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
}

function sameKeys(value: object, keys: readonly string[]): boolean {
  return JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCount(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function oneOf(value: unknown, allowed: readonly string[]): boolean {
  return typeof value === "string" && allowed.includes(value);
}

/**
 * 문제 문장에 적을 값의 모습. 글은 내용 대신 길이만 적어요. 상태 경로에 응답 메시지나 키가 잘못
 * 실렸을 때, 그 글이 공개 저장소의 실행 기록에 그대로 찍히지 않게 하려는 거예요.
 */
function shape(value: unknown): string {
  if (typeof value === "string") return `글 ${value.length}자`;
  if (Array.isArray(value)) return `목록 ${value.length}개`;
  if (isRecord(value)) return `칸 ${Object.keys(value).sort().join(", ") || "없음"}`;
  return String(value);
}

const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/** 식품안전나라 서비스 하나의 수집 상태. */
function foodsafetyServiceProblems(at: string, value: unknown): string[] {
  if (!isRecord(value) || !sameKeys(value, FOODSAFETY_SERVICE_FIELDS)) {
    return [`${at}의 칸이 정해 둔 열 개(${FOODSAFETY_SERVICE_FIELDS.join(", ")})와 달라요: ${shape(value)}`];
  }
  const problems: string[] = [];
  const check = (name: string, ok: boolean, expected: string) => {
    if (!ok) problems.push(`${at}.${name}가 ${expected}가 아니에요: ${shape(value[name])}`);
  };
  check("phase", oneOf(value.phase, FOODSAFETY_PHASES), FOODSAFETY_PHASES.join(" 또는 "));
  check(
    "nextStart",
    value.nextStart === null || (isCount(value.nextStart) && (value.nextStart as number) >= 1),
    "1 이상의 정수나 null",
  );
  check("totalCount", value.totalCount === null || isCount(value.totalCount), "0 이상의 정수나 null");
  check("recordCount", isCount(value.recordCount), "0 이상의 정수");
  check("lastFetchedAt", value.lastFetchedAt === null || isIsoTime(value.lastFetchedAt), "ISO 시각이나 null");
  check(
    "lastSuccessfulFetchAt",
    value.lastSuccessfulFetchAt === null || isIsoTime(value.lastSuccessfulFetchAt),
    "ISO 시각이나 null",
  );
  check("lastResult", value.lastResult === null || oneOf(value.lastResult, FOODSAFETY_RESULTS), `${FOODSAFETY_RESULTS.join(", ")} 가운데 하나나 null`);
  // 실패는 정해 둔 종류 이름만 받아요. 응답 메시지는 상태 경로에 싣지 않아요.
  check("lastFailure", value.lastFailure === null || oneOf(value.lastFailure, FOODSAFETY_FAILURES), "정해 둔 실패 종류나 null");
  check(
    "lastCode",
    value.lastCode === null || (typeof value.lastCode === "string" && /^[A-Z]+-\d{3}$/.test(value.lastCode)),
    "결과 코드(예: INFO-000)나 null",
  );
  const fieldCheck = value.fieldCheck;
  if (fieldCheck !== null) {
    if (!isRecord(fieldCheck) || !sameKeys(fieldCheck, FIELD_CHECK_FIELDS)) {
      problems.push(`${at}.fieldCheck가 rows, neverSeen, absent 세 칸이나 null이 아니에요: ${shape(fieldCheck)}`);
    } else {
      check("fieldCheck.rows", isCount(fieldCheck.rows), "0 이상의 정수");
      const neverSeen = fieldCheck.neverSeen;
      if (!Array.isArray(neverSeen) || !neverSeen.every((n) => typeof n === "string" && NAME.test(n))) {
        problems.push(`${at}.fieldCheck.neverSeen이 칸 이름 목록이 아니에요: ${shape(neverSeen)}`);
      }
      const absent = fieldCheck.absent;
      if (!isRecord(absent) || !Object.entries(absent).every(([n, c]) => NAME.test(n) && isCount(c))) {
        problems.push(`${at}.fieldCheck.absent가 칸 이름별 줄 수가 아니에요: ${shape(absent)}`);
      }
    }
  }
  return problems;
}

/** 여섯째 칸 foodsafety. null이면 문제없어요. 칸이 없으면 본문의 칸 이름 검사가 잡아요. */
function foodsafetyProblems(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!isRecord(value) || !sameKeys(value, FOODSAFETY_FIELDS)) {
    return [`foodsafety의 칸이 정해 둔 세 개(${FOODSAFETY_FIELDS.join(", ")})나 null과 달라요: ${shape(value)}`];
  }
  const problems: string[] = [];
  if (value.lastRunAt !== null && !isIsoTime(value.lastRunAt)) {
    problems.push(`foodsafety.lastRunAt가 ISO 시각이나 null이 아니에요: ${shape(value.lastRunAt)}`);
  }
  if (value.skippedReason !== null && !oneOf(value.skippedReason, FOODSAFETY_SKIP_REASONS)) {
    problems.push(`foodsafety.skippedReason이 ${FOODSAFETY_SKIP_REASONS.join(", ")} 가운데 하나나 null이 아니에요: ${shape(value.skippedReason)}`);
  }
  const services = value.services;
  // 세 서비스가 늘 다 있어요. 하나라도 빠지거나 다른 서비스가 있으면 실패예요.
  if (!isRecord(services) || !sameKeys(services, FOODSAFETY_SERVICES)) {
    return [...problems, `foodsafety.services가 ${FOODSAFETY_SERVICES.join(", ")} 세 서비스가 아니에요: ${shape(services)}`];
  }
  for (const id of FOODSAFETY_SERVICES) {
    problems.push(...foodsafetyServiceProblems(`foodsafety.services.${id}`, services[id]));
  }
  return problems;
}

/** 200 응답 본문의 문제. 문제가 없으면 빈 배열이에요. */
function statusBodyProblems(body: unknown): string[] {
  if (!isRecord(body)) return ["본문이 객체가 아니에요"];
  const record = body;
  const problems: string[] = [];
  if (!sameKeys(record, STATUS_FIELDS)) {
    problems.push(`값 이름이 정해 둔 일곱 개와 달라요: ${Object.keys(record).sort().join(", ")}`);
  }
  const { weekStart, lastFetchedAt, lastHttpStatus, remaining, lastSuccessfulFetchAt } = record;
  if (weekStart !== null && !(typeof weekStart === "string" && isWeekStart(weekStart))) {
    problems.push(`weekStart가 일요일 날짜나 null이 아니에요: ${JSON.stringify(weekStart)}`);
  }
  for (const [name, value] of [
    ["lastFetchedAt", lastFetchedAt],
    ["lastSuccessfulFetchAt", lastSuccessfulFetchAt],
  ] as const) {
    if (value !== null && !isIsoTime(value)) problems.push(`${name}가 ISO 시각이나 null이 아니에요: ${JSON.stringify(value)}`);
  }
  if (
    lastHttpStatus !== null &&
    !(typeof lastHttpStatus === "number" && Number.isInteger(lastHttpStatus) && lastHttpStatus >= 100 && lastHttpStatus <= 599)
  ) {
    problems.push(`lastHttpStatus가 응답 코드나 null이 아니에요: ${JSON.stringify(lastHttpStatus)}`);
  }
  if (remaining !== null) {
    if (typeof remaining !== "object" || Array.isArray(remaining) || !sameKeys(remaining, REMAINING_FIELDS)) {
      problems.push(`remaining이 perMinute, perDay, perMonth 세 값이나 null이 아니에요: ${JSON.stringify(remaining)}`);
    } else {
      for (const [name, value] of Object.entries(remaining)) {
        if (value !== null && !(typeof value === "number" && Number.isFinite(value) && value >= 0)) {
          problems.push(`remaining.${name}가 0 이상의 수나 null이 아니에요: ${JSON.stringify(value)}`);
        }
      }
    }
  }
  problems.push(...foodsafetyProblems(record.foodsafety));
  return problems;
}

/**
 * 받은 응답 글에서 키를 찾아요. 찾은 값 자체는 돌려주지 않아요.
 * - 키 머리글자: 저장소의 키 검색 스크립트(.github/scripts/scan-key-prefix.mjs)를 그대로 돌려요.
 *   응답 글은 임시 폴더에 잠깐 적었다가 바로 지워요(시험 결과물로 올라가지 않게).
 * - 시험을 돌리는 환경에 서버 비밀 값이 있으면, 그 값이 응답에 나오는지도 봐요.
 */
function keyLeaks(responses: ReadonlyMap<string, string>): string[] {
  const sources = [...responses.keys()];
  const problems: string[] = [];
  for (const [where, text] of responses) {
    for (const name of SECRET_NAMES) {
      const value = process.env[name];
      if (value && value.length >= 8 && text.includes(value)) problems.push(`${where}: ${name} 값이 나와요`);
    }
  }
  const dir = mkdtempSync(join(tmpdir(), "e2e-key-scan-"));
  try {
    [...responses.values()].forEach((text, i) => writeFileSync(join(dir, `${i}.txt`), text));
    execFileSync(process.execPath, [".github/scripts/scan-key-prefix.mjs", "--dir", relative(process.cwd(), dir)], {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch (error) {
    // 스크립트는 "파일:줄: 까닭"만 적어요. 파일 번호를 응답이 온 곳으로 바꿔 알려요.
    const stderr = String((error as { stderr?: unknown }).stderr ?? error);
    const hits = [...stderr.matchAll(/(\d+)\.txt:(\d+): (.+)/g)];
    problems.push(
      ...(hits.length > 0
        ? hits.map(([, i, line, why]) => `${sources[Number(i)]} ${line}번째 줄: ${why}`)
        : [`키 검색 스크립트가 실패했어요: ${stderr.trim()}`]),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return problems;
}

test("상태 경로 본문 검사가 어긋난 값을 잡아요", () => {
  const good = {
    foodsafety: null,
    tray: null,
    weekStart: "2026-12-20",
    lastFetchedAt: "2026-12-21T01:00:00.000Z",
    lastHttpStatus: 200,
    remaining: { perMinute: 29, perDay: 998, perMonth: null },
    lastSuccessfulFetchAt: null,
  };
  expect(statusBodyProblems(good)).toEqual([]);
  expect(statusBodyProblems({ ...good, weekStart: null, lastFetchedAt: null, lastHttpStatus: null, remaining: null })).toEqual([]);
  expect(statusBodyProblems({ ...good, body: {} })).not.toEqual([]);
  expect(statusBodyProblems({ ...good, progress: { done: [] } })).not.toEqual([]);
  expect(statusBodyProblems({ ...good, weekStart: "2026-12-21" })).not.toEqual([]);
  expect(statusBodyProblems({ ...good, remaining: { perMinute: 1, perDay: 1, perMonth: 1, key: "x" } })).not.toEqual([]);
  expect(statusBodyProblems({ ...good, lastHttpStatus: "200" })).not.toEqual([]);
  const { lastSuccessfulFetchAt, ...rest } = good;
  void lastSuccessfulFetchAt;
  expect(statusBodyProblems(rest)).not.toEqual([]);
});

test("상태 경로 본문 검사가 foodsafety 칸을 정해 둔 모양으로만 받아요", () => {
  const base = {
    weekStart: "2026-12-20",
    lastFetchedAt: null,
    lastHttpStatus: null,
    remaining: null,
    lastSuccessfulFetchAt: null,
    tray: null,
  };
  const service = {
    phase: "full",
    nextStart: 1001,
    totalCount: 25000,
    recordCount: 1000,
    lastFetchedAt: "2026-12-21T12:00:00.000Z",
    lastSuccessfulFetchAt: "2026-12-21T12:00:00.000Z",
    lastResult: "partial",
    lastFailure: null,
    lastCode: "INFO-000",
    fieldCheck: { rows: 1000, neverSeen: [], absent: { BSSH_NM: 2 } },
  };
  const services = { I0030: service, I0490: service, I0470: service };
  const foodsafety = { lastRunAt: "2026-12-21T12:00:00.000Z", skippedReason: null, services };
  const ok = (value: unknown) => statusBodyProblems({ ...base, foodsafety: value });

  // null이거나 정해 둔 모양이어야 해요. 칸이 없으면 실패예요.
  expect(statusBodyProblems(base)).not.toEqual([]);
  expect(ok(null)).toEqual([]);
  expect(ok(foodsafety)).toEqual([]);
  expect(ok({ lastRunAt: null, skippedReason: "no_key", services })).toEqual([]);
  expect(
    ok({ ...foodsafety, services: { ...services, I0030: { ...service, lastResult: null, lastFetchedAt: null, lastSuccessfulFetchAt: null } } }),
  ).toEqual([]);
  expect(
    ok({
      ...foodsafety,
      skippedReason: "daytime_window",
      services: {
        I0030: { ...service, phase: "changes", nextStart: null, lastResult: "complete", fieldCheck: null },
        I0490: { ...service, lastResult: "failed", lastFailure: "network", lastCode: null, totalCount: null, recordCount: 0 },
        I0470: { ...service, lastResult: "end_unconfirmed", lastFailure: "storage_cap" },
      },
    }),
  ).toEqual([]);

  // 정해 두지 않은 칸, 서비스, 값은 실패예요.
  expect(ok({ ...foodsafety, key: "x" })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, C003: service } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { I0030: service, I0490: service } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: {} })).not.toEqual([]);
  expect(ok({ ...foodsafety, skippedReason: "weekend" })).not.toEqual([]);
  expect(ok({ ...foodsafety, lastRunAt: "어제" })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, rows: [] } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, phase: "first" } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, nextStart: 0 } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, totalCount: -1 } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, lastResult: "ok" } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, lastFailure: "인증키가 유효하지 않습니다" } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, lastFailure: "quota" } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, recordCount: null } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, lastCode: "info-000" } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, fieldCheck: { rows: 1, neverSeen: [], absent: {}, sample: {} } } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, fieldCheck: { rows: 1, neverSeen: ["칸 이름"], absent: {} } } } })).not.toEqual([]);
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, fieldCheck: { rows: 1, neverSeen: [], absent: { A: -1 } } } } })).not.toEqual([]);
  const { fieldCheck, ...nine } = service;
  void fieldCheck;
  expect(ok({ ...foodsafety, services: { ...services, I0030: nine } })).not.toEqual([]);

  // 문제 문장에는 글 내용 대신 길이만 적어요.
  const message = "인증키가 유효하지 않습니다";
  expect(ok({ ...foodsafety, services: { ...services, I0030: { ...service, lastFailure: message } } }).join(" ")).not.toContain(message);
});

test("상태 경로는 정해 둔 값만 내보내요", async ({ request }) => {
  const response = await request.get("/api/status");
  expect(response.headers()["content-type"] ?? "").toContain("application/json");
  expect(response.headers()["cache-control"] ?? "", "CDN에 맡겨 저장 공간 읽기를 아껴요").toMatch(/s-maxage=\d+/);
  const text = await response.text();
  const body: unknown = JSON.parse(text);
  if (response.status() === 200) {
    expect(statusBodyProblems(body)).toEqual([]);
  } else {
    expect(response.status(), "저장 공간에 닿지 못하면 503이에요").toBe(503);
    expect(body).toEqual(UNAVAILABLE_BODY);
  }
  expect(keyLeaks(new Map([["상태 경로", text]]))).toEqual([]);
});

/** 비밀 값 없이, 또는 틀린 값으로 부르면 401이고 응답에 키가 없는지 봐요. */
async function expectRejectedWithoutSecret(request: APIRequestContext, path: string): Promise<void> {
  const responses = new Map<string, string>();
  const attempts: Array<Record<string, string>> = [
    {},
    { authorization: "Bearer not-the-secret" },
    { authorization: "not-the-secret" },
  ];
  for (const headers of attempts) {
    const response = await request.get(path, { headers });
    expect.soft(response.status(), `${path} 머리말 ${JSON.stringify(headers)}`).toBe(401);
    responses.set(`${path} ${JSON.stringify(headers)}`, await response.text());
  }
  expect(keyLeaks(responses)).toEqual([]);
}

test("수집기 경로는 비밀 값 없이 부르면 아무것도 하지 않고 401이에요", async ({ request }) => {
  await expectRejectedWithoutSecret(request, "/api/collect");
});

test("식품안전나라 수집 경로도 비밀 값 없이 부르면 아무것도 하지 않고 401이에요", async ({ request }) => {
  await expectRejectedWithoutSecret(request, "/api/collect/foodsafety");
});

test("쪽 HTML과 그 쪽이 부르는 스크립트에 키가 섞여 나오지 않아요", async ({ request }) => {
  const responses = new Map<string, string>();
  const scripts = new Set<string>();
  for (const site of await sitePages(request)) {
    const html = await (await request.get(site.path)).text();
    responses.set(site.path, html);
    for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
      if (match[1].startsWith("/")) scripts.add(match[1].replace(/&amp;/g, "&"));
    }
  }
  expect(scripts.size, "쪽이 부르는 스크립트를 찾았어요").toBeGreaterThan(0);
  for (const src of scripts) {
    const response = await request.get(src);
    expect.soft(response.status(), `${src} 응답 코드`).toBe(200);
    responses.set(src, await response.text());
  }
  expect(keyLeaks(responses)).toEqual([]);
});
