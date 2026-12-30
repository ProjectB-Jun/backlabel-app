import { createHash } from "node:crypto";
import type { SnapshotKey, SnapshotParams, WeekStart } from "@/lib/contracts";

/**
 * 저장본의 이름 짓기.
 *
 * 같은 출처, 같은 경로, 같은 매개변수면 매개변수를 적은 순서와 상관없이 같은 저장본을
 * 가리켜야 해요. 매개변수를 이름순으로 정렬해 한 줄로 만든 뒤 해시를 붙여요.
 *
 * 저장 위치(Vercel Blob 비공개 저장소 안의 경로):
 *   snapshots/v1/{source}/{weekStart}/{keyId}.json   저장본 한 건
 *   snapshots/v1/{source}/weeks.json                저장본이 있는 측정 주 목록
 *   snapshots/v1/{source}/{weekStart}/absent.json   그 주에 순위 밖이라 저장본이 없는 열쇠 ID
 *   snapshots/v1/{source}/moved.json                합쳐진 개체의 옛 ID → 새 ID
 *   collector/v1/genrank-state.json                 수집기 상태(진행, 한도, 마지막 응답)
 */
export const SNAPSHOT_ROOT = "snapshots/v1";
export const COLLECTOR_STATE_PATH = "collector/v1/genrank-state.json";
export const GENRANK_SOURCE = "genrank";

const SOURCE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 매개변수를 이름순으로 정렬한 새 객체. */
export function canonicalParams(params: SnapshotParams): SnapshotParams {
  const sorted: Record<string, string | number | boolean> = {};
  for (const name of Object.keys(params).sort()) {
    sorted[name] = params[name];
  }
  return sorted;
}

/** 열쇠를 한 줄 문자열로. 같은 열쇠면 늘 같은 글이 나와요. */
export function canonicalKeyText(key: SnapshotKey): string {
  return JSON.stringify([key.source, key.path, canonicalParams(key.params)]);
}

/**
 * 열쇠의 ID: 사람이 알아볼 수 있는 경로 조각과 해시 16자리.
 * 해시만으로 충분하지만, 저장소 화면에서 어떤 경로의 저장본인지 보이게 앞에 붙여요.
 */
export function snapshotKeyId(key: SnapshotKey): string {
  const hash = createHash("sha256").update(canonicalKeyText(key)).digest("hex").slice(0, 16);
  const slug = key.path
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug ? `${slug}-${hash}` : hash;
}

function assertSource(source: string): void {
  if (!SOURCE_PATTERN.test(source)) {
    throw new Error(`저장본 출처 이름은 영문 소문자, 숫자, 하이픈만 써요: ${source}`);
  }
}

export function snapshotPathname(key: SnapshotKey, weekStart: WeekStart): string {
  assertSource(key.source);
  return `${SNAPSHOT_ROOT}/${key.source}/${weekStart}/${snapshotKeyId(key)}.json`;
}

export function weeksPathname(source: string): string {
  assertSource(source);
  return `${SNAPSHOT_ROOT}/${source}/weeks.json`;
}

export function absentPathname(source: string, weekStart: WeekStart): string {
  assertSource(source);
  return `${SNAPSHOT_ROOT}/${source}/${weekStart}/absent.json`;
}

export function movedPathname(source: string): string {
  assertSource(source);
  return `${SNAPSHOT_ROOT}/${source}/moved.json`;
}

/** 응답 본문의 해시. 같은 주에 같은 본문을 다시 받으면 쓰기를 건너뛰는 데 써요. */
export function bodyHash(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(body) ?? "undefined").digest("hex").slice(0, 32);
}
