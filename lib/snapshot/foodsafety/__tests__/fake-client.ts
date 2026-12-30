import type {
  FetchPageOptions,
  FetchPagesOptions,
  FoodSafetyBatch,
  FoodSafetyClient,
  FoodSafetyFailure,
  FoodSafetyFailureKind,
  FoodSafetyPage,
} from "@/lib/external/foodsafety/client";
import type { FoodSafetyRow } from "@/lib/external/foodsafety/response";
import type { FoodSafetyServiceId } from "@/lib/external/foodsafety/services";

/**
 * 시험용 가짜 클라이언트. 서비스마다 줄 목록을 주면 `pageSize`씩 잘라 돌려줘요. 시험에서만 불러요.
 * 진짜 클라이언트처럼 실행당 호출 수 상한(`maxCalls`)을 세고, 넘으면 부르지 않고 budget_exhausted예요.
 */
export interface FakeDataset {
  rows: FoodSafetyRow[];
  /** 바뀐 것만 받기(changedSince가 있을 때) 돌려줄 줄. */
  changes?: FoodSafetyRow[];
  /** false면 전체 건수를 알려 주지 않아요. 끝 다음 쪽은 빈 정상 응답(empty_without_total)이에요. */
  withTotal?: boolean;
}

export interface FakeClientOptions {
  data: Partial<Record<FoodSafetyServiceId, FakeDataset>>;
  pageSize?: number;
  maxCalls?: number;
  /** (서비스, 시작 번호) → 실패 종류. 그 쪽을 부르면 이 실패를 돌려줘요. */
  failAt?: Array<{ service: FoodSafetyServiceId; start: number; kind: FoodSafetyFailureKind; code?: string }>;
  /** (서비스, 시작 번호) → 그 쪽 대신 돌려줄 정상 응답. */
  replaceAt?: Array<{ service: FoodSafetyServiceId; start: number; code: string; totalCount: number | null; rows: FoodSafetyRow[] }>;
  /** (서비스, 시작 번호) → 줄 수가 전체 건수와 맞지 않는 응답(row_count_mismatch). */
  miscountAt?: Array<{ service: FoodSafetyServiceId; start: number; totalCount: number; rows: FoodSafetyRow[] }>;
  noKey?: boolean;
  /** 호출마다 불러요(시계를 돌리는 데 써요). */
  onCall?: () => void;
}

export interface FakeCall {
  service: FoodSafetyServiceId;
  start: number;
  changedSince: string | null;
}

export function fakeFoodSafetyClient(options: FakeClientOptions): FoodSafetyClient & { sent: FakeCall[] } {
  const pageSize = options.pageSize ?? 2;
  const maxCalls = options.maxCalls ?? 20;
  const sent: FakeCall[] = [];

  function failure(service: FoodSafetyServiceId, kind: FoodSafetyFailureKind, extra: Partial<FoodSafetyFailure> = {}) {
    return { ok: false as const, kind, service, code: null, httpStatus: null, message: null, detail: null, ...extra };
  }

  async function fetchPage<S extends FoodSafetyServiceId>(
    service: S,
    request: FetchPageOptions<S>,
  ): Promise<FoodSafetyPage | FoodSafetyFailure> {
    if (options.noKey) return failure(service, "no_key");
    if (sent.length >= maxCalls) return failure(service, "budget_exhausted");
    const changedSince = (request.filters as { changedSince?: string } | undefined)?.changedSince ?? null;
    sent.push({ service, start: request.start, changedSince });
    options.onCall?.();
    const fail = options.failAt?.find((f) => f.service === service && f.start === request.start);
    if (fail) return failure(service, fail.kind, { code: fail.code ?? null, httpStatus: 200 });
    const dataset: FakeDataset = options.data[service] ?? { rows: [] };
    const all = changedSince ? (dataset.changes ?? []) : dataset.rows;
    const start = request.start;
    const end = start + pageSize - 1;
    const other = options.replaceAt?.find((r) => r.service === service && r.start === request.start);
    if (other) return { ok: true, service, code: other.code, start, end, totalCount: other.totalCount, rows: other.rows };
    const odd = options.miscountAt?.find((m) => m.service === service && m.start === request.start);
    if (odd) {
      const received = { ok: true as const, service, code: "INFO-000", start, end, totalCount: odd.totalCount, rows: odd.rows };
      return failure(service, "bad_response", { code: "INFO-000", httpStatus: 200, detail: "row_count_mismatch", received });
    }
    const rows = all.slice(start - 1, end);
    const withTotal = dataset.withTotal ?? true;
    if (all.length === 0 && withTotal) {
      return { ok: true, service, code: "INFO-200", start, end, totalCount: 0, rows: [] };
    }
    if (rows.length === 0 && !withTotal) {
      return failure(service, "bad_response", { code: "INFO-000", httpStatus: 200, detail: "empty_without_total" });
    }
    return { ok: true, service, code: "INFO-000", start, end, totalCount: withTotal ? all.length : null, rows };
  }

  async function fetchPages(): Promise<FoodSafetyBatch> {
    throw new Error("가짜 클라이언트는 fetchPages를 흉내 내지 않아요");
  }

  return {
    fetchPage,
    fetchPages: fetchPages as <S extends FoodSafetyServiceId>(s: S, o?: FetchPagesOptions<S>) => Promise<FoodSafetyBatch>,
    callsUsed: () => sent.length,
    sent,
  };
}
