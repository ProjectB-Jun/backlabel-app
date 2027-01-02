import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { SERVER_ENV, type CollectorStatus, type FoodSafetyServiceId, type Shelf, type Tray, type TrayStatus } from "@/lib/contracts";
import { answerCounts, trayFromShelf } from "@/lib/match/tray";
import { vercelBlobStore, type JsonBlobStore } from "./blob-store";
import { folderStore } from "./folder-store";
import { readFoodSafetyRecords, type FoodSafetyRecordSet } from "./foodsafety/read";
import { readFoodSafetyState, toFoodSafetyStatus } from "./foodsafety/state";
import { safeErrorSummary } from "./safe-log";
import { readShelf, withoutExpired } from "./shelf";
import { readCollectorState, toCollectorStatus } from "./state";
import { createSnapshotStore, type SnapshotStore } from "./store";
import { kstDate } from "./time";
import { readTray } from "./tray";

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

/** 화면이 읽는 쟁반. 상태의 뜻은 선반과 같아요. */
export type TrayView = { status: "ok" | "stale"; tray: Tray } | { status: "empty" | "error"; tray: null };

/**
 * 첫 화면이 쓰는 쟁반. 쟁반 파일이 아직 없거나 선반보다 지난 주의 것이면, 선반 파일에 담긴 신고로 만든 쟁반을 써요.
 * 읽지 못했을 때의 규칙은 `homeShelf()`와 같아요.
 */
export const homeTray = cache(async (): Promise<TrayView> => {
  const dir = sampleDir();
  const blob = dir ? folderStore(dir) : vercelBlobStore();
  const [view, tray] = await Promise.all([homeShelf(), readTray(blob).catch(() => null)]);
  if (view.shelf === null) return tray ? { status: "stale", tray } : { status: view.status, tray: null };
  const isCurrent = tray !== null && tray.weekStart >= view.shelf.weekStart;
  return { status: view.status, tray: isCurrent ? tray : trayFromShelf(view.shelf) };
});

/**
 * 없어도 화면을 그릴 수 있는 곳에서 쓰는 선반과 쟁반: 부모님께 보낸 링크, 답을 받은 화면, 공유 그림. 알은 주소에 담겨 있어서,
 * 저장 공간을 읽지 못하면 이름과 기록만 빠져요. 오류를 던지지 않고, 한쪽을 읽지 못해도 다른 쪽은 써요.
 */
export const shelfIfReadable = cache(async (): Promise<Shelf | null> => {
  const shelf = await orNull("shelf", readShelf);
  return shelf && withoutExpired(shelf, kstDate(new Date()));
});

export const trayIfReadable = cache(async (): Promise<Tray | null> => {
  const tray = await orNull("tray", readTray);
  if (tray) return tray;
  const shelf = await shelfIfReadable();
  return shelf && trayFromShelf(shelf);
});

async function orNull<T>(what: string, read: (blob: JsonBlobStore) => Promise<T | null>): Promise<T | null> {
  try {
    const dir = sampleDir();
    return await read(dir ? folderStore(dir) : vercelBlobStore());
  } catch (error) {
    console.error(`${what} read failed: ${safeErrorSummary(error)}`);
    return null;
  }
}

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
  const [stored, tray, foodsafety] = await Promise.all([
    readCollectorState(blob),
    readTray(blob).catch(() => null),
    readFoodSafetyState(blob).then(
      (value) => value,
      () => null,
    ),
  ]);
  return {
    ...toCollectorStatus(stored?.value ?? null),
    foodsafety: toFoodSafetyStatus(foodsafety?.value ?? null),
    tray: tray && toTrayStatus(tray),
  };
}

/** 쟁반의 요약. 글은 빼고 수만 세요. */
function toTrayStatus({ builtAt, weekStart, names, questions, unreadQuestions, coverage }: Tray): TrayStatus {
  const counts = answerCounts({ questions });
  return {
    builtAt,
    weekStart,
    names: names.length,
    namesWithFiling: names.filter(({ filings }) => filings.length > 0).length,
    namesWithSameFiling: names.filter(({ filings }) => filings.some(({ link }) => link === "same")).length,
    questions: questions.length,
    unreadQuestions,
    answers: counts.answers,
    answersWithSize: counts.size,
    answersWithCount: counts.count,
    answersWithLength: counts.length,
    answersWithSwallow: counts.swallow,
    answersWithRecord: counts.record,
    coverage,
  };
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
