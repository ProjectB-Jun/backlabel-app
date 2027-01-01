import { z } from "zod";
import { isWeekStart, type CollectorStatus, type WeekStart } from "@/lib/contracts";
import type { JsonBlobStore, StoredJson } from "./blob-store";
import { COLLECTOR_STATE_PATH } from "./keys";

/**
 * 수집기 상태. 실행이 끝날 때마다 한 파일로 고쳐 써요.
 *
 * 응답 본문과 키는 여기에 두지 않아요. 상태 경로는 이 파일에서 네 값만 골라 내보내요.
 */
const weekStart = z.string().refine(isWeekStart, "측정 주가 아니에요");

const remainingSchema = z
  .object({
    perMinute: z.number().nullable(),
    perDay: z.number().nullable(),
    perMonth: z.number().nullable(),
  })
  .nullable();

export const collectorStateSchema = z.object({
  version: z.literal(1),
  /** 저장본이 있는 가장 최근 측정 주. */
  latestWeek: weekStart.nullable(),
  /** 측정 상태가 끝났다고 알려 준 가장 최근 주. */
  finishedWeek: weekStart.nullable(),
  /** 끝난 주의 경로를 어디까지 받았는지. 다음 실행이 여기서 이어받아요. */
  progress: z
    .object({
      weekStart,
      done: z.array(z.string()),
      complete: z.boolean(),
    })
    .nullable(),
  /** 마지막으로 GenRank API를 부른 결과. 본문은 없이 코드와 남은 한도만. */
  last: z
    .object({
      endpoint: z.string(),
      at: z.string(),
      httpStatus: z.number().nullable(),
      remaining: remainingSchema,
      result: z.string(),
    })
    .nullable(),
  /** 이 수집기가 센 호출 수. 한국 날짜와 측정 주가 바뀌면 0부터 다시 세요. */
  budget: z.object({
    day: z.string(),
    dayCalls: z.number().int().nonnegative(),
    week: weekStart,
    weekCalls: z.number().int().nonnegative(),
  }),
  /** 마지막으로 성공한(새 응답이나 304) 호출의 시각. */
  lastSuccessAt: z.string().nullable(),
  /** 429를 받아 쉬는 끝 시각. */
  pausedUntil: z.string().nullable(),
  /** 실행 중 표시. 겹친 실행을 막아요. */
  lease: z.object({ runId: z.string(), until: z.string() }).nullable(),
  /** 합쳐진 개체의 옛 ID → 새 ID. */
  moved: z.record(z.string(), z.string()),
  /** 열쇠 ID → "측정 주:본문 해시". 같은 주에 같은 본문이면 다시 쓰지 않아요. */
  bodies: z.record(z.string(), z.string()),
  /** 열쇠 ID → 마지막으로 확인한 시각. 새 응답과 304, 그리고 다음 실행에 다시 받기로 한 실패예요. */
  checkedAt: z.record(z.string(), z.string()),
  /**
   * 열쇠 ID → 마지막 새 응답의 조건부 요청 값과 그 측정 주. 저장본에도 같은 값이 있지만,
   * 다음 요청에 실을 값을 찾으려고 저장본을 다시 읽지 않도록 여기에도 둬요.
   */
  validators: z.record(
    z.string(),
    z.object({ weekStart, etag: z.string().nullable(), lastModified: z.string().nullable() }),
  ),
  updatedAt: z.string().nullable(),
});

export type CollectorState = z.infer<typeof collectorStateSchema>;

export function emptyCollectorState(day: string, week: WeekStart): CollectorState {
  return {
    version: 1,
    latestWeek: null,
    finishedWeek: null,
    progress: null,
    last: null,
    budget: { day, dayCalls: 0, week, weekCalls: 0 },
    lastSuccessAt: null,
    pausedUntil: null,
    lease: null,
    moved: {},
    bodies: {},
    checkedAt: {},
    validators: {},
    updatedAt: null,
  };
}

/** 상태 파일을 읽어요. 없으면 null. 모양이 틀리면 오류를 던져요(호출 수를 0으로 되돌리지 않으려는 것). */
export async function readCollectorState(
  blob: JsonBlobStore,
  options: { fresh?: boolean } = {},
): Promise<StoredJson<CollectorState> | null> {
  const stored = await blob.read<unknown>(COLLECTOR_STATE_PATH, options);
  if (!stored) return null;
  const parsed = collectorStateSchema.safeParse(stored.value);
  if (!parsed.success) {
    throw new Error("수집기 상태 파일의 모양이 맞지 않아요. 파일을 확인해 주세요.");
  }
  return { value: parsed.data, etag: stored.etag };
}

/**
 * 상태 경로가 내보내는 GenRank 다섯 값. 식품안전나라 칸은 `readCollectorStatus()`가 더해요. 키, 응답 본문, 진행 목록은 내보내지 않아요.
 *
 * `weekStart`는 측정 상태가 끝났다고 알린 가장 최근 주예요. 측정 상태 저장본 자체는 아직
 * 측정 중인 주에 속할 수 있어서, 저장본의 주를 그대로 내보내면 끝나지 않은 주가 보여요.
 */
export function toCollectorStatus(state: CollectorState | null): Omit<CollectorStatus, "foodsafety" | "tray"> {
  return {
    weekStart: state?.finishedWeek ?? null,
    lastFetchedAt: state?.last?.at ?? null,
    lastHttpStatus: state?.last?.httpStatus ?? null,
    remaining: state?.last?.remaining ?? null,
    lastSuccessfulFetchAt: state?.lastSuccessAt ?? null,
  };
}
