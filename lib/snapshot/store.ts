import "server-only";
import {
  isWeekStart,
  previousWeekStart,
  type SnapshotKey,
  type SnapshotPair,
  type SnapshotReader,
  type SnapshotRecord,
  type SnapshotWriter,
  type WeekStart,
} from "@/lib/contracts";
import { PreconditionFailed, type JsonBlobStore } from "./blob-store";
import { absentPathname, canonicalParams, movedPathname, snapshotKeyId, snapshotPathname, weeksPathname } from "./keys";

/**
 * 저장본 읽기와 쓰기.
 *
 * - 한 건은 `snapshots/v1/{source}/{weekStart}/{keyId}.json` 파일 하나예요.
 * - 출처마다 저장본이 있는 측정 주 목록(`weeks.json`)을 따로 둬요. 가장 최근 주를 찾을
 *   때 파일 목록 조회(list)를 쓰지 않으려는 거예요. Vercel Hobby에서 list는 쓰기와 같은
 *   "고급 작업"이라 한 달 2,000번 안에서 함께 세요. 주 목록은 새 주가 처음 생길 때만
 *   고쳐 써요.
 * - 저장소 하나(createSnapshotStore 한 번)는 주 목록을 한 번만 읽고 기억해요. 수집기
 *   한 실행이나 화면 한 번 그리기가 저장본을 여러 건 다뤄도 주 목록 읽기는 한 번이에요.
 * - 합쳐진 개체의 옛 ID → 새 ID 대응(`moved.json`)도 출처마다 둬요. 화면이 옛 ID로
 *   들어온 주소를 새 ID로 이어 줄 때 읽어요.
 * - 그 주에 순위 밖이라 저장본이 없는 열쇠는 주마다 `absent.json`에 남겨요.
 *   `readLatestPair`는 그 열쇠의 지난 저장본을 돌려줄 수 있으니, 화면은 `isAbsent`로
 *   이번 주에 순위 밖인지 따로 확인해요.
 */

/**
 * 저장본 한 건에 수집기가 곁들여 담는 값. 약속의 `SnapshotRecord`(원본 주소 `sourceUrl` 포함)에
 * 더한 칸이에요.
 * - `staleSince`: API가 예전에 계산한 답을 돌려줬으면 그 시각.
 */
export interface StoredSnapshot<Body = unknown> extends SnapshotRecord<Body> {
  staleSince?: string | null;
}

/** 가장 최근 주를 찾을 때 거슬러 올라가 볼 주의 수. 열쇠마다 받는 주가 다를 수 있어서예요. */
const LATEST_LOOKBACK = 4;

interface WeeksFile {
  weeks: string[];
}

interface MovedFile {
  moved: Record<string, string>;
}

interface AbsentFile {
  keys: string[];
}

function sortedWeeks(file: WeeksFile | undefined): WeekStart[] {
  const weeks = (file?.weeks ?? []).filter(isWeekStart);
  return [...new Set(weeks)].sort().reverse();
}

export interface SnapshotStore extends SnapshotReader, SnapshotWriter {
  /** 이 출처에 저장본이 있는 측정 주, 최근 것부터. */
  listWeeks(source: string): Promise<WeekStart[]>;
  /** 합쳐진 개체의 옛 ID → 새 ID. */
  readMovedIds(source: string): Promise<Readonly<Record<string, string>>>;
  /** 옛 ID → 새 ID 대응 하나를 남겨요. 이미 같으면 쓰지 않아요. */
  recordMoved(source: string, oldId: string, newId: string): Promise<void>;
  /** 그 주에 순위 밖이었는지. */
  isAbsent(key: SnapshotKey, weekStart: WeekStart): Promise<boolean>;
  /** 그 주에 순위 밖인 열쇠 ID를 더해요. 이미 다 있으면 쓰지 않아요. */
  recordAbsent(source: string, weekStart: WeekStart, keyIds: readonly string[]): Promise<void>;
}

export function createSnapshotStore(blob: JsonBlobStore): SnapshotStore {
  /** 출처 → 이 저장소가 아는 측정 주 목록과 그 파일의 표지. */
  const weeksCache = new Map<string, { weeks: WeekStart[]; etag: string | null }>();

  async function read<Body = unknown>(key: SnapshotKey, weekStart: WeekStart) {
    const stored = await blob.read<SnapshotRecord<Body>>(snapshotPathname(key, weekStart));
    return stored ? stored.value : null;
  }

  async function loadWeeks(source: string, fresh: boolean) {
    const stored = await blob.read<WeeksFile>(weeksPathname(source), { fresh });
    const entry = { weeks: sortedWeeks(stored?.value), etag: stored?.etag ?? null };
    weeksCache.set(source, entry);
    return entry;
  }

  async function listWeeks(source: string): Promise<WeekStart[]> {
    return (weeksCache.get(source) ?? (await loadWeeks(source, false))).weeks;
  }

  async function addWeek(source: string, weekStart: WeekStart): Promise<void> {
    const cached = weeksCache.get(source);
    if (cached?.weeks.includes(weekStart)) return;
    let entry = cached && cached.etag !== null ? cached : await loadWeeks(source, true);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (entry.weeks.includes(weekStart)) return;
      const weeks = [...entry.weeks, weekStart].sort();
      try {
        const etag = await blob.write(
          weeksPathname(source),
          { weeks } satisfies WeeksFile,
          entry.etag ? { ifMatch: entry.etag } : { createOnly: true },
        );
        weeksCache.set(source, { weeks: [...weeks].reverse() as WeekStart[], etag });
        return;
      } catch (error) {
        if (!(error instanceof PreconditionFailed)) throw error;
        entry = await loadWeeks(source, true);
      }
    }
    throw new Error(`측정 주 목록을 고쳐 쓰지 못했어요: ${weeksPathname(source)}`);
  }

  async function readMovedIds(source: string) {
    const stored = await blob.read<MovedFile>(movedPathname(source));
    return stored?.value.moved ?? {};
  }

  async function recordMoved(source: string, oldId: string, newId: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const stored = await blob.read<MovedFile>(movedPathname(source), { fresh: true });
      const moved = stored?.value.moved ?? {};
      if (moved[oldId] === newId) return;
      try {
        await blob.write(
          movedPathname(source),
          { moved: { ...moved, [oldId]: newId } } satisfies MovedFile,
          stored ? { ifMatch: stored.etag } : { createOnly: true },
        );
        return;
      } catch (error) {
        if (!(error instanceof PreconditionFailed)) throw error;
      }
    }
    throw new Error(`ID 대응을 고쳐 쓰지 못했어요: ${movedPathname(source)}`);
  }

  async function isAbsent(key: SnapshotKey, weekStart: WeekStart): Promise<boolean> {
    const stored = await blob.read<AbsentFile>(absentPathname(key.source, weekStart));
    return (stored?.value.keys ?? []).includes(snapshotKeyId(key));
  }

  async function recordAbsent(source: string, weekStart: WeekStart, keyIds: readonly string[]): Promise<void> {
    if (keyIds.length === 0) return;
    const pathname = absentPathname(source, weekStart);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const stored = await blob.read<AbsentFile>(pathname, { fresh: true });
      const keys = new Set(stored?.value.keys ?? []);
      if (keyIds.every((id) => keys.has(id))) return;
      for (const id of keyIds) keys.add(id);
      try {
        await blob.write(pathname, { keys: [...keys].sort() } satisfies AbsentFile, stored ? { ifMatch: stored.etag } : { createOnly: true });
        return;
      } catch (error) {
        if (!(error instanceof PreconditionFailed)) throw error;
      }
    }
    throw new Error(`순위 밖 목록을 고쳐 쓰지 못했어요: ${pathname}`);
  }

  return {
    read,
    listWeeks,
    readMovedIds,
    recordMoved,
    isAbsent,
    recordAbsent,

    async readLatestPair<Body = unknown>(key: SnapshotKey): Promise<SnapshotPair<Body>> {
      const weeks = await listWeeks(key.source);
      for (const week of weeks.slice(0, LATEST_LOOKBACK)) {
        const current = await read<Body>(key, week);
        if (current) {
          // 직전 주는 정확히 7일 앞 주만 봐요. 비어 있으면 더 앞 주로 채우지 않아요.
          const previous = await read<Body>(key, previousWeekStart(week));
          return { current, previous };
        }
      }
      return { current: null, previous: null };
    },

    async write<Body = unknown>(record: SnapshotRecord<Body>): Promise<void> {
      if (!isWeekStart(record.weekStart)) {
        throw new Error(`측정 주가 아니에요: ${record.weekStart}`);
      }
      const normalized: SnapshotRecord<Body> = { ...record, params: canonicalParams(record.params) };
      await blob.write(snapshotPathname(normalized, normalized.weekStart), normalized);
      await addWeek(normalized.source, normalized.weekStart);
    },
  };
}
