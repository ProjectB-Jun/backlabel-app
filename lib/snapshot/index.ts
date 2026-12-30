import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { SERVER_ENV, type CollectorStatus, type FoodSafetyServiceId, type Shelf } from "@/lib/contracts";
import { vercelBlobStore } from "./blob-store";
import { folderStore } from "./folder-store";
import { readFoodSafetyRecords, type FoodSafetyRecordSet } from "./foodsafety/read";
import { readFoodSafetyState, toFoodSafetyStatus } from "./foodsafety/state";
import { safeErrorSummary } from "./safe-log";
import { readShelf, withoutExpired } from "./shelf";
import { readCollectorState, toCollectorStatus } from "./state";
import { createSnapshotStore, type SnapshotStore } from "./store";
import { kstDate } from "./time";

/**
 * 저장본 묶음의 바깥 창구. 화면(9번)과 검색 노출(4번)은 여기서 읽기만 해요.
 */

/**
 * 화면이 읽는 선반. `stale`은 새 주의 측정이 끝났는데 선반이 아직 지난 주의 것, `empty`는 아직 한 번도
 * 만들지 않은 것, `error`는 읽지 못한 것이에요.
 */
export type ShelfView = { status: "ok" | "stale"; shelf: Shelf } | { status: "empty" | "error"; shelf: null };

/** 지어낸 자료를 읽는 폴더. 배포에서는 늘 null이에요. */
export function sampleDir(env: Readonly<Record<string, string | undefined>> = process.env): string | null {
  return env.VERCEL ? null : env[SERVER_ENV.sampleDir] || null;
}

/**
 * 첫 화면과 브랜드 화면이 쓰는 선반. 한 번 그리는 동안에는 여러 번 불러도 한 번만 읽어요.
 *
 * 화면은 미리 그려 두고 10분마다 새로 그려요(ISR). 저장 공간을 읽지 못하면 `connection()`을 거쳐
 * 오류 상태를 돌려줘요. 그러면 이렇게 돼요.
 * - 빌드할 때 못 읽으면: 오류 화면을 미리 그려 두지 않고, 열 때마다 다시 읽어요.
 * - 미리 그려 둔 화면을 새로 그리다 못 읽으면: 새로 그리기를 그만두고, 앞서 그린 화면을 계속 보여 줘요.
 */
export const homeShelf = cache(async (): Promise<ShelfView> => {
  const dir = sampleDir();
  const blob = dir ? folderStore(dir) : vercelBlobStore();
  try {
    const [shelf, state] = await Promise.all([readShelf(blob), readCollectorState(blob).catch(() => null)]);
    if (!shelf) return { status: "empty", shelf: null };
    const finished = state?.value.finishedWeek ?? null;
    return {
      status: finished !== null && finished > shelf.weekStart ? "stale" : "ok",
      shelf: withoutExpired(shelf, kstDate(new Date())),
    };
  } catch (error) {
    await connection();
    console.error(`shelf read failed: ${safeErrorSummary(error)}`);
    return { status: "error", shelf: null };
  }
});

/**
 * 저장본을 읽는 창구.
 *
 *   const pair = await snapshotStore().readLatestPair({ source: "genrank", path, params });
 *
 * 미리보기 배포도 운영 저장소를 읽기만 해요. GenRank 키는 운영 환경에만 있고,
 * 저장본을 쓰는 수집기는 운영 환경의 예약 실행에서만 돌아요.
 */
export function snapshotStore(): SnapshotStore {
  return createSnapshotStore(vercelBlobStore());
}

/**
 * 상태 경로가 내보내는 값. GenRank 다섯 값과 식품안전나라 수집 상태(`foodsafety`).
 * 캐시를 거쳐 읽어 Blob 읽기 횟수를 아껴요.
 *
 * 식품안전나라 상태 파일을 읽지 못해도 GenRank 다섯 값은 내보내요. 그때 `foodsafety`는 null이에요.
 */
export async function readCollectorStatus(): Promise<CollectorStatus> {
  const blob = vercelBlobStore();
  const [stored, foodsafety] = await Promise.all([
    readCollectorState(blob),
    readFoodSafetyState(blob).then(
      (value) => value,
      () => null,
    ),
  ]);
  return { ...toCollectorStatus(stored?.value ?? null), foodsafety: toFoodSafetyStatus(foodsafety?.value ?? null) };
}

/**
 * 식품안전나라 기록을 읽어요(화면용). 아직 다 받은 세대가 없으면 null.
 * 행정처분결과는 공개기한이 지난 기록을 빼요. `today`는 한국 날짜 `YYYY-MM-DD`.
 */
export function foodSafetyRecords<S extends FoodSafetyServiceId>(
  service: S,
  today: string,
): Promise<FoodSafetyRecordSet<S> | null> {
  return readFoodSafetyRecords(vercelBlobStore(), service, { today });
}

export { GENRANK_SOURCE } from "./keys";
export type { SnapshotStore, StoredSnapshot } from "./store";
export type { FoodSafetyRecordSet } from "./foodsafety/read";
