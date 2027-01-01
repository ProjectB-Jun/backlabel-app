import "server-only";
import type {
  GenRankCall,
  GenRankConditionalRequest,
  GenRankEndpoint,
  GenRankFailure,
  GenRankResponseMeta,
  GenRankResult,
  GenRankValidators,
  SnapshotKey,
  SnapshotParams,
  SourceUrl,
  WeekStart,
} from "@/lib/contracts";
import { PreconditionFailed, type JsonBlobStore } from "./blob-store";
import { COLLECTOR_STATE_PATH, GENRANK_SOURCE, bodyHash, canonicalParams, snapshotKeyId } from "./keys";
import { withoutWeekParams, type CollectItem, type CollectLimits, type CollectPlan } from "./plan";
import { emptyCollectorState, readCollectorState, type CollectorState } from "./state";
import { createSnapshotStore, type StoredSnapshot } from "./store";
import { kstDate, kstWeekStart, laterWeek, nextKstMidnight } from "./time";

/**
 * 이어받는 수집기.
 *
 * 한 번 실행하면:
 * 1. 상태 파일을 읽고, 다른 실행이 돌고 있거나 429로 쉬는 중이면 아무것도 부르지 않아요.
 * 2. 호출 몇 건(`persistEvery`)씩 예산을 먼저 잡아 상태 파일에 써요. 첫 쓰기가 실행 중
 *    표시를 겸해요. 함수가 중간에 강제로 끝나도 호출 수가 모자라게 세지 않아요(남는
 *    쪽으로만 틀려요).
 * 3. 측정 상태를 먼저 불러 저장해요.
 * 4. 측정이 끝난 주가 있으면 그 주의 경로를 계획 순서대로, 아직 안 받은 것만 받아요.
 *    받은 열쇠는 예산을 잡을 때마다 상태 파일에 함께 남겨 다음 실행이 이어받아요.
 * 5. 쓰지 않은 예산을 돌려놓고 실행 중 표시를 지워요.
 *
 * 실패해도 이미 있는 저장본은 지우거나 덮지 않아요. 화면은 지난 저장본과 그 측정 주를
 * 계속 보여 줘요.
 */

/** 접근 함수 하나. 매개변수 모양은 경로마다 달라서 수집기는 저장본 매개변수 모양으로 넘겨요. */
export type CollectorCall = GenRankCall<SnapshotParams, unknown>;

/** 경로 이름 → 접근 함수. 1번 묶음의 함수를 수집기 경로(app/api/collect)에서 이어 줘요. */
export type GenRankCallers = Partial<Record<GenRankEndpoint, CollectorCall>>;

export interface CollectorDeps {
  blob: JsonBlobStore;
  plan: CollectPlan;
  callers: GenRankCallers;
  limits: CollectLimits;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  runId?: string;
}

export type CollectOutcome =
  | "done" // 할 일을 다 했어요(받을 것이 없거나 다 받음).
  | "partial" // 한 실행 한도나 시간이 다해 멈췄어요. 다음 실행이 이어받아요.
  | "budget_exhausted" // 하루나 주 예산을 다 썼어요.
  | "paused" // 429로 쉬는 중이에요.
  | "stopped" // 실패를 받아 멈췄어요(stoppedBecause에 종류).
  | "busy" // 다른 실행이 돌고 있어요.
  | "not_connected"; // 접근 함수가 아직 이어지지 않았어요.

/** 측정 상태를 다시 읽어야 해요(부른 쪽이 넘긴 측정 주가 낡음). */
class StaleWeek extends Error {}

export interface CollectRunSummary {
  outcome: CollectOutcome;
  calls: number;
  written: number;
  latestWeek: WeekStart | null;
  finishedWeek: WeekStart | null;
  progress: { weekStart: WeekStart; done: number; total: number } | null;
  /** 이번 실행에서 순위 밖으로 기록한 경로 수. */
  absent: number;
  stoppedBecause: string | null;
}

class StopRun extends Error {
  constructor(
    readonly outcome: CollectOutcome,
    readonly reason: string | null,
  ) {
    super(reason ?? outcome);
  }
}


function remainingSaysStop(meta: GenRankResponseMeta): string | null {
  const r = meta.remaining;
  if (!r) return null;
  if (r.perMonth !== null && r.perMonth <= 0) return "API가 알려 준 한 달 남은 호출이 0이에요";
  if (r.perDay !== null && r.perDay <= 0) return "API가 알려 준 하루 남은 호출이 0이에요";
  return null;
}

export async function runCollector(deps: CollectorDeps): Promise<CollectRunSummary> {
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const { blob, plan, callers, limits } = deps;
  const runId = deps.runId ?? `${now().getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const startedAt = now().getTime();
  const store = createSnapshotStore(blob);

  const summary: CollectRunSummary = {
    outcome: "done",
    calls: 0,
    written: 0,
    latestWeek: null,
    finishedWeek: null,
    progress: null,
    absent: 0,
    stoppedBecause: null,
  };

  /** 저장본 열쇠. 매개변수가 틀려 만들 수 없으면 null이고, 그 경로는 건너뛰어요. */
  function itemKey(item: CollectItem, params: SnapshotParams): SnapshotKey | null {
    const key = plan.keyFor(item, withoutWeekParams(params));
    if (!key) return null;
    return { source: GENRANK_SOURCE, path: key.path, params: canonicalParams(withoutWeekParams(key.params)) };
  }

  function itemId(item: CollectItem): string {
    const key = itemKey(item, item.params);
    return key ? snapshotKeyId(key) : `invalid:${item.endpoint}:${JSON.stringify(canonicalParams(item.params))}`;
  }

  /** 이번 실행에서 순위 밖으로 본 열쇠 ID와 계획 항목 ID(측정 주별). 실행 끝에 한 번에 남겨요. */
  const absentByWeek = new Map<WeekStart, Array<{ keyId: string; itemId: string }>>();

  // 1. 상태 읽기
  const stored = await readCollectorState(blob, { fresh: true });
  const state: CollectorState = stored?.value ?? emptyCollectorState(kstDate(now()), kstWeekStart(now()));
  summary.latestWeek = state.latestWeek;
  summary.finishedWeek = state.finishedWeek;

  if (!callers[plan.status.endpoint]) {
    return { ...summary, outcome: "not_connected", stoppedBecause: "측정 상태 접근 함수가 이어지지 않았어요" };
  }
  if (state.lease && Date.parse(state.lease.until) > now().getTime()) {
    return { ...summary, outcome: "busy" };
  }
  if (state.pausedUntil && Date.parse(state.pausedUntil) > now().getTime()) {
    return { ...summary, outcome: "paused", stoppedBecause: `쉬는 끝: ${state.pausedUntil}` };
  }

  /** 상태 파일의 표지. null이면 이번 실행이 아직 상태 파일을 쓰지 않았어요. */
  let etag: string | null = null;
  /** 다른 실행이 상태 파일을 먼저 고쳤어요. 그 뒤로는 상태 파일을 쓰지 않아요. */
  let lostState = false;
  /** 미리 잡아 두고 아직 쓰지 않은 호출 수. */
  let reservedLeft = 0;
  let lastCallAt: number | null = null;
  /** 마지막 응답의 남은 한도가 0이라 더 부르면 안 되는 까닭. */
  let quotaStop: string | null = null;

  /** 상태 파일을 써요. 처음에는 실행 중 표시를 겸해 조건부로 만들거나 고쳐 써요. */
  async function persist(): Promise<void> {
    state.updatedAt = now().toISOString();
    const options =
      etag !== null ? { ifMatch: etag } : stored ? { ifMatch: stored.etag } : { createOnly: true as const };
    try {
      etag = await blob.write(COLLECTOR_STATE_PATH, state, options);
    } catch (error) {
      if (error instanceof PreconditionFailed) {
        lostState = true;
        throw new StopRun("busy", "다른 실행이 상태 파일을 먼저 고쳤어요");
      }
      throw error;
    }
  }

  function resetBudgetIfNewPeriod() {
    const day = kstDate(now());
    const week = kstWeekStart(now());
    if (state.budget.day !== day) state.budget = { ...state.budget, day, dayCalls: 0 };
    if (state.budget.week !== week) state.budget = { ...state.budget, week, weekCalls: 0 };
  }

  /** 잡아 둔 예산이 없으면 몇 건을 새로 잡아 상태 파일에 먼저 써요. */
  async function ensureReservation(): Promise<void> {
    if (reservedLeft > 0) return;
    resetBudgetIfNewPeriod();
    const dayLeft = limits.perDay - state.budget.dayCalls;
    const weekLeft = limits.perWeek - state.budget.weekCalls;
    const runLeft = limits.perRun - summary.calls;
    if (dayLeft <= 0) throw new StopRun("budget_exhausted", "하루 예산을 다 썼어요");
    if (weekLeft <= 0) throw new StopRun("budget_exhausted", "주 예산을 다 썼어요");
    if (runLeft <= 0) throw new StopRun("partial", "한 실행 호출 한도에 닿았어요");
    const n = Math.min(limits.persistEvery, dayLeft, weekLeft, runLeft);
    state.budget.dayCalls += n;
    state.budget.weekCalls += n;
    reservedLeft = n;
    state.lease = { runId, until: new Date(now().getTime() + limits.leaseMs).toISOString() };
    await persist();
  }

  /** 예산을 확인하고, 간격을 지켜 한 번 불러요. */
  async function call(
    item: CollectItem,
    params: SnapshotParams,
    conditional: GenRankConditionalRequest | null,
  ): Promise<GenRankResult<unknown>> {
    if (summary.calls >= limits.perRun) throw new StopRun("partial", "한 실행 호출 한도에 닿았어요");
    const wait = lastCallAt === null ? 0 : Math.max(0, lastCallAt + limits.minIntervalMs - now().getTime());
    if (now().getTime() + wait - startedAt >= limits.runBudgetMs) {
      throw new StopRun("partial", "실행 시간 예산에 닿았어요");
    }
    const caller = callers[item.endpoint];
    if (!caller) throw new StopRun("not_connected", `${item.endpoint} 접근 함수가 이어지지 않았어요`);
    await ensureReservation();
    if (wait > 0) await sleep(wait);

    lastCallAt = now().getTime();
    summary.calls += 1;
    reservedLeft -= 1;

    const outcome = await caller(params, conditional ? { conditional } : undefined);
    quotaStop = remainingSaysStop(outcome.meta);
    state.last = {
      endpoint: item.endpoint,
      at: outcome.meta.receivedAt,
      httpStatus: outcome.meta.httpStatus,
      remaining: outcome.meta.remaining,
      result: outcome.status === "failed" ? outcome.kind : outcome.status,
    };
    if (outcome.status !== "failed") state.lastSuccessAt = outcome.meta.receivedAt;
    return outcome;
  }

  /** 실패를 처리해요. 이번 실행을 멈춰야 하면 StopRun을 던지고, 아니면 다음에 할 일을 돌려줘요. */
  async function handleFailure(
    outcome: GenRankFailure,
    item: CollectItem,
    params: SnapshotParams,
    week: WeekStart | null,
    keyId: string,
  ): Promise<"retry" | "skip" | "later"> {
    switch (outcome.kind) {
      case "rate_limited": {
        const seconds = outcome.retryAfterSeconds ?? limits.defaultRetryAfterSeconds;
        state.pausedUntil = new Date(now().getTime() + seconds * 1000).toISOString();
        throw new StopRun("paused", "분당 한도를 넘었어요(429)");
      }
      case "quota": {
        state.pausedUntil = (
          outcome.retryAfterSeconds !== null
            ? new Date(now().getTime() + outcome.retryAfterSeconds * 1000)
            : nextKstMidnight(now())
        ).toISOString();
        throw new StopRun("paused", "하루나 한 달 한도를 넘었어요(429)");
      }
      case "moved": {
        const oldId = item.idParam ? params[item.idParam] : undefined;
        if (oldId === undefined) return "skip";
        state.moved[String(oldId)] = outcome.movedToId;
        // 화면도 옛 ID로 찾아온 사람을 새 ID로 이어 줄 수 있게 저장본 쪽에도 남겨요.
        await store.recordMoved(GENRANK_SOURCE, String(oldId), outcome.movedToId);
        return "retry";
      }
      case "week_not_measured":
        if (item.absentWhenNotMeasured && week) {
          // 순위에서 빠진 개체는 매주 이렇게 와요. 실패가 아니라 이번 주 순위 밖이에요.
          absentByWeek.set(week, [...(absentByWeek.get(week) ?? []), { keyId, itemId: itemId(item) }]);
          summary.absent += 1;
          return "skip";
        }
        throw new StopRun("stopped", "측정이 끝나지 않은 주예요");
      case "unauthorized":
        throw new StopRun("stopped", "키가 거절됐어요(401 또는 403)");
      case "unavailable":
        if (item.retryLater) return "later";
        // 응답(200)은 왔는데 측정 주가 맞지 않으면, 넘긴 주가 낡은 거예요. 같은 주로 다시
        // 불러도 또 실패하니 측정 상태를 다시 읽어요.
        if (outcome.meta.httpStatus === 200 && item.weekParam) throw new StaleWeek();
        throw new StopRun("stopped", "GenRank API에 닿지 않았어요");
      default:
        // not_found와, 다시 불러도 결과가 같은 실패는 건너뛰고 다음 경로로 가요.
        return "skip";
    }
  }

  function paramsFor(item: CollectItem): SnapshotParams {
    if (!item.idParam) return item.params;
    const id = item.params[item.idParam];
    const movedTo = id !== undefined ? state.moved[String(id)] : undefined;
    return movedTo ? { ...item.params, [item.idParam]: movedTo } : item.params;
  }

  /**
   * 한 경로를 받아 저장해요. 새 응답이었으면 그 본문과 측정 주를 돌려줘요.
   * 다음 실행에 다시 받을 것이면 "later"예요.
   * `week`가 있으면 그 측정 주를 매개변수로 넘기고, 그 주에 받은 응답의 조건부 요청 값만
   * 실어요. 새 측정 주의 경로를 지난주 값으로 물어 304를 받으면 그 주의 저장본이 생기지
   * 않기 때문이에요.
   */
  async function fetchAndStore(
    item: CollectItem,
    week: WeekStart | null,
  ): Promise<{ body: unknown; weekStart: WeekStart } | "later" | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const baseParams = paramsFor(item);
      const key = itemKey(item, baseParams);
      if (!key) return null;
      const keyId = snapshotKeyId(key);
      const callParams: Record<string, string | number | boolean> = { ...baseParams };
      if (week && item.weekParam) callParams[item.weekParam] = week;

      const saved = state.validators[keyId];
      const useSaved = saved && (week === null || saved.weekStart === week);
      // 조건부 요청 값에 그 저장본의 측정 주(weekStart)를 함께 실어요. 304가 오면 접근 함수가
      // 이 주를 결과의 측정 주로 돌려줘요.
      const conditional: GenRankConditionalRequest | null = useSaved
        ? { etag: saved.etag, lastModified: saved.lastModified, weekStart: saved.weekStart }
        : null;

      const outcome = await call(item, callParams, conditional);
      if (outcome.status === "failed") {
        const next = await handleFailure(outcome, item, baseParams, week, keyId);
        if (next === "retry") continue;
        if (next === "skip") return null;
        state.checkedAt[keyId] = outcome.meta.receivedAt;
        return next;
      }
      state.checkedAt[keyId] = outcome.meta.receivedAt;
      if (outcome.status === "not_modified") {
        // 304: 본문이 없으므로 저장본, 측정 주, 조건부 요청 값을 하나도 바꾸지 않고
        // 확인 시각만 새로 적어요.
        return null;
      }
      const { body, methodologyVersion, staleSince } = plan.unwrap(outcome.data);
      const validators = hasValidators(outcome.validators) ? outcome.validators : null;
      const hash = `${outcome.weekStart}:${bodyHash([body, validators])}`;
      if (state.bodies[keyId] !== hash) {
        const url = safeSourceUrl(item, baseParams, body);
        const record: StoredSnapshot = {
          ...key,
          weekStart: outcome.weekStart,
          fetchedAt: outcome.meta.receivedAt,
          methodologyVersion,
          body,
          ...(validators ? { validators } : {}),
          ...(url ? { sourceUrl: url } : {}),
          ...(staleSince ? { staleSince } : {}),
        };
        await store.write(record);
        state.bodies[keyId] = hash;
        summary.written += 1;
      }
      if (validators) {
        state.validators[keyId] = { weekStart: outcome.weekStart, ...validators };
      } else {
        delete state.validators[keyId];
      }
      state.latestWeek = laterWeek(state.latestWeek, outcome.weekStart);
      return { body, weekStart: outcome.weekStart };
    }
    return null;
  }

  function safeSourceUrl(item: CollectItem, params: SnapshotParams, body: unknown): SourceUrl | null {
    try {
      return (plan.sourceUrlFor(item, params, body) as SourceUrl | null) ?? null;
    } catch {
      return null;
    }
  }

  /** 측정 상태를 읽어 끝난 주를 새로 적어요. */
  async function readStatus(): Promise<void> {
    const status = await fetchAndStore(plan.status, null);
    if (status && status !== "later") state.finishedWeek = laterWeek(state.finishedWeek, plan.finishedWeek(status.body));
    if (quotaStop) throw new StopRun("budget_exhausted", quotaStop);
  }

  /** 꼭 필요한 경로를 계획의 순서로 먼저, 나중에 다시 받아도 되는 경로는 확인한 지 오래된 것부터. 늘 실패하는 하나가 앞을 막지 않아요. */
  function ordered(): CollectItem[] {
    const checked = (item: CollectItem) => {
      const key = item.retryLater ? itemKey(item, item.params) : null;
      return (key && state.checkedAt[snapshotKeyId(key)]) ?? "";
    };
    return [...plan.items].sort((a, b) => Number(a.retryLater ?? false) - Number(b.retryLater ?? false) || checked(a).localeCompare(checked(b)));
  }

  /** 끝난 주의 경로를 받아요. 넘긴 주가 낡았으면 측정 상태를 한 번 다시 읽고 이어 가요. */
  async function collectItems(): Promise<void> {
    let statusRefreshed = false;
    for (;;) {
      const finishedWeek = state.finishedWeek;
      if (!finishedWeek || plan.items.length === 0) return;
      if (!state.progress || state.progress.weekStart < finishedWeek) {
        state.progress = { weekStart: finishedWeek, done: [], complete: false };
      }
      const progress = state.progress;
      try {
        let later = 0;
        for (const item of ordered()) {
          const id = itemId(item);
          if (progress.done.includes(id)) continue;
          if ((await fetchAndStore(item, progress.weekStart)) === "later") later += 1;
          else progress.done.push(id);
          if (later >= limits.laterPerRun) break;
          if (quotaStop) throw new StopRun("budget_exhausted", quotaStop);
        }
        progress.complete = plan.items.every((item) => progress.done.includes(itemId(item)));
        if (later > 0) throw new StopRun("stopped", `받지 못한 경로 ${later}개는 다음 실행이 다시 받아요`);
        return;
      } catch (error) {
        if (!(error instanceof StaleWeek)) throw error;
        if (statusRefreshed) throw new StopRun("stopped", "측정 상태를 다시 읽어도 측정 주가 맞지 않아요");
        statusRefreshed = true;
        const before = state.finishedWeek;
        await readStatus();
        if (state.finishedWeek === before) {
          throw new StopRun("stopped", "측정 상태를 다시 읽어도 측정 주가 맞지 않아요");
        }
      }
    }
  }

  try {
    // 3. 측정 상태, 4. 끝난 주의 경로
    await readStatus();
    await collectItems();
  } catch (error) {
    if (!(error instanceof StopRun)) {
      await recordAbsences().catch(() => undefined);
      await release().catch(() => undefined);
      throw error;
    }
    summary.outcome = error.outcome;
    summary.stoppedBecause = error.reason;
  }

  // 순위 밖 기록이 실패해도 상태 파일(호출 수, 진행, 실행 중 표시)은 꼭 남겨요.
  try {
    await recordAbsences();
  } finally {
    await release();
  }

  summary.latestWeek = state.latestWeek;
  summary.finishedWeek = state.finishedWeek;
  if (state.progress) {
    const done = plan.items.filter((item) => state.progress?.done.includes(itemId(item))).length;
    summary.progress = { weekStart: state.progress.weekStart, done, total: plan.items.length };
  }
  return summary;

  /**
   * 순위 밖으로 본 열쇠를 주마다 남겨요. 남기지 못한 주의 항목은 받은 것으로 치지 않아
   * 다음 실행이 다시 확인해요. 그렇지 않으면 화면이 지난 저장본을 이번 주 값처럼 보여요.
   */
  async function recordAbsences(): Promise<void> {
    let failure: unknown = null;
    for (const [week, entries] of absentByWeek) {
      try {
        await store.recordAbsent(GENRANK_SOURCE, week, entries.map((e) => e.keyId));
      } catch (error) {
        failure ??= error;
        if (state.progress?.weekStart === week) {
          const failed = new Set(entries.map((e) => e.itemId));
          state.progress.done = state.progress.done.filter((id) => !failed.has(id));
          state.progress.complete = false;
        }
      }
    }
    absentByWeek.clear();
    if (failure) {
      summary.stoppedBecause = summary.stoppedBecause ?? "순위 밖 기록을 남기지 못했어요";
      throw failure;
    }
  }

  // 5. 쓰지 않은 예산을 돌려놓고 실행 중 표시 지우기
  async function release(): Promise<void> {
    if (etag === null || lostState) return;
    state.budget.dayCalls = Math.max(0, state.budget.dayCalls - reservedLeft);
    state.budget.weekCalls = Math.max(0, state.budget.weekCalls - reservedLeft);
    reservedLeft = 0;
    state.lease = null;
    try {
      await persist();
    } catch (error) {
      if (!(error instanceof StopRun)) throw error;
      summary.stoppedBecause = summary.stoppedBecause ?? error.reason;
    }
  }
}

function hasValidators(v: GenRankValidators | undefined): v is GenRankValidators {
  return Boolean(v && (v.etag !== null || v.lastModified !== null));
}
