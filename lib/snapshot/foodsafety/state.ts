import { z } from "zod";
import type {
  FoodSafetyCollectorFailure,
  FoodSafetyCollectorResult,
  FoodSafetyCollectorStatus,
  FoodSafetyServiceStatus,
} from "@/lib/contracts";
import { FOODSAFETY_SERVICE_IDS, type FoodSafetyServiceId } from "@/lib/external/foodsafety/services";
import type { JsonBlobStore, StoredJson } from "../blob-store";

/**
 * 식품안전나라 수집기 상태. GenRank 수집기 상태와 다른 파일이에요. 한쪽 실패나 겹침이 다른 쪽에
 * 번지지 않게 하려는 거예요.
 *
 * 서비스마다 두 묶음을 적어요.
 * - `published`: 화면이 읽는 묶음(세대). 저장된 조각 파일 목록과, 바뀐 것만 받기를 어디까지 했는지.
 * - `building`: 처음부터 다 받는 중인 새 세대. 다 받으면 `published`가 되고, 앞 세대의 조각은
 *   다음 실행에서 지워요.
 *
 * 키, 응답 원문, 응답 메시지는 두지 않아요.
 */
export const FOODSAFETY_STATE_PATH = "collector/v1/foodsafety-state.json";
export const FOODSAFETY_ROOT = "external/v1/foodsafety";

const COLLECTOR_RESULTS = [
  "complete",
  "partial",
  "failed",
  "end_unconfirmed",
] as const satisfies readonly FoodSafetyCollectorResult[];

const COLLECTOR_FAILURES = [
  "no_key",
  "insecure_base",
  "budget_exhausted",
  "bad_request",
  "not_applied",
  "application_invalid",
  "limited",
  "request_error",
  "server_error",
  "unknown_code",
  "http_error",
  "network",
  "bad_response",
  "storage_cap",
] as const satisfies readonly FoodSafetyCollectorFailure[];

/**
 * 상태에 남겨도 되는 결과 코드. `INFO-000`이나 `ERROR-500` 꼴만 두고 나머지는 null이에요. 코드 칸은
 * 응답이 준 글이 그대로 들어오는데 상태 경로는 누구나 열 수 있어서, 뜻밖의 글이 나가지 않게 해요.
 */
export function publicResultCode(code: string | null): string | null {
  return code !== null && /^(?:INFO|ERROR)-\d{3}$/.test(code) ? code : null;
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const fieldCheck = z.object({
  rows: z.number().int().nonnegative(),
  absent: z.record(z.string(), z.number().int().nonnegative()),
  neverSeen: z.array(z.string()),
});

/** 이어받을 자리. `nextStart`는 다음에 받을 첫 번호예요. */
const cursor = z.object({
  nextStart: z.number().int().positive(),
  totalCount: z.number().int().nonnegative().nullable(),
});

const generation = z.object({
  id: z.string(),
  /** 이 세대를 받기 시작한 한국 날짜. 다 받은 뒤 바뀐 것만 받기를 이 날부터 해요. */
  startedOn: isoDate,
  /** 조각 파일 이름(순서대로). 뒤 조각이 같은 기록 ID의 앞 조각을 덮어요. */
  shards: z.array(z.string()),
  recordCount: z.number().int().nonnegative(),
  /** 조각 파일 크기 합(바이트, UTF-8로 바꾼 JSON). 압축하기 전의 크기라, 실제로 쓰는 자리는 이보다 작아요. */
  bytes: z.number().int().nonnegative(),
  /** 처음부터 다 받기에서 받은 줄 수(뺀 줄 포함). 바뀐 것만 받은 줄은 세지 않고, 끝을 확인하며 늘어난 줄은 세요. */
  fullRows: z.number().int().nonnegative(),
  /** 처음부터 다 받기에서 저장한 기록 수. */
  fullRecords: z.number().int().nonnegative(),
  /** 처음부터 다 받기에서 값을 읽지 못해 뺀 줄 수. */
  unreadableRows: z.number().int().nonnegative(),
  /** 받을 때 옮긴 칸의 판(`FIELDS_VERSION`). 적지 않던 때의 세대는 1이에요. */
  fieldsVersion: z.number().int().positive().default(1),
});

const serviceState = z.object({
  published: generation
    .extend({
      completedAt: z.string(),
      /** 바뀐 것만 받기를 이 한국 날짜부터 해요. */
      changesSince: isoDate,
      /** 바뀐 것만 받기를 하다 멈춘 자리. 없으면 다음 실행은 1번부터. */
      changesCursor: cursor.nullable(),
      /** 끝까지 받은 것을 확인했는지. 전체 건수를 모르거나 몇 줄 모자란 채 끝냈으면 false예요. */
      endConfirmed: z.boolean(),
    })
    .nullable(),
  building: generation
    .extend({
      cursor,
      /** 이어받을 자리가 마지막으로 나아간 시각. 오래 멈춰 있으면 버리고 처음부터 다시 받아요. */
      progressedAt: z.string(),
    })
    .nullable(),
  /** 저장 상한에 걸려 다시 받기를 그만뒀으면, 이 시각까지는 다시 받기를 새로 시작하지 않아요. */
  refreshBlockedUntil: z.string().nullable(),
  /** 다음 실행에서 지울 조각 파일. 화면이 잠깐 앞 상태를 읽어도 조각이 없지 않게 한 번 미뤄요. */
  retired: z.array(z.string()),
  lastFetchedAt: z.string().nullable(),
  lastSuccessfulFetchAt: z.string().nullable(),
  lastResult: z.enum(COLLECTOR_RESULTS).nullable(),
  lastFailure: z.enum(COLLECTOR_FAILURES).nullable(),
  lastCode: z.string().nullable(),
  fieldCheck: fieldCheck.nullable(),
});

export const foodSafetyStateSchema = z.object({
  version: z.literal(1),
  lastRunAt: z.string().nullable(),
  skippedReason: z.enum(["no_key", "daytime_window"]).nullable(),
  lease: z.object({ runId: z.string(), until: z.string() }).nullable(),
  services: z.object({
    I0030: serviceState,
    I0490: serviceState,
    I0470: serviceState,
  }),
  updatedAt: z.string().nullable(),
});

export type FoodSafetyState = z.infer<typeof foodSafetyStateSchema>;
export type FoodSafetyServiceState = z.infer<typeof serviceState>;
export type FoodSafetyGeneration = z.infer<typeof generation>;
export type FoodSafetySkippedReason = NonNullable<FoodSafetyState["skippedReason"]>;

export function emptyServiceState(): FoodSafetyServiceState {
  return {
    published: null,
    building: null,
    refreshBlockedUntil: null,
    retired: [],
    lastFetchedAt: null,
    lastSuccessfulFetchAt: null,
    lastResult: null,
    lastFailure: null,
    lastCode: null,
    fieldCheck: null,
  };
}

export function emptyFoodSafetyState(): FoodSafetyState {
  return {
    version: 1,
    lastRunAt: null,
    skippedReason: null,
    lease: null,
    services: { I0030: emptyServiceState(), I0490: emptyServiceState(), I0470: emptyServiceState() },
    updatedAt: null,
  };
}

/** 조각 파일 이름. 실행마다 다른 이름이라 겹친 실행이 서로 덮지 않아요. */
export function shardPathname(service: FoodSafetyServiceId, generationId: string, name: string): string {
  return `${FOODSAFETY_ROOT}/${service}/${generationId}/${name}.json`;
}

/** 상태 파일을 읽어요. 없으면 null. 모양이 틀리면 오류를 던져요. */
export async function readFoodSafetyState(
  blob: JsonBlobStore,
  options: { fresh?: boolean } = {},
): Promise<StoredJson<FoodSafetyState> | null> {
  const stored = await blob.read<unknown>(FOODSAFETY_STATE_PATH, options);
  if (!stored) return null;
  const parsed = foodSafetyStateSchema.safeParse(stored.value);
  if (!parsed.success) {
    throw new Error("식품안전나라 수집기 상태 파일의 모양이 맞지 않아요. 파일을 확인해 주세요.");
  }
  return { value: parsed.data, etag: stored.etag };
}

function toServiceStatus(service: FoodSafetyServiceState): FoodSafetyServiceStatus {
  const building = service.building;
  const changes = service.published?.changesCursor ?? null;
  return {
    phase: building || !service.published ? "full" : "changes",
    nextStart: building ? building.cursor.nextStart : (changes?.nextStart ?? null),
    totalCount: building ? building.cursor.totalCount : (changes?.totalCount ?? null),
    recordCount: service.published?.recordCount ?? 0,
    lastFetchedAt: service.lastFetchedAt,
    lastSuccessfulFetchAt: service.lastSuccessfulFetchAt,
    lastResult: service.lastResult,
    lastFailure: service.lastFailure,
    lastCode: publicResultCode(service.lastCode),
    fieldCheck: service.fieldCheck,
  };
}

export function toFoodSafetyStatus(state: FoodSafetyState | null): FoodSafetyCollectorStatus | null {
  if (!state) return null;
  const services = {} as Record<FoodSafetyServiceId, FoodSafetyServiceStatus>;
  for (const id of FOODSAFETY_SERVICE_IDS) services[id] = toServiceStatus(state.services[id]);
  return { lastRunAt: state.lastRunAt, skippedReason: state.skippedReason, services };
}
