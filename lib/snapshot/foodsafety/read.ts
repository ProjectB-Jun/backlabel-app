import type { FoodSafetyRecordByService } from "@/lib/external/foodsafety/records";
import type { FoodSafetyServiceId } from "@/lib/external/foodsafety/services";
import type { JsonBlobStore } from "../blob-store";
import { readFoodSafetyState, shardPathname } from "./state";

/**
 * 화면(8번, 9번)이 식품안전나라 기록을 읽는 곳. 화면이 읽는 세대(`published`)의 조각을 순서대로
 * 읽어 같은 기록 ID는 뒤 조각의 것을 남겨요.
 *
 * 행정처분결과(I0470)는 공개기한(`details.publicUntil`)이 오늘(한국 날짜)보다 앞선 기록을 빼요.
 * 받을 때도 빼지만, 받은 뒤 날이 지나 기한이 끝난 기록이 남아 있을 수 있어서 읽을 때 다시 봐요.
 * 공개기한 날까지는 보여 줘요.
 *
 * 캐시를 거쳐 읽어요(Blob 읽기 횟수를 아끼려고). 상태 파일은 최대 60초쯤 지난 값일 수 있어요.
 */
export interface FoodSafetyRecordSet<S extends FoodSafetyServiceId> {
  service: S;
  /** 이 기록들을 다 받은 시각. */
  completedAt: string;
  /** 바뀐 것만 받기를 마지막으로 다 한 한국 날짜. */
  changesSince: string;
  /** 끝까지 받았다고 확인한 세대인지. false면 마지막 쪽 뒤를 확인하지 못하고 끝냈어요. */
  endConfirmed: boolean;
  records: Array<FoodSafetyRecordByService[S]>;
}

interface ShardDocument<S extends FoodSafetyServiceId> {
  records: Array<FoodSafetyRecordByService[S]>;
  /** 앞 조각에서 뺄 기록 ID. 바뀐 줄의 공개기한이 끝났거나 비어 있게 된 기록이에요. */
  removed?: string[];
}

/** 오늘 보여 줄 수 있는 기록인지. 공개기한이 있는 기록만 거르고, 그 날까지는 보여 줘요. */
export function isPublicOn(record: { details: object }, today: string): boolean {
  const publicUntil = (record.details as { publicUntil?: unknown }).publicUntil;
  return typeof publicUntil !== "string" || publicUntil >= today;
}

/** 아직 다 받은 세대가 없으면 null. 조각 하나라도 없으면 오류를 던져요(일부만 보여 주지 않으려고). */
export async function readFoodSafetyRecords<S extends FoodSafetyServiceId>(
  blob: JsonBlobStore,
  service: S,
  options: { today: string },
): Promise<FoodSafetyRecordSet<S> | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.today)) throw new Error("today는 YYYY-MM-DD 꼴이어야 해요");
  const state = await readFoodSafetyState(blob);
  const published = state?.value.services[service].published;
  if (!published) return null;

  const byId = new Map<string, FoodSafetyRecordByService[S]>();
  for (const name of published.shards) {
    const shard = await blob.read<ShardDocument<S>>(shardPathname(service, published.id, name));
    if (!shard) throw new Error(`식품안전나라 조각 파일이 없어요: ${service}/${published.id}/${name}`);
    for (const id of shard.value.removed ?? []) byId.delete(id);
    for (const record of shard.value.records) {
      byId.delete(record.recordId);
      byId.set(record.recordId, record);
    }
  }
  return {
    service,
    completedAt: published.completedAt,
    changesSince: published.changesSince,
    endConfirmed: published.endConfirmed,
    records: [...byId.values()].filter((record) => isPublicOn(record, options.today)),
  };
}
