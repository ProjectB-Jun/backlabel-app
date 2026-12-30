import "server-only";
import type { FoodSafetyCollectorFailure, FoodSafetyCollectorResult } from "@/lib/contracts";
import {
  FOODSAFETY_LIMITS,
  canFetchTodaysChanges,
  isDaytimeLimitWindow,
  kstDate,
  toIsoDate,
  type FoodSafetyClient,
  type FoodSafetyFailure,
  type FoodSafetyPage,
} from "@/lib/external/foodsafety";
import type { FieldCheck, SkipReason } from "@/lib/external/foodsafety/records";
import { toRecords } from "@/lib/external/foodsafety/records";
import type { FoodSafetyRow } from "@/lib/external/foodsafety/response";
import {
  FIELDS_VERSION,
  FOODSAFETY_SERVICE_IDS,
  PUBLIC_UNTIL_FIELD,
  SERVICE_SPECS,
  expectedFields,
  type FoodSafetyFilters,
  type FoodSafetyServiceId,
} from "@/lib/external/foodsafety/services";
import { PreconditionFailed, type JsonBlobStore } from "../blob-store";
import {
  FOODSAFETY_STATE_PATH,
  emptyFoodSafetyState,
  publicResultCode,
  readFoodSafetyState,
  shardPathname,
  type FoodSafetyGeneration,
  type FoodSafetyServiceState,
  type FoodSafetySkippedReason,
  type FoodSafetyState,
} from "./state";

/**
 * 식품안전나라 수집기. 예약 실행(한국 9시, 15시, 21시, 3시) 한 번마다:
 *
 * 1. 키가 없으면 부르지 않고, 그 까닭만 상태에 남겨요. 낮 시간 한도(06~19시, 서비스별 300회)에 걸리는
 *    때는 아직 끝까지 받은 것을 확인하지 못했거나 옮기는 칸이 늘어난 서비스가 있을 때만 불러요. 하루 네 번이면 다 합쳐 80번이라 한도 안이에요.
 * 2. 다른 실행이 돌고 있으면 아무것도 하지 않아요. 아니면 실행 중 표시를 상태 파일에 써요.
 * 3. 앞 실행에서 물러난 조각 파일을 지워요.
 * 4. 서비스마다, 화면이 읽는 세대가 있으면 바뀐 것만 받기를 먼저 하고, 처음부터 다 받는 새 세대가
 *    있으면 그 자리부터 이어받아요. 클라이언트 하나를 세 서비스가 같이 써서 호출 수 상한
 *    (실행당 20번)과 간격을 한 곳에서 세요.
 *    끝을 확인하지 못한 세대는 마지막 쪽부터 다시 받아 채우고 확인해요(`confirmEnd`).
 * 5. 받은 줄을 외부 기록으로 바꿔 서비스마다 조각 파일 하나로 써요(기록 하나마다 파일 하나가
 *    아니에요). 그 뒤 상태 파일에 조각 이름과 이어받을 자리를 적어요.
 *
 * 받은 쪽의 칸이 여기서 아는 것과 맞지 않으면(`findPageMismatch`) 그 쪽을 저장하지 않고 그 받기를
 * 멈춰요. 상태에는 `failed`, `bad_response`와 칸 이름 맞춤 검사가 남고, 다음 실행은 같은 쪽을 한 번만
 * 다시 불러 봐요. 처음부터 다 받은 새 세대는 `shouldNotPublish`를 지나야 화면이 읽는 세대가 돼요. 비었거나
 * 앞 세대보다 크게 줄었으면 버리고 앞 세대를 그대로 둬요.
 *
 * 실행이 오류로 끝나면 그 실행에서 쓴 조각을 지워요. 함수가 중간에 강제로 끝나면 그 실행에서 받은 줄은 쓰이지 않고, 상태의 이어받을 자리도 그대로라
 * 다음 실행이 같은 자리부터 다시 받아요.
 */

export interface FoodSafetyCollectLimits {
  /** 첫 바퀴에서 서비스 하나가 쓸 수 있는 쪽 수. 남은 호출은 둘째 바퀴에서 앞 서비스부터 써요. */
  firstRoundPages: number;
  /** 실행을 시작하고 이만큼 지나면 새 쪽을 부르지 않아요. 함수 한도(300초) 전에 상태를 쓰려는 거예요. */
  runBudgetMs: number;
  /** 실행 중 표시의 유효 시간. 함수 한도보다 길어야 해요. */
  leaseMs: number;
  /** 다 받은 세대가 이만큼 지나면 처음부터 다시 받아요. 원본에서 지워진 기록을 걸러내려는 거예요. */
  refreshAfterDays: number;
  /** 조각 파일 크기 합의 상한(바이트). 넘을 조각은 쓰지 않아요. */
  maxStoredBytes: number;
  /**
   * 바뀐 것만 받기의 건수가 이 수 이상이면서 처음부터 다 받은 줄 수의 90% 이상이면, 날짜 조건이 듣지
   * 않는 것으로 보고 저장하지 않아요. 그대로 두면 실행마다 전체를 한 벌씩 더 쌓아요.
   */
  suspiciousChanges: number;
  /** 처음부터 다 받기의 한 쪽 줄 수. 끝을 확인할 때 마지막 쪽이 시작한 자리를 셈해요. */
  pageSize: number;
}

export const FOODSAFETY_COLLECT_LIMITS: Readonly<FoodSafetyCollectLimits> = Object.freeze({
  // 실행당 20번을 세 서비스에 고르게 나누면 6번씩이에요.
  firstRoundPages: Math.floor(FOODSAFETY_LIMITS.maxCallsPerRun / 3),
  runBudgetMs: 200_000,
  leaseMs: 6 * 60 * 1000,
  refreshAfterDays: 14,
  maxStoredBytes: 500 * 1024 * 1024,
  suspiciousChanges: 1_000,
  pageSize: FOODSAFETY_LIMITS.pageSize,
});

/** 서비스를 부르는 차례. 건수가 적을 것으로 보이는 회수 정보부터 받아 첫 화면을 빨리 채워요. */
export const FOODSAFETY_SERVICE_ORDER: readonly FoodSafetyServiceId[] = ["I0490", "I0470", "I0030"];

export interface FoodSafetyCollectorDeps {
  blob: JsonBlobStore;
  /**
   * 예약 실행 한 번에 하나. 수집기는 키를 보지 않아요. 키가 없으면 클라이언트가 부르지 않고
   * no_key를 돌려주고, 수집기는 그 까닭을 상태에 남겨요. null도 키가 없는 것으로 봐요.
   */
  client: FoodSafetyClient | null;
  limits?: Partial<FoodSafetyCollectLimits>;
  now?: () => Date;
  runId?: string;
}

export type FoodSafetyRunOutcome = "done" | "partial" | "failed" | "skipped" | "busy";

export interface FoodSafetyServiceSummary {
  phase: "full" | "changes" | null;
  result: FoodSafetyCollectorResult | null;
  failure: FoodSafetyCollectorFailure | null;
  code: string | null;
  calls: number;
  rows: number;
  /** 이번에 조각 파일에 쓴 기록 수. */
  written: number;
  skipped: Partial<Record<SkipReason, number>>;
  fieldCheck: MergedFieldCheck | null;
}

export interface FoodSafetyRunSummary {
  outcome: FoodSafetyRunOutcome;
  skippedReason: FoodSafetySkippedReason | null;
  calls: number;
  services: Partial<Record<FoodSafetyServiceId, FoodSafetyServiceSummary>>;
}

/** `tail`은 다 받은 세대의 마지막 쪽부터 다시 받아 끝을 확인하는 받기예요. */
type TaskKind = "full" | "changes" | "tail";

interface Task {
  service: FoodSafetyServiceId;
  kind: TaskKind;
  nextStart: number;
  totalCount: number | null;
  filters: FoodSafetyFilters[FoodSafetyServiceId] | undefined;
  rows: FoodSafetyRow[];
  calls: number;
  /** 끝났으면 그 결과. 아직 이어받을 것이 있으면 null. */
  end: "complete" | "end_unconfirmed" | "failed" | null;
  failure: FoodSafetyCollectorFailure | null;
  /** 칸이나 줄 수가 맞지 않아 멈춘 쪽의 검사 결과. 그 쪽의 줄은 `rows`에 넣지 않아요. */
  mismatch: PageMismatch | null;
  /** 줄 목록을 읽을 수 없는 응답이 왔는지. 그러면 상태의 칸 이름 검사를 비워, 앞의 검사와 헷갈리지 않게 해요. */
  unreadable: boolean;
  lastCode: string | null;
  lastFetchedAt: string | null;
  lastOkAt: string | null;
}

function newRunId(): string {
  return globalThis.crypto.randomUUID();
}

function daysBetween(fromIso: string, to: Date): number {
  return (to.getTime() - Date.parse(fromIso)) / (24 * 60 * 60 * 1000);
}

/** 칸 이름 맞춤 검사 합. 상태 파일에 그대로 적을 수 있게 빈 칸 없는 모양이에요. */
export interface MergedFieldCheck {
  rows: number;
  absent: Record<string, number>;
  neverSeen: string[];
}

function mergeFieldChecks(service: FoodSafetyServiceId, checks: FieldCheck[]): MergedFieldCheck | null {
  const rows = checks.reduce((sum, check) => sum + check.rows, 0);
  if (rows === 0) return null;
  const absent: Record<string, number> = {};
  for (const check of checks) {
    for (const [field, count] of Object.entries(check.absent)) absent[field] = (absent[field] ?? 0) + (count ?? 0);
  }
  const neverSeen = expectedFields(service).filter((field) => absent[field] === rows);
  return { rows, absent, neverSeen };
}

function addCounts(into: Partial<Record<SkipReason, number>>, from: Partial<Record<SkipReason, number>>) {
  for (const [reason, count] of Object.entries(from) as Array<[SkipReason, number | undefined]>) {
    into[reason] = (into[reason] ?? 0) + (count ?? 0);
  }
}

/**
 * 이 실패가 "전체 건수 없이 줄이 빈 정상 응답"인지. 건수를 알려 주지 않는 응답에서 건수가 쪽 크기의
 * 배수면 끝 다음 쪽이 이렇게 와요. 끝일 가능성이 크지만 확인할 수 없어서, 그 받기를 끝내되 complete가
 * 아니라 end_unconfirmed로 적어요. 실패로만 두면 실행마다 같은 쪽에서 되풀이해 멈춰요.
 */
export function isEmptyWithoutTotal(failure: FoodSafetyFailure | null): boolean {
  return failure?.kind === "bad_response" && failure.detail === "empty_without_total";
}

/**
 * 줄 수가 전체 건수와 맞지 않는 쪽이 마지막 쪽이면 그 쪽. 아니면 null. 원본의 전체 건수가 실제 줄 수와 몇 건
 * 다르면 마지막 쪽은 몇 번을 다시 불러도 맞지 않아서, 앞쪽을 다 받고도 끝나지 않아요. 더 왔으면 끝을 확인한
 * 것으로 보고, 거의 다 왔거나(`endsTooEarly`) 쪽이 꽉 찼으면 받기를 끝내되 end_unconfirmed로 적어요.
 */
function uncountedLastPage({ received }: FoodSafetyFailure): FoodSafetyPage | null {
  if (!received || received.totalCount === null || received.totalCount > received.end) return null;
  return hasTooManyRows(received, received.totalCount) ? null : received;
}

/** 부른 줄보다 많이 왔거나, 안내한 건수보다 많이 넘쳤는지. 그러면 건수도 줄 번호도 믿을 수 없어요. */
function hasTooManyRows(page: FoodSafetyPage, total: number): boolean {
  return page.rows.length > page.end - page.start + 1 || page.start - 1 + page.rows.length > total * 1.01;
}

/**
 * 바뀐 것만 받기에서, 안내한 건수보다 줄이 더 왔지만 쪽이 차지 않아 그 뒤에는 없는 쪽. 아니면 null. 건수가 적어
 * 몇 줄만 더 와도 1%를 넘으니 비율은 보지 않아요. 덜 왔으면 빠진 줄을 다시 받을 길이 없어서 받지 않아요.
 */
function surplusChanges({ received }: FoodSafetyFailure): FoodSafetyPage | null {
  if (!received || received.totalCount === null) return null;
  const covered = received.start - 1 + received.rows.length;
  return covered > received.totalCount && received.rows.length <= received.end - received.start ? received : null;
}

interface PageMismatch {
  rows: number;
  skipped: Partial<Record<SkipReason, number>>;
  fieldCheck: FieldCheck;
}

/** 쪽에 줄이 이만큼 있으면 첫 쪽이 아니어도 값을 읽을 수 있는지 봐요. */
const MIN_ROWS_FOR_VALUE_CHECK = 50;

/** 이보다 큰 전체 건수는 믿지 않아요. */
const MAX_TOTAL_COUNT = 100_000_000;

/**
 * 값을 읽지 못해 뺀 줄 수. 공개기한은 값이 있는데 읽지 못한 줄만 세요. 비어 있는 공개기한은 원본이
 * 원래 그런 것일 수 있어서, 그런 줄이 많다고 받기를 멈추면 영영 다 받지 못해요.
 */
function countUnreadable(rows: readonly FoodSafetyRow[], skipped: Partial<Record<SkipReason, number>>): number {
  const oddPeriods = rows.filter((row) => {
    const value = row[PUBLIC_UNTIL_FIELD];
    return value !== undefined && value !== null && String(value).trim() !== "" && toIsoDate(value) === null;
  }).length;
  return (
    UNREADABLE_REASONS.reduce((sum, reason) => sum + (skipped[reason] ?? 0), 0) +
    Math.min(skipped.public_period_unknown ?? 0, oddPeriods)
  );
}

/**
 * 다 받은 새 세대를 화면이 읽는 세대로 바꾸면 안 되는지 봐요. 바꿔도 되면 false.
 * 기록이 0건이거나, 읽지 못한 줄이 절반을 넘거나, 앞 세대의 절반보다 적으면 바꾸지 않아요.
 */
function shouldNotPublish(built: FoodSafetyGeneration, previous: FoodSafetyGeneration | null): boolean {
  if (built.recordCount === 0) return true;
  if (built.unreadableRows * 2 > built.fullRows) return true;
  return previous !== null && built.fullRecords * 2 < previous.fullRecords;
}

/**
 * 바뀐 줄 가운데 공개기한이 끝났거나 읽을 수 없게 된 기록의 ID. 앞 조각에 남은 옛 기록을 화면에서
 * 빼려고 조각에 함께 적어요.
 */
function withdrawnIds(service: FoodSafetyServiceId, rows: readonly FoodSafetyRow[], today: string): string[] {
  const kept = new Set(toRecords(service, rows, { today }).records.map((record) => record.recordId));
  const ids = new Set<string>();
  for (const row of rows) {
    const { skipped } = toRecords(service, [row], { today });
    if (!skipped.public_period_ended && !skipped.public_period_unknown) continue;
    const id = String(row[SERVICE_SPECS[service].idField]).trim();
    if (!kept.has(id)) ids.add(id);
  }
  return [...ids];
}

/** 줄의 값을 읽지 못해 뺀 까닭. 공개기한이 지났거나 겹쳐서 뺀 것은 칸을 제대로 읽은 것이라 넣지 않아요. */
const UNREADABLE_REASONS: readonly SkipReason[] = ["missing_id", "missing_name", "bad_date"];

/** 없으면 기록을 하나도 만들 수 없는 칸. */
function requiredFields(service: FoodSafetyServiceId): string[] {
  const spec = SERVICE_SPECS[service];
  return [spec.idField, spec.nameField, spec.dateField, ...(service === "I0470" ? [PUBLIC_UNTIL_FIELD] : [])];
}

/**
 * 받은 쪽의 칸이 여기서 아는 것과 다른지 봐요. 맞으면 null.
 *
 * - 꼭 있어야 하는 칸 이름이 어느 줄에도 없으면 맞지 않는 거예요.
 * - 처음부터 다 받기의 첫 쪽과 줄이 많은 쪽(`checkValues`)은 칸 이름이 있어도 값을 읽을 수 있는 줄이
 *   하나도 없으면(날짜 꼴이 다른 것 같은 때) 맞지 않는 것으로 봐요. 줄이 몇 개뿐인 쪽은 값이 잘못된
 *   줄 하나 때문에 실행마다 멈추지 않게 이 검사를 하지 않아요.
 *
 * 이대로 두면 기록이 0건인데도 다 받은 것으로 끝나, 빈 세대가 화면이 읽는 세대가 돼요.
 */
function findPageMismatch(
  service: FoodSafetyServiceId,
  rows: readonly FoodSafetyRow[],
  options: { today: string; checkValues: boolean },
): PageMismatch | null {
  if (rows.length === 0) return null;
  const { skipped, fieldCheck } = toRecords(service, rows, { today: options.today });
  const nameMissing = requiredFields(service).some((field) => fieldCheck.neverSeen.includes(field));
  const unreadable = countUnreadable(rows, skipped);
  if (!nameMissing && !(options.checkValues && unreadable === rows.length)) return null;
  return { rows: rows.length, skipped, fieldCheck };
}

export async function runFoodSafetyCollector(deps: FoodSafetyCollectorDeps): Promise<FoodSafetyRunSummary> {
  const limits: FoodSafetyCollectLimits = { ...FOODSAFETY_COLLECT_LIMITS, ...deps.limits };
  const now = deps.now ?? (() => new Date());
  const runId = deps.runId ?? newRunId();
  const { blob } = deps;
  const startedAt = now();
  const today = kstDate(startedAt.getTime());

  const stored = await readFoodSafetyState(blob, { fresh: true });
  let state: FoodSafetyState = stored?.value ?? emptyFoodSafetyState();
  let etag: string | null = stored?.etag ?? null;

  async function save(next: FoodSafetyState): Promise<void> {
    next.updatedAt = now().toISOString();
    etag = etag
      ? await blob.write(FOODSAFETY_STATE_PATH, next, { ifMatch: etag })
      : await blob.write(FOODSAFETY_STATE_PATH, next, { createOnly: true });
    state = next;
  }

  const leaseActive = state.lease !== null && Date.parse(state.lease.until) > startedAt.getTime();

  /** 옮기는 칸이 늘기 전에 받은 세대인지. 처음부터 다시 받아야 새 칸이 생겨요. */
  const isOutdated = (service: FoodSafetyServiceId, generation: FoodSafetyGeneration) =>
    generation.fieldsVersion < FIELDS_VERSION[service];

  const allConfirmed = FOODSAFETY_SERVICE_IDS.every((id) => {
    const { published } = state.services[id];
    return published?.endConfirmed && !isOutdated(id, published);
  });

  const skippedReason: FoodSafetySkippedReason | null = !deps.client
    ? "no_key"
    : allConfirmed && isDaytimeLimitWindow(startedAt.getTime())
      ? "daytime_window"
      : null;
  if (skippedReason) {
    // 부르지 않은 실행도 까닭을 남겨요. 다른 실행이 돌고 있으면 그 실행의 상태를 건드리지 않아요.
    if (!leaseActive) {
      try {
        await save({ ...state, lastRunAt: startedAt.toISOString(), skippedReason });
      } catch (error) {
        if (!(error instanceof PreconditionFailed)) throw error;
      }
    }
    return { outcome: "skipped", skippedReason, calls: 0, services: {} };
  }
  const client = deps.client as FoodSafetyClient;

  if (leaseActive) return { outcome: "busy", skippedReason: null, calls: 0, services: {} };
  try {
    await save({
      ...state,
      lastRunAt: startedAt.toISOString(),
      skippedReason: null,
      lease: { runId, until: new Date(startedAt.getTime() + limits.leaseMs).toISOString() },
    });
  } catch (error) {
    if (error instanceof PreconditionFailed) return { outcome: "busy", skippedReason: null, calls: 0, services: {} };
    throw error;
  }

  /** 이번 실행에서 쓴 조각. 상태 파일에 적히기 전에 오류가 나면 지워요. */
  let unsavedShards: string[] = [];

  try {
    return await collect();
  } catch (error) {
    // 남겨 두면 어느 세대에도 들지 않아 지워지지 않고, 저장 상한에도 세어지지 않아요.
    try {
      if (unsavedShards.length > 0) await blob.remove?.(unsavedShards);
    } catch {
      // 첫 오류를 남겨요.
    }
    // 실행 중 표시만 지우고 오류를 다시 던져요. 지우기도 실패하면 표시는 유효 시간이 지나 풀려요.
    try {
      await save({ ...structuredClone(state), lease: null });
    } catch {
      // 첫 오류를 남겨요.
    }
    throw error;
  }

  async function collect(): Promise<FoodSafetyRunSummary> {
    const next = structuredClone(state);

    // 앞 실행에서 물러난 조각을 지워요.
    const retired = FOODSAFETY_SERVICE_IDS.flatMap((id) => next.services[id].retired);
    if (retired.length > 0 && blob.remove) {
      await blob.remove(retired);
      for (const id of FOODSAFETY_SERVICE_IDS) next.services[id].retired = [];
    }

    /** 받던 세대를 버려요. 조각은 다음 실행에서 지워요. */
    function discardBuilding(service: FoodSafetyServiceId, s: FoodSafetyServiceState): void {
      if (!s.building) return;
      const { id, shards } = s.building;
      s.retired.push(...shards.map((shard) => shardPathname(service, id, shard)));
      s.building = null;
    }

    const tasks = new Map<FoodSafetyServiceId, Task[]>();
    for (const service of FOODSAFETY_SERVICE_ORDER) {
      const s = next.services[service];
      const list: Task[] = [];
      // 오늘 바뀐 것은 19시가 지나야 받을 수 있어요. 그 전이면 부르지 않고 다음 실행에 맡겨요.
      if (s.published && (s.published.changesSince < today || canFetchTodaysChanges(startedAt.getTime()))) {
        const cursor = s.published.changesCursor;
        list.push(newTask(service, "changes", cursor?.nextStart ?? 1, cursor?.totalCount ?? null, {
          changedSince: s.published.changesSince,
        }));
      }
      if (
        s.building &&
        (isOutdated(service, s.building) || daysBetween(s.building.progressedAt, startedAt) >= limits.refreshAfterDays)
      ) {
        // 옛 칸으로 받던 세대와, 같은 자리에서 오래 멈춰 있던 세대는 버리고 처음부터 다시 받아요.
        discardBuilding(service, s);
      }
      const refreshDue =
        s.published !== null &&
        (isOutdated(service, s.published) || daysBetween(s.published.completedAt, startedAt) >= limits.refreshAfterDays) &&
        (s.refreshBlockedUntil === null || Date.parse(s.refreshBlockedUntil) <= startedAt.getTime());
      if (!s.building && (!s.published || refreshDue)) {
        s.building = {
          id: `${today}-${runId.slice(0, 8)}`,
          startedOn: today,
          shards: [],
          recordCount: 0,
          bytes: 0,
          fullRows: 0,
          fullRecords: 0,
          unreadableRows: 0,
          fieldsVersion: FIELDS_VERSION[service],
          progressedAt: startedAt.toISOString(),
          cursor: { nextStart: 1, totalCount: null },
        };
      }
      if (s.building) {
        list.push(newTask(service, "full", s.building.cursor.nextStart, s.building.cursor.totalCount, undefined));
      }
      tasks.set(service, list);
    }

    let outOfCalls = false;
    let noKey = false;
    const timeLeft = () => now().getTime() - startedAt.getTime() < limits.runBudgetMs;

    /** 저장하지 않는 쪽의 검사. 몇 줄이 왔는지 상태에서 볼 수 있어요. */
    function checkPage(service: FoodSafetyServiceId, rows: readonly FoodSafetyRow[]): PageMismatch {
      return { rows: rows.length, ...toRecords(service, rows, { today }) };
    }

    /** 응답이 알려 준 건수에 크게 못 미친 채 끝났는지. 받는 사이 몇 건 지워진 것은 봐줘요(1%). */
    function endsTooEarly(covered: number, knownTotal: number | null): boolean {
      return knownTotal !== null && covered < knownTotal * 0.99;
    }

    function ignoresDateFilter(service: FoodSafetyServiceId, count: number): boolean {
      const fullRows = next.services[service].published?.fullRows ?? 0;
      return count >= limits.suspiciousChanges && count >= fullRows * 0.9;
    }

    /**
     * 끝을 확인하지 못한 세대의 마지막 쪽부터 끝까지 다시 받아요. 받은 줄을 모두 저장해서, 그때 덜 받은 줄이나 그
     * 뒤에 생긴 줄이 있어도 채운 다음에 확인한 것으로 해요. 안내한 건수가 실제 줄 수보다 적을 때가 있어서, 마지막 줄
     * 번호부터 부르면 "자료 없음"이 올 수 있어요. 그래서 쪽이 꽉 찼으면 반 쪽 겹치게 다음을 불러, 차지 않은 쪽이 올
     * 때까지 봐요. 끝까지 온 것을 모르면 저장하지 않고 그대로 둬요.
     */
    async function confirmEnd(service: FoodSafetyServiceId): Promise<Task | null> {
      const { published, building } = next.services[service];
      if (!published || published.endConfirmed || building || published.fullRows === 0) return null;
      const lastPage = Math.floor((published.fullRows - 1) / limits.pageSize) * limits.pageSize + 1;
      const task = newTask(service, "tail", lastPage, null, undefined);
      const overlap = Math.floor(limits.pageSize / 2);
      while (task.end === null && !outOfCalls && timeLeft()) {
        const known = task.rows.length === 0 ? 0 : overlap;
        const answer = await client.fetchPage(service, { start: tailEnd(task) + 1 - known });
        if (!answer.ok && (answer.kind === "budget_exhausted" || answer.kind === "no_key")) {
          outOfCalls = true;
          noKey ||= answer.kind === "no_key";
          break;
        }
        const at = now().toISOString();
        task.calls += 1;
        task.lastFetchedAt = at;
        task.lastCode = publicResultCode(answer.code);
        const page = answer.ok ? answer : answer.received;
        if (!page && !answer.ok) task.failure = answer.kind;
        const total = page?.totalCount ?? null;
        const covered = page ? page.start - 1 + page.rows.length : 0;
        const full = page?.rows.length === limits.pageSize;
        const lost = covered < (full ? tailEnd(task) : Math.max(tailEnd(task), published.fullRows));
        if (!page || total === null || hasTooManyRows(page, total) || lost || (!full && total > covered)) {
          task.end = "end_unconfirmed";
          break;
        }
        task.mismatch = findPageMismatch(service, page.rows, { today, checkValues: page.rows.length >= MIN_ROWS_FOR_VALUE_CHECK });
        if (task.mismatch) {
          task.failure = "bad_response";
          task.end = "failed";
          break;
        }
        task.rows.push(...page.rows.slice(known));
        task.lastOkAt = at;
        if (!full) task.end = "complete";
      }
      if (task.end !== "complete") {
        task.rows = [];
        task.end ??= "end_unconfirmed";
      }
      return task;
    }

    async function work(task: Task, maxPages: number): Promise<number> {
      let pages = 0;
      while (task.end === null && pages < maxPages && !outOfCalls && timeLeft()) {
        const answer = await client.fetchPage(task.service, { start: task.nextStart, filters: task.filters });
        const at = now().toISOString();
        const page = answer.ok ? answer : ((task.kind === "changes" ? surplusChanges(answer) : uncountedLastPage(answer)) ?? answer);
        if (!page.ok) {
          if (page.kind === "budget_exhausted") {
            outOfCalls = true;
            break;
          }
          if (page.kind === "no_key") {
            // 부르지 않았어요. 서비스 결과는 그대로 두고 실행의 까닭으로만 남겨요.
            noKey = true;
            outOfCalls = true;
            break;
          }
          task.calls += 1;
          task.lastFetchedAt = at;
          task.lastCode = publicResultCode(page.code);
          task.failure = page.kind;
          if (page.received) {
            task.mismatch = checkPage(task.service, page.received.rows);
            // 안내한 건수를 상태에 남겨, 온 줄 수(칸 이름 검사의 줄 수)와 견줄 수 있게 해요.
            if (task.kind === "changes") task.totalCount = page.received.totalCount;
          }
          else if (page.kind === "bad_response") task.unreadable = true;
          task.end =
            isEmptyWithoutTotal(page) && !endsTooEarly(task.nextStart - 1, task.totalCount) ? "end_unconfirmed" : "failed";
          if (task.end === "end_unconfirmed") task.lastOkAt = at;
          break;
        }
        pages += 1;
        task.calls += 1;
        task.lastFetchedAt = at;
        task.lastOkAt = at;
        task.lastCode = publicResultCode(page.code);
        const covered = page.start - 1 + page.rows.length;
        const total = page.totalCount;
        // 줄이 온 쪽에서 응답이 알려 준 새 건수는 믿고, 빈 쪽이나 건수 없는 쪽은 앞에서 안 건수와 견줘요.
        const size = page.end - page.start + 1;
        const finished = total !== null ? total <= page.end : page.rows.length < size;
        // 안내한 건수보다 몇 줄 더 왔어도 쪽이 차지 않았으면 그 뒤에는 없어요.
        const over = total !== null && total < covered && page.rows.length > 0 && page.rows.length < size;
        // 꽉 찬 쪽은 건수가 딱 맞아도 뒤에 더 있을 수 있어요. 다음 실행이 끝을 확인해요(`confirmEnd`).
        const full = task.kind === "full" && page.rows.length === limits.pageSize;
        const confirmed = (total === covered && !full) || over;
        const untrusted =
          (total !== null && total > MAX_TOTAL_COUNT) ||
          (finished && !confirmed && endsTooEarly(covered, Math.max(total ?? 0, task.totalCount ?? 0))) ||
          (task.kind === "changes" && ignoresDateFilter(task.service, total ?? covered));
        if (untrusted) {
          if (!answer.ok) task.mismatch = checkPage(task.service, page.rows);
          task.failure = "bad_response";
          task.end = "failed";
          break;
        }
        task.mismatch = findPageMismatch(task.service, page.rows, {
          today,
          checkValues: (task.kind === "full" && page.start === 1) || page.rows.length >= MIN_ROWS_FOR_VALUE_CHECK,
        });
        if (task.mismatch) {
          // 이 쪽은 저장하지 않고, 이어받을 자리도 이 쪽에 그대로 둬요.
          task.failure = "bad_response";
          task.end = "failed";
          break;
        }
        task.rows.push(...page.rows);
        task.totalCount = total ?? task.totalCount;
        // 앞쪽을 받은 뒤 "자료 없음"이 오면 끝으로 보되, 확인한 것은 아니에요.
        if (finished) task.end = total === null || confirmed ? "complete" : "end_unconfirmed";
        else task.nextStart = page.end + 1;
      }
      return pages;
    }

    // 첫 바퀴: 서비스마다 같은 쪽 수까지. 바뀐 것만 받기를 먼저 해요.
    for (const service of FOODSAFETY_SERVICE_ORDER) {
      let allowance = limits.firstRoundPages;
      for (const task of tasks.get(service) ?? []) allowance -= await work(task, allowance);
    }
    // 끝을 확인하지 못한 세대는 한 번 더 확인해요. 화면이 "끝까지 받았는지 모른다"고 오래 적지 않게요.
    const tails: Task[] = [];
    for (const service of FOODSAFETY_SERVICE_ORDER) {
      const tail = await confirmEnd(service);
      if (tail) tails.push(tail);
    }
    // 둘째 바퀴: 남은 호출을 앞 서비스부터.
    for (const service of FOODSAFETY_SERVICE_ORDER) {
      for (const task of tasks.get(service) ?? []) await work(task, Number.POSITIVE_INFINITY);
    }

    // 끝부터 받은 줄이 가장 새것이라, 바뀐 것보다 나중에 저장해요.
    for (const tail of tails) tasks.get(tail.service)?.push(tail);

    const summaries: Partial<Record<FoodSafetyServiceId, FoodSafetyServiceSummary>> = {};
    let totalBytes = FOODSAFETY_SERVICE_IDS.reduce((sum, id) => {
      const s = next.services[id];
      return sum + (s.published?.bytes ?? 0) + (s.building?.bytes ?? 0);
    }, 0);

    for (const service of FOODSAFETY_SERVICE_ORDER) {
      const s = next.services[service];
      const list = tasks.get(service) ?? [];
      const summary: FoodSafetyServiceSummary = {
        phase: s.building ? "full" : s.published ? "changes" : null,
        result: null,
        failure: null,
        code: null,
        calls: 0,
        rows: 0,
        written: 0,
        skipped: {},
        fieldCheck: null,
      };
      const checks: FieldCheck[] = [];
      let mismatchCheck: FieldCheck | null = null;
      let unreadable = false;
      const results: FoodSafetyCollectorResult[] = [];

      for (const task of list) {
        if (task.calls === 0) continue;
        summary.calls += task.calls;
        summary.rows += task.rows.length + (task.mismatch?.rows ?? 0);
        if (task.lastCode !== null) summary.code = task.lastCode;
        if (task.failure) summary.failure = task.failure;
        s.lastFetchedAt = task.lastFetchedAt ?? s.lastFetchedAt;
        if (task.lastOkAt) s.lastSuccessfulFetchAt = task.lastOkAt;

        const converted = toRecords(task.service, task.rows, { today });
        checks.push(converted.fieldCheck);
        addCounts(summary.skipped, converted.skipped);

        unreadable ||= task.unreadable;
        if (task.mismatch) {
          mismatchCheck = task.mismatch.fieldCheck;
          addCounts(summary.skipped, task.mismatch.skipped);
        }

        const target = task.kind === "full" ? s.building : s.published;
        if (!target) continue;
        const removed = task.kind !== "full" ? withdrawnIds(service, task.rows, today) : [];
        let wrote = true;
        if (converted.records.length > 0 || removed.length > 0) {
          const name = `${String(target.shards.length).padStart(4, "0")}-${task.kind}-${runId.slice(0, 8)}`;
          const document = {
            service,
            generation: target.id,
            kind: task.kind,
            fetchedAt: task.lastFetchedAt,
            records: converted.records,
            ...(removed.length > 0 ? { removed } : {}),
          };
          // 한글은 UTF-8로 3바이트라 글 길이가 아니라 바이트로 세요.
          const bytes = new TextEncoder().encode(JSON.stringify(document)).length;
          if (totalBytes + bytes > limits.maxStoredBytes) {
            // 저장 한도를 넘을 조각은 쓰지 않고, 이어받을 자리도 그대로 둬요.
            wrote = false;
            if (task.kind === "full" && s.published) {
              // 새 세대까지 둘 자리가 없어요. 받던 것을 비워 바뀐 것만 받기는 이어지게 해요.
              discardBuilding(service, s);
              s.refreshBlockedUntil = new Date(
                startedAt.getTime() + limits.refreshAfterDays * 24 * 60 * 60 * 1000,
              ).toISOString();
            }
            summary.failure = "storage_cap";
            results.push("failed");
          } else {
            const pathname = shardPathname(service, target.id, name);
            unsavedShards.push(pathname);
            await blob.write(pathname, document, { createOnly: true, gzip: true });
            totalBytes += bytes;
            target.shards.push(name);
            // 끝을 확인하며 다시 받은 줄은 이미 센 것이라, 늘어난 줄만 세요.
            target.recordCount += task.kind === "tail" ? tailEnd(task) - target.fullRows : converted.records.length;
            target.bytes += bytes;
            summary.written += converted.records.length;
          }
        }
        if (!wrote) continue;

        if (task.kind === "full" && s.building) {
          s.building.fullRows += task.rows.length;
          s.building.fullRecords += converted.records.length;
          s.building.unreadableRows += countUnreadable(task.rows, converted.skipped);
          const ended = task.end === "complete" || task.end === "end_unconfirmed";
          if (ended && shouldNotPublish(s.building, s.published)) {
            // 앞 세대를 그대로 두고, 다음 실행이 처음부터 다시 받아요.
            discardBuilding(service, s);
            summary.failure = "bad_response";
            results.push("failed");
            continue;
          }
        }
        const result: FoodSafetyCollectorResult = task.end === null ? "partial" : task.end;
        results.push(result);
        if (task.kind === "full" && s.building) {
          if (task.end === "complete" || task.end === "end_unconfirmed") {
            if (s.published) {
              s.retired.push(...s.published.shards.map((shard) => shardPathname(service, s.published!.id, shard)));
            }
            const { cursor: _cursor, progressedAt: _progressedAt, ...built } = s.building;
            void _cursor;
            void _progressedAt;
            s.published = {
              ...built,
              completedAt: now().toISOString(),
              changesSince: built.startedOn,
              changesCursor: null,
              endConfirmed: task.end === "complete",
            };
            s.building = null;
            s.refreshBlockedUntil = null;
          } else {
            // partial이거나 failed: 실패한 쪽(또는 다음 쪽)부터 이어받아요.
            if (task.nextStart > s.building.cursor.nextStart) s.building.progressedAt = now().toISOString();
            s.building.cursor = { nextStart: task.nextStart, totalCount: task.totalCount };
          }
        } else if (task.kind === "changes" && s.published) {
          if (task.end === "complete" || task.end === "end_unconfirmed") {
            // 이번 실행을 시작한 날부터 다시 받아요. 같은 날 바뀐 것을 놓치지 않으려고 하루를 겹쳐요.
            s.published.changesSince = today;
            s.published.changesCursor = null;
          } else {
            s.published.changesCursor = { nextStart: task.nextStart, totalCount: task.totalCount };
          }
        } else if (task.kind === "tail" && s.published && task.end === "complete") {
          s.published.fullRows = tailEnd(task);
          s.published.endConfirmed = true;
        }
      }

      if (summary.calls === 0) continue;
      summary.result = results.includes("failed")
        ? "failed"
        : results.includes("partial")
          ? "partial"
          : results.includes("end_unconfirmed")
            ? "end_unconfirmed"
            : "complete";
      // 멈춘 쪽이 있으면 그 쪽의 검사만 남겨요. 앞쪽의 맞는 줄과 합치면 없던 칸 이름이 가려져요.
      summary.fieldCheck = mergeFieldChecks(service, mismatchCheck ? [mismatchCheck] : checks);
      summary.phase = s.building || !s.published ? "full" : "changes";
      s.lastResult = summary.result;
      s.lastFailure = summary.failure;
      s.lastCode = summary.code;
      if (summary.fieldCheck) s.fieldCheck = summary.fieldCheck;
      if (mismatchCheck?.rows === 0) s.fieldCheck = { rows: 0, absent: {}, neverSeen: [] };
      if (unreadable && summary.result === "failed") s.fieldCheck = null;
      summaries[service] = summary;
    }

    next.lease = null;
    if (noKey) next.skippedReason = "no_key";
    // 상태 쓰기가 오류로 끝나도 실제로는 쓰였을 수 있어요. 저장소가 안에서 다시 시도하다가 표지가 맞지
    // 않는다고 답할 수도 있어서, 여기부터는 어떤 오류에도 조각을 지우지 않아요. 남는 조각보다 상태가
    // 가리키는 조각을 지우는 쪽이 훨씬 나빠요.
    unsavedShards = [];
    await save(next);
    if (noKey) return { outcome: "skipped", skippedReason: "no_key", calls: 0, services: {} };

    const all = Object.values(summaries);
    const outcome: FoodSafetyRunOutcome = all.some((x) => x?.result === "failed")
      ? "failed"
      : all.some((x) => x?.result === "partial")
        ? "partial"
        : "done";
    return { outcome, skippedReason: null, calls: client.callsUsed(), services: summaries };
  }
}

/** 끝을 확인하며 다시 받은 줄의 마지막 번호. */
function tailEnd(task: Task): number {
  return task.nextStart - 1 + task.rows.length;
}

function newTask(
  service: FoodSafetyServiceId,
  kind: TaskKind,
  nextStart: number,
  totalCount: number | null,
  filters: FoodSafetyFilters[FoodSafetyServiceId] | undefined,
): Task {
  return {
    service,
    kind,
    nextStart,
    totalCount,
    filters,
    rows: [],
    calls: 0,
    end: null,
    failure: null,
    mismatch: null,
    unreadable: false,
    lastCode: null,
    lastFetchedAt: null,
    lastOkAt: null,
  };
}

export type { FoodSafetyServiceState };
